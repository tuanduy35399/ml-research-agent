from langchain.tools import tool
from tavily import TavilyClient
from pathlib import Path
import os
import re

from .settings import PROJECT_DIR

@tool(description="Tìm kiếm thông tin mới nhất trên Internet theo từ khóa query.")
def research_web(query:str, max_reqsult:int=5):
    tavi_client = TavilyClient(api_key=os.environ["TAVILY_API_KEY"])
    return tavi_client.search(query=query, 
                              max_results=max(1, min(max_reqsult, 5)))

@tool(description="Tao file bao cao ghi vao o dia dua tren chu de")
def create_report(content: str, name_file:str) -> str:
    # Chỉ cho phép tên file, không cho Agent ghi ra ngoài thư mục reports.
    name = re.sub(r"[^\w-]+", "_", Path(name_file).stem).strip("_")[:100]
    file_path = PROJECT_DIR / "agent_service" / "reports" / f"{name or 'bao_cao'}.md"
    file_path.parent.mkdir(parents=True, exist_ok=True)
    file_path.write_text(content, encoding="utf-8")
    return f"File duoc luu tai {file_path}."
