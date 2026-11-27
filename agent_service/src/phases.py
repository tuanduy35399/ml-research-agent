import asyncio
from itertools import count

from .schema import ResearchPlan
from .promtps import SUBAGENT_RESEARCH_PROMPT
from deepagents import create_deep_agent
from .llm import get_llm
from deepagents.backends import StateBackend
from .tools import research_web
from langchain.messages import HumanMessage
from langchain.tools import tool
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

def build_agent(task: dict, on_progress=None):
    print(f"func build_agent: Dang xay dung agent {task['agent_id']}...")
    formatted_prompt_sub_agent =SUBAGENT_RESEARCH_PROMPT.format(
        role= task["role"], 
        sub_query= task["sub_query"],
        original_question=task["original_question"],
        output_file= task["output_file"],
        topic=task.get("topic", "Society & Culture"),
        search_policy=SEARCH_POLICIES[task.get("topic", "Society & Culture")],
    )
    sources = []

    def search_for_task(query: str, max_reqsult: int = 5):
        result = research_web.invoke({"query": query, "max_reqsult": max_reqsult})
        # Giữ lại chính các URL Tavily đã trả, không lấy URL do LLM tự viết.
        sources.extend(result.get("results", []))
        return result

    description = "Tìm kiếm thông tin trên web và trả nội dung cùng URL nguồn."
    call_ids = count(1)

    async def tracked_search(query: str, max_reqsult: int = 5):
        data = {"agent_id": task["agent_id"], "call_id": next(call_ids)}
        on_progress("search", "running", data)
        try:
            result = await asyncio.to_thread(search_for_task, query, max_reqsult)
        except Exception as error:
            on_progress("search", "error", {**data, "error": type(error).__name__})
            raise
        if result.get("error"):
            on_progress("search", "error", {**data, "error": "Công cụ yêu cầu sửa truy vấn."})
        else:
            on_progress("search", "done", {**data, "sources": result.get("results", [])})
        return result

    search_tool = tool("search_for_task", description=description)(tracked_search if on_progress else search_for_task)

    agent= create_deep_agent(model=get_llm(),
                             backend=StateBackend(),
                             tools=[search_tool],
                             system_prompt=formatted_prompt_sub_agent)

    print(f"Xay dung xong agent {task['agent_id']}")
    agent_input= {
        "messages": [HumanMessage(content= task["sub_query"])]
    }
    
    return agent, agent_input, sources
def run_agent_sync(task: dict) ->dict:
    
    agent, agent_input, sources= build_agent(task)
    
    print(f"[{task["agent_id"]}] | Dang tien hanh nghien cuu")
    result= agent.invoke(agent_input)
    print(f"[{task['agent_id']}] | Hoan thanh cong viec!!")
    return {
            "agent_id":task["agent_id"],
            # "role":task["role"],
            # "sub_query": task["sub_query"],
            "original_question":task["original_question"],
            "summary": result["messages"][-1].content,
            "files": result.get("files", {}),
            "sources": sources,
    }

async def run_agent_async(task: dict, on_progress=None) ->dict:
    
    agent, agent_input, sources= build_agent(task, on_progress)
    print(f"[{task["agent_id"]}] | Dang tien hanh nghien cuu")
    result= await agent.ainvoke(agent_input, config={"recursion_limit": 60})
    print(f"[{task['agent_id']}] | Hoan thanh cong viec!!")
    return {
            "agent_id":task["agent_id"],
            # "role":task["role"],
            # "sub_query": task["sub_query"],
            "original_question":task["original_question"],
            "summary": result["messages"][-1].content,
            "files": result.get("files", {}),
            "sources": sources,
    }

#gop ket qua lai
def merge_results(sub_results: list[dict]) -> dict:
    print("Dang tong hop du lieu tu cac sub_agent...")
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
    # print(f'Ham extract final report {files}')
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

