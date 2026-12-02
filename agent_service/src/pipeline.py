"""Giữ luồng RunnableLambda cũ, bổ sung ML và thông báo tiến độ cho HTTP API."""

import asyncio

from deepagents import create_deep_agent
from deepagents.backends import StateBackend
from langchain_core.runnables import RunnableLambda

from .llm import get_llm
from .ml_service import get_classifier
from .phases import (
    prepare_plan, run_agent_async, merge_results, extract_final_report,
)
from .promtps import LEADER_PROMPT
from .schema import ResearchPlan
from .settings import SEARCH_LIMITS
from .tools import SearchBudget, create_report, tavily_client
from ML.topic_classifier import embed_questions


# Đưa câu hỏi chuỗi về khóa user_question mà prompt đọc.
normalize_input = RunnableLambda(
    lambda x: {"user_question": x} if isinstance(x, str) else x
)


def build_research_pipeline(on_progress, *, write_draft=True, stop=None):
    llm = get_llm()
    # Schema ResearchPlan giới hạn số câu hỏi con theo max_tasks.
    plan_chain = LEADER_PROMPT | llm.with_structured_output(ResearchPlan)

    async def plan_questions(user_input):
        on_progress("plan", "running", {"model": llm.model_name} if getattr(llm, "model_name", None) else None)
        plan = await plan_chain.ainvoke(user_input)
        return plan.model_copy(update={"original_question": user_input["user_question"]})

    def prepare_tasks(planner):
        tasks = prepare_plan(planner)
        on_progress("plan", "done", tasks)
        return tasks

    async def classify_tasks(tasks):
        on_progress("embedding", "running")
        classifier = get_classifier()
        questions = [task["english_query"] for task in tasks]
        # API Jina là đồng bộ nên đưa sang thread, tránh chặn endpoint xem tiến độ.
        vectors = await asyncio.to_thread(
            embed_questions, questions,
            config=classifier.embedding_config,
            request_interval=0, request_timeout=60, max_retries=2,
            stop=stop,
        )
        on_progress("embedding", "done", {
            "model": classifier.embedding_config["model"],
            "dimensions": vectors.shape[1],
            "batchSize": len(questions),
            "preview": vectors[0, :8].tolist(),
        })
        on_progress("classify", "running")
        # SVM đã huấn luyện gán một nhãn chủ đề cho mỗi câu hỏi con.
        labels = classifier.model.predict(vectors)
        for task, label in zip(tasks, labels):
            task["topic"] = classifier.topic_names[int(label)]
        on_progress("classify", "done", tasks)
        return tasks

    async def research_tasks(tasks):
        on_progress("agents", "running")
        # Tối đa parallel_agents nhánh chạy cùng lúc trong một phiên.
        slots = asyncio.Semaphore(SEARCH_LIMITS.parallel_agents)
        async with tavily_client() as client:
            budget = SearchBudget(client, stop=stop)
            failed = False

            async def research_one_task(task):
                nonlocal failed
                async with slots:
                    if failed:
                        return
                    budget.check_stop()
                    on_progress("task", "running", task)
                    try:
                        result = await run_agent_async(task, on_progress, search=budget.agent())
                    except Exception as error:
                        failed = True
                        on_progress("task", "error", {**task, "error": type(error).__name__})
                        raise
                    on_progress("task", "done", result)
                    return result

            # Tạo worker cho mọi nhánh, nhánh dư chờ semaphore.
            workers = [asyncio.create_task(research_one_task(task)) for task in tasks]
            try:
                return await asyncio.gather(*workers)
            finally:
                for worker in workers:
                    worker.cancel()
                await asyncio.gather(*workers, return_exceptions=True)

    def prepare_report(results):
        on_progress("agents", "done")
        on_progress("aggregation", "running")
        # Gom tóm tắt và tệp ghi chú để Research Lead viết báo cáo.
        merged = merge_results(results)
        on_progress("aggregation", "done")
        on_progress("report", "running", {"model": llm.model_name} if getattr(llm, "model_name", None) else None)
        return merged

    draft_instruction = "Gọi thêm create_report để lưu bản nháp ra đĩa.\n" if write_draft else ""
    nguoi_phan_xu = create_deep_agent(
        model=llm,
        backend=StateBackend(),
        tools=[create_report] if write_draft else [],
        system_prompt=(
            "Bạn là Trưởng nhóm Nghiên cứu (Research Lead). "
            "Các chuyên gia đã lưu dữ liệu trong /researches/*.md.\n"
            "1. Bắt đầu từ tóm tắt và URL nguồn của từng chuyên gia. Dùng read_file với ghi chú được nêu trong tóm tắt "
            "khi cần kiểm tra luận điểm quan trọng, giải quyết mâu thuẫn hoặc bổ sung phần còn thiếu.\n"
            "2. Đối chiếu, loại trùng và trả lời đúng câu hỏi gốc bằng tiếng Việt.\n"
            "3. Tổng hợp thành Markdown với tiêu đề, tóm tắt, các phần nghiên cứu, "
            "giới hạn và nguồn tham khảo. Chỉ dẫn URL có trong dữ liệu đã truy xuất.\n"
            "4. Ghi nội dung đầy đủ vào /final_report.md bằng write_file.\n"
            f"{draft_instruction}"
            "5. Nêu rõ thiếu bằng chứng, không bịa số liệu hoặc nguồn."
        ),
    )
    deep_research_pipeline = (
        normalize_input
        | RunnableLambda(plan_questions)
        | RunnableLambda(prepare_tasks)
        | RunnableLambda(classify_tasks)
        | RunnableLambda(research_tasks)
        | RunnableLambda(prepare_report)
        | nguoi_phan_xu
        | RunnableLambda(extract_final_report)
    )
    return deep_research_pipeline


if __name__ == "__main__":
    def print_progress(stage, status, data=None):
        print(f"{stage}: {status}")

    pipeline = build_research_pipeline(print_progress)
    question = input("Nhập câu hỏi nghiên cứu: ")
    output = asyncio.run(pipeline.ainvoke(question, config={"recursion_limit": 60}))
    print(output)
