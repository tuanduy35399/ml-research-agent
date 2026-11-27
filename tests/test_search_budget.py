import asyncio
import json
import threading
from dataclasses import replace
from types import SimpleNamespace

import httpx
import numpy as np
import pytest
import requests
from langchain.messages import AIMessage
from langchain_core.runnables import RunnableLambda

from ML.topic_classifier import embed_questions
from agent_service.src import phases, pipeline, tools
from agent_service.src.schema import ResearchPlan, Sub_Agent


def tavily_result(url, content="Evidence", score=0.9):
    return {"url": url, "title": "Evidence", "content": content, "score": score}


def test_parallel_agents_share_hard_provider_limits():
    calls = []

    async def provider(request):
        query = json.loads(request.content)["query"]
        calls.append(query)
        await asyncio.sleep(0)
        return httpx.Response(200, json={"results": [tavily_result(f"https://example.org/{query}")]})

    async def run():
        async with httpx.AsyncClient(transport=httpx.MockTransport(provider)) as client:
            limits = replace(tools.SEARCH_LIMITS, per_agent=2, per_run=3)
            budget = tools.SearchBudget(client, limits=limits)

            async def research(prefix):
                agent = budget.agent()
                for index in range(5):
                    await agent.query(f"{prefix}-{index}")
                return agent.provider_calls

            return await asyncio.gather(research("first"), research("second"))

    assert sorted(asyncio.run(run())) == [1, 2]
    assert len(calls) == 3


def test_equivalent_parallel_queries_share_filtered_evidence():
    requests_made = []
    finding = "A verified organization published source material describing how researchers systematically compared these battery technologies across five operating conditions."

    async def provider(request):
        requests_made.append(json.loads(request.content))
        await asyncio.sleep(0)
        return httpx.Response(200, json={"results": [
            tavily_result("https://EXAMPLE.org:443/a?utm_source=foo#intro", finding),
            tavily_result("https://example.org/a?fbclid=bar", finding),
            tavily_result("https://mirror.org/repost", finding + " The study adds an introductory figure."),
            tavily_result("https://example.org/irrelevant", "Unrelated", score=0.04),
            tavily_result("https://name@example.org/invalid"),
        ]})

    async def run():
        async with httpx.AsyncClient(transport=httpx.MockTransport(provider)) as client:
            budget = tools.SearchBudget(client)
            return await asyncio.gather(budget.agent().query("battery research"), budget.agent().query("BATTERY   research"))

    first, reused = asyncio.run(run())
    assert len(requests_made) == 1
    assert requests_made[0]["max_results"] == 5
    assert requests_made[0]["include_raw_content"] is False
    assert [result["url"] for result in first["results"]] == ["https://example.org/a"]
    assert first["rawResultCount"] == 5
    assert len(first["retrievedSources"]) == 3
    assert reused["results"] == first["results"]
    assert reused["providerCalls"] == reused["rawResultCount"] == 0


def test_repeated_search_without_new_sources_closes_budget_early():
    calls = []

    async def provider(request):
        calls.append(request)
        return httpx.Response(200, json={"results": [tavily_result("https://example.org/one")]})

    async def run():
        async with httpx.AsyncClient(transport=httpx.MockTransport(provider)) as client:
            agent = tools.SearchBudget(client).agent()
            return [await agent.query(f"battery {index}") for index in range(4)]

    results = asyncio.run(run())
    assert len(calls) == 3
    assert results[-1]["reason"] == "no_new_results"
    assert not results[-1]["results"]


@pytest.mark.parametrize("status,per_agent,expected_calls", [(503, 5, 2), (503, 1, 1), (400, 5, 1)])
def test_provider_only_retries_transient_errors_with_remaining_budget(status, per_agent, expected_calls):
    calls = []

    async def provider(request):
        calls.append(request)
        return httpx.Response(status, json={"results": []})

    async def run():
        async with httpx.AsyncClient(transport=httpx.MockTransport(provider)) as client:
            limits = replace(tools.SEARCH_LIMITS, per_agent=per_agent)
            return await tools.SearchBudget(client, limits=limits).agent().query("battery query")

    result = asyncio.run(run())
    assert len(calls) == result["providerCalls"] == expected_calls
    assert result["error"]


def test_provider_timeout_counts_as_a_call_and_cancels_the_attempt():
    interrupted = []

    async def provider(request):
        try:
            await asyncio.sleep(5)
        finally:
            interrupted.append(request)

    async def run():
        async with httpx.AsyncClient(transport=httpx.MockTransport(provider)) as client:
            limits = replace(tools.SEARCH_LIMITS, attempt_timeout=0.01)
            return await tools.SearchBudget(client, limits=limits).agent().query("battery query")

    result = asyncio.run(run())
    assert len(interrupted) == result["providerCalls"] == 2
    assert result["reason"] == "timeout"


def test_cancellation_drops_late_result_and_prevents_retries():
    async def run():
        started = asyncio.Event()
        stop = threading.Event()
        calls = []

        async def provider(request):
            calls.append(request)
            started.set()
            await asyncio.sleep(0.01)
            return httpx.Response(503)

        async with httpx.AsyncClient(transport=httpx.MockTransport(provider)) as client:
            agent = tools.SearchBudget(client, stop=stop).agent()
            task = asyncio.create_task(agent.query("battery query"))
            await started.wait()
            stop.set()
            with pytest.raises(asyncio.CancelledError):
                await task
            assert agent.sources == {}
            return len(calls)

    assert asyncio.run(run()) == 1


def test_jina_cancellation_during_request_skips_its_retry(monkeypatch):
    stop = threading.Event()
    calls = []

    def provider(url, headers, data, timeout):
        calls.append(url)
        stop.set()
        response = requests.Response()
        response.status_code = 429
        response._content = b''
        response._content_consumed = True
        return response

    monkeypatch.setenv("JINA_API_KEY", "test-key")
    monkeypatch.setattr(requests, "post", provider)
    with pytest.raises(asyncio.CancelledError):
        embed_questions(["Battery research"], request_interval=0, max_retries=1, stop=stop)
    assert len(calls) == 1


@pytest.mark.parametrize("take_too_long,expected_reason", [(False, "sufficient"), (True, "timeout")])
def test_research_agent_ends_early_and_keeps_evidence_on_timeout(monkeypatch, take_too_long, expected_reason):
    requests_made = []
    progress = []

    async def provider(request):
        requests_made.append(request)
        return httpx.Response(200, json={"results": [
            tavily_result("https://example.org/paper"),
            tavily_result("https://example.org/paper-updated"),
        ]})

    def make_agent(**kwargs):
        if "search_for_task" not in {tool.name for tool in kwargs["tools"]}:
            pytest.fail("Research Agent has no search tool")

        async def research(agent_input, config):
            await kwargs["tools"][0].ainvoke({"query": "battery research"})
            if take_too_long:
                await asyncio.sleep(5)
            return {"messages": [AIMessage(content="[research_status: sufficient]\nSource https://example.org/paper-updated")]}

        return SimpleNamespace(ainvoke=research)

    monkeypatch.setattr(phases, "create_deep_agent", make_agent)
    monkeypatch.setattr(phases, "get_llm", lambda: object())

    async def run():
        async with httpx.AsyncClient(transport=httpx.MockTransport(provider)) as client:
            limits = replace(tools.SEARCH_LIMITS, agent_timeout=0.1)
            task = {"agent_id": "a", "sub_query": "Battery research", "role": "Scientist",
                    "original_question": "Why do batteries degrade?", "output_file": "/researches/a.md"}
            emit = lambda stage, status, data: progress.append((status, data))
            return await phases.run_agent_async(task, emit, search=tools.SearchBudget(client, limits=limits).agent())

    result = asyncio.run(run())
    assert result["searchEndReason"] == expected_reason
    assert len(requests_made) == 1
    assert [state for state, _ in progress] == ["running", "attempt", "done"]
    expected_urls = ["https://example.org/paper-updated"]
    if take_too_long:
        expected_urls.insert(0, "https://example.org/paper")
    assert [source["url"] for source in result["selectedSources"]] == expected_urls
    assert "research_status" not in result["summary"]


@pytest.mark.parametrize("branch_failure", [False, True])
def test_pipeline_joins_active_agents_without_starting_queued_agent(monkeypatch, branch_failure):
    async def run():
        ready = asyncio.Event()
        stop = threading.Event()
        started = []
        interrupted = []
        stages = []

        plan = ResearchPlan(original_question="Battery research", analysis="Test plan", sub_tasks=[
            Sub_Agent(agent_id=f"sub_agent_{index}", role="Scientist", sub_query=f"Battery research {index}",
                      english_query=f"Battery research {index}")
            for index in range(1, 4)
        ])
        model = SimpleNamespace(with_structured_output=lambda schema: RunnableLambda(lambda _: plan))
        classifier = SimpleNamespace(embedding_config={"model": "test"}, topic_names=["Test"],
                                     model=SimpleNamespace(predict=lambda _: [0, 0, 0]))
        monkeypatch.setattr(pipeline, "get_llm", lambda: model)
        monkeypatch.setattr(pipeline, "get_classifier", lambda: classifier)
        monkeypatch.setattr(pipeline, "embed_questions", lambda *args, **kwargs: np.zeros((3, 2)))
        monkeypatch.setattr(pipeline, "create_deep_agent", lambda **kwargs: RunnableLambda(lambda x: x))
        monkeypatch.setattr(pipeline, "tavily_client", lambda: httpx.AsyncClient())

        async def research(task, on_progress, *, search):
            agent_id = task["agent_id"]
            started.append(agent_id)
            if len(started) == 2:
                ready.set()
            try:
                if branch_failure and agent_id == "sub_agent_1":
                    await ready.wait()
                    raise RuntimeError("Agent failed")
                await asyncio.sleep(5)
            finally:
                interrupted.append(agent_id)

        monkeypatch.setattr(pipeline, "run_agent_async", research)
        runnable = pipeline.build_research_pipeline(
            lambda stage, status, data=None: stages.append((stage, status)), stop=stop,
        )
        task = asyncio.create_task(runnable.ainvoke("Battery research"))
        await asyncio.wait_for(ready.wait(), timeout=2)
        if branch_failure:
            with pytest.raises(RuntimeError, match="Agent failed"):
                await task
        else:
            stop.set()
            task.cancel()
            with pytest.raises(asyncio.CancelledError):
                await task
        assert started == ["sub_agent_1", "sub_agent_2"]
        assert sorted(interrupted) == started
        assert ("report", "running") not in stages

    asyncio.run(run())
