"""Giữ luồng RunnableLambda cũ, bổ sung ML và thông báo tiến độ cho HTTP API."""

import asyncio

from deepagents import create_deep_agent
from deepagents.backends import StateBackend
from langchain_core.runnables import RunnableLambda

from .llm import get_llm
from .ml_service import get_classifier
from .phases import (
    prepare_plan, run_agent_sync, run_agent_async, merge_results, extract_final_report,
)
from .promtps import LEADER_PROMPT
from .schema import ResearchPlan
from .tools import create_report
from ML.topic_classifier import embed_questions


# Như code ban đầu: chuẩn hóa đầu vào trước khi lập kế hoạch.
normalize_input = RunnableLambda(
    lambda x: {"user_question": x} if isinstance(x, str) else x
)


def build_research_pipeline(on_progress):
    llm = get_llm()
    plan_chain = LEADER_PROMPT | llm.with_structured_output(ResearchPlan)

    async def plan_questions(user_input):
        on_progress("plan", "running", {"model": llm.model_name} if getattr(llm, "model_name", None) else None)
        return await plan_chain.ainvoke(user_input)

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
        )
        on_progress("embedding", "done", {
            "model": classifier.embedding_config["model"],
            "dimensions": vectors.shape[1],
            "batchSize": len(questions),
            "preview": vectors[0, :8].tolist(),
        })
        on_progress("classify", "running")
        labels = classifier.model.predict(vectors)
        for task, label in zip(tasks, labels):
            task["topic"] = classifier.topic_names[int(label)]
        on_progress("classify", "done", tasks)
        return tasks

    def start_research(tasks):
        on_progress("agents", "running")
        return tasks

    async def research_one_task(task):
        on_progress("task", "running", task)
        try:
            result = await run_agent_async(task, on_progress)
        except Exception as error:
            on_progress("task", "error", {**task, "error": type(error).__name__})
            raise
        on_progress("task", "done", result)
        return result

    def prepare_report(results):
        on_progress("agents", "done")
        on_progress("aggregation", "running")
        merged = merge_results(results)
        on_progress("aggregation", "done")
        on_progress("report", "running", {"model": llm.model_name} if getattr(llm, "model_name", None) else None)
        return merged

    nguoi_phan_xu = create_deep_agent(
        model=llm,
        backend=StateBackend(),
        tools=[create_report],
        system_prompt=(
            "Bạn là Trưởng nhóm Nghiên cứu (Research Lead). "
            "Các chuyên gia đã lưu dữ liệu trong /researches/*.md.\n"
            "1. Dùng ls và read_file để đọc các file /researches/*.md.\n"
            "2. Đối chiếu, loại trùng và trả lời đúng câu hỏi gốc bằng tiếng Việt.\n"
            "3. Tổng hợp thành Markdown với tiêu đề, tóm tắt, các phần nghiên cứu, "
            "giới hạn và nguồn tham khảo. Chỉ dẫn URL có trong dữ liệu đã truy xuất.\n"
            "4. Gọi create_report để lưu báo cáo; đồng thời write_file nội dung đầy đủ "
            "vào /final_report.md để ứng dụng đọc lại chính báo cáo đó.\n"
            "5. Nêu rõ thiếu bằng chứng, không bịa số liệu hoặc nguồn."
        ),
    )
    sub_agent_runner = RunnableLambda(func=run_agent_sync, afunc=research_one_task)

    # Giữ cách lắp pipeline và giới hạn hai Agent song song của dự án ban đầu.
    deep_research_pipeline = (
        normalize_input
        | RunnableLambda(plan_questions)
        | RunnableLambda(prepare_tasks)
        | RunnableLambda(classify_tasks)
        | RunnableLambda(start_research)
        | sub_agent_runner.map().with_config({"max_concurrency": 2})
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
