"""Demo có nhãn rõ ràng, không gọi API và không giả nguồn web đã truy xuất."""

import asyncio
import re

from .phases import prepare_plan
from .schema import ResearchPlan, Sub_Agent
from .topics import demo_topic


async def run_demo(query, on_progress):
    on_progress("plan", "running")
    await asyncio.sleep(0.4)
    parts = [part.strip() for part in re.split(r"[?;\n]+", query) if len(part.strip()) >= 8][:3]
    if not parts:
        parts = [query]
    # Câu hỏi đa lĩnh vực phổ biến trong phần gợi ý: thể hiện thành ba nhánh.
    domains = [word for word in ["giáo dục", "y tế", "kinh tế"] if word in query.lower()]
    if len(domains) > 1:
        parts = [f"Phân tích khía cạnh {domain} trong yêu cầu: {query}" for domain in domains]
    plan = ResearchPlan(
        original_question=query, analysis="Kế hoạch demo, chưa sử dụng LLM.",
        sub_tasks=[Sub_Agent(
            agent_id=f"sub_agent_{index + 1}", role="Agent nghiên cứu " + demo_topic(part),
            sub_query=part, english_query=part,
        ) for index, part in enumerate(parts)],
    )
    tasks = prepare_plan(plan)
    on_progress("plan", "done", tasks)
    on_progress("embedding", "running")
    await asyncio.sleep(0.3)
    on_progress("embedding", "done")
    on_progress("classify", "running")
    for task in tasks:
        task["topic"] = demo_topic(task["sub_query"])
    await asyncio.sleep(0.3)
    on_progress("classify", "done", tasks)
    on_progress("agents", "running")
    limit = asyncio.Semaphore(2)

    async def research_task(task):
        async with limit:
            on_progress("task", "running", task)
            await asyncio.sleep(0.7)
            result = {
                "agent_id": task["agent_id"], "sources": [],
                "summary": f"Demo nhánh {task['topic']}: đã nhận câu hỏi và cấu hình ưu tiên nguồn. "
                           "Chưa gọi Tavily; cần chạy chế độ API thật để thu thập bằng chứng.",
            }
            on_progress("task", "done", result)
            return result

    results = await asyncio.gather(*(research_task(task) for task in tasks))
    on_progress("agents", "done")
    on_progress("report", "running")
    await asyncio.sleep(0.4)
    paragraphs = [
        f"# {query}",
        "## Tóm tắt",
        "Đây là báo cáo demo để kiểm tra luồng giao diện và endpoint. "
        "Phân loại trong phiên dùng từ khóa; chưa gọi LLM, Jina hoặc Tavily.",
    ]
    for task, result in zip(tasks, results):
        paragraphs.extend([f"## {task['topic']}", task["sub_query"], result["summary"]])
    paragraphs.extend([
        "## Giới hạn và kiểm chứng",
        "Báo cáo demo không đưa ra kết luận thực tế. Cần cấu hình API và chạy lại ở chế độ thật.",
        "## Nguồn tham khảo", "Chưa truy xuất nguồn web trong chế độ demo.",
    ])
    return "\n\n".join(paragraphs) + "\n"
