import asyncio
import re
from itertools import count

from .schema import ResearchPlan
from .promtps import SUBAGENT_RESEARCH_PROMPT
from deepagents import create_deep_agent
from .llm import get_llm
from deepagents.backends import StateBackend
from .tools import SEARCH_MESSAGES, SearchBudget, references_source, tavily_client
from langchain.messages import HumanMessage
from langchain.tools import tool
from langgraph.errors import GraphRecursionError
from .topics import SEARCH_POLICIES
#buoc chuan bi plan 
def prepare_plan(planner: ResearchPlan) -> list[dict]: #tra ve danh sach dict chua cac sub_tasks cho SubAgent
    return [
        {
            # lay 1 phan tu lop cha
            "agent_id": f"sub_agent_{index + 1}",
            "role":task.role,
            "sub_query": task.sub_query,
            "english_query": task.english_query,
            "original_question":planner.original_question,
            #de Python tao them
            "output_file": f"/researches/sub_agent_{index + 1}.md"
        }
        for index, task in enumerate(planner.sub_tasks)
    ] 

# tao 1 con agent

def build_agent(task: dict, search, on_progress=None):
    formatted_prompt_sub_agent =SUBAGENT_RESEARCH_PROMPT.format(
        role= task["role"], 
        sub_query= task["sub_query"],
        original_question=task["original_question"],
        output_file= task["output_file"],
        topic=task.get("topic", "Society & Culture"),
        search_policy=SEARCH_POLICIES[task.get("topic", "Society & Culture")],
        max_searches=search.budget.limits.per_agent,
    )

    description = "Tìm kiếm thông tin trên web và trả nội dung cùng URL nguồn."
    call_ids = count(1)

    async def tracked_search(query: str):
        search.budget.check_stop()
        data = {"agent_id": task["agent_id"], "call_id": next(call_ids)}
        if on_progress:
            on_progress("search", "running", data)

        def report_attempt(attempts):
            if on_progress:
                on_progress("search", "attempt", {**data, "providerCalls": attempts})

        try:
            result = await search.query(query, report_attempt)
        except Exception as error:
            if on_progress:
                on_progress("search", "error", {**data, "error": type(error).__name__})
            raise
        if on_progress:
            on_progress("search", "error" if result.get("error") else "done", {
                **data, **result, "sources": result["results"],
            })
        return {key: result[key] for key in ("results", "instruction", "error", "reason") if key in result}

    search_tool = tool("search_for_task", description=description)(tracked_search)

    agent= create_deep_agent(model=get_llm(),
                             backend=StateBackend(),
                             tools=[search_tool],
                             system_prompt=formatted_prompt_sub_agent)

    agent_input= {
        "messages": [HumanMessage(content= task["sub_query"])]
    }
    
    return agent, agent_input


async def run_agent_async(task: dict, on_progress=None, *, search=None) -> dict:
    if search is None:
        async with tavily_client() as client:
            return await run_agent_async(task, on_progress, search=SearchBudget(client).agent())

    search.budget.check_stop()
    limits = search.budget.limits
    agent, agent_input = build_agent(task, search, on_progress)
    deadline = asyncio.timeout(limits.agent_timeout)
    reason = None
    summary = ""
    files = {}
    try:
        async with deadline:
            result = await agent.ainvoke(agent_input, config={"recursion_limit": limits.agent_recursion})
        summary = result["messages"][-1].text
        if coverage := re.match(r"\s*\[research_status:\s*(sufficient|insufficient)\]\s*", summary, re.I):
            reason = coverage[1].lower()
            summary = summary[coverage.end():]
        files = result.get("files", {})
    except TimeoutError:
        if not deadline.expired():
            raise
        reason = "timeout"
        summary = "Agent đã hết thời gian nghiên cứu. Chỉ còn các đoạn trích thu thập được dưới đây."
    except GraphRecursionError:
        reason = search.stop_reason() or "budget"
        summary = "Agent đã hết số bước xử lý. Chỉ còn các đoạn trích thu thập được dưới đây."
    finally:
        search.closed = True

    search.budget.check_stop()
    sources = list(search.sources.values())
    if deadline.expired() or (not files and reason in SEARCH_MESSAGES):
        excerpts = [f"- {source['title']} ({source['url']}): {source['content']}" for source in sources]
        summary = "\n".join([summary, *excerpts])
    if reason == "sufficient" and not sources:
        reason = "insufficient"
    if reason in {None, "insufficient"}:
        reason = search.end_reason or search.stop_reason() or (
            (reason or "completed") if sources else search.last_failure or reason or "no_new_results"
        )
    if reason in SEARCH_MESSAGES:
        summary = "\n".join((summary, SEARCH_MESSAGES[reason]))
    notes = files.get(task["output_file"], {})
    notes_content = notes.get("content", "") if isinstance(notes, dict) else notes
    if isinstance(notes_content, list):
        notes_content = "\n".join(notes_content)
    evidence = f"{summary}\n{notes_content}"
    selected = [source for source in sources if references_source(evidence, source["url"])]
    return {
        "agent_id": task["agent_id"], "original_question": task["original_question"],
        "summary": summary, "files": files, "sources": sources, "selectedSources": selected,
        "searchEndReason": reason,
    }

#gop ket qua lai
def merge_results(sub_results: list[dict]) -> dict:
    shared_files= {}
    summaries= []
    original_question= sub_results[0]["original_question"] 
    #sub_results[0] lay 1 cai tu phan dau duoc roi tai may cai kia y chang nhau
    for res in sub_results:
        shared_files.update(res["files"])
        summaries.append(f"### Bao cao tu {res['agent_id']}\nNoi dung: {res["summary"]}")
    
    return {
        "messages": [HumanMessage(content=f"Cau hoi goc: {original_question}\nKet qua tu cac sub{summaries}")],
        "files": shared_files,
    }


#tao file bao cao cuoi cung
def extract_final_report(result: dict):
    files = result.get("files", {})
    # Ưu tiên lấy nội dung từ file ảo /final_report.md nếu agent đã gọi write_file
    report_path = "/final_report.md" if "/final_report.md" in files else "final_report.md"
    if report_path in files:
        file_data = files[report_path]
        # Tùy phiên bản deepagents, content có thể là str hoặc list các dòng
        content = file_data["content"] if isinstance(file_data, dict) else file_data
        if isinstance(content, list):
            content = "\n".join(content)
    else:
        # Nếu Agent chỉ gọi create_report, lấy chính content đã gửi cho tool.
        # Tin nhắn cuối có thể chỉ là lời xác nhận "đã lưu báo cáo".
        content = None
        for message in reversed(result["messages"]):
            for call in getattr(message, "tool_calls", []):
                if call["name"] == "create_report" and call["args"].get("content"):
                    content = call["args"]["content"]
                    break
            if content:
                break
        if not content:
            content = result["messages"][-1].content

    # Một số nhà cung cấp trả content là danh sách text block.
    if isinstance(content, list):
        content = "\n".join(block["text"] for block in content if isinstance(block, dict) and block.get("text"))
    return content

