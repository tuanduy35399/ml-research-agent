from langchain.tools import tool
from tavily import TavilyClient
from tavily.exceptions import BadRequestError
from pathlib import Path
from uuid import uuid4
import os
import re

from .settings import REPORTS_DIR

@tool(description="Tìm kiếm thông tin mới nhất trên Internet theo từ khóa query.")
def research_web(query:str, max_reqsult:int=5):
    # Prompt không bảo đảm LLM luôn tuân thủ, nên kiểm tra trước khi gọi API.
    search_terms = re.sub(r'(?i)-?\bsite\s*:\s*(?:"[^"]*"|[^\s()]+)', ' ', query)
    search_terms = re.sub(r'(?i)\b(AND|OR|NOT)\b', ' ', search_terms)
    if not re.search(r'[^\W_]', search_terms):
        return {
            "results": [],
            "error": "Truy vấn chưa có từ khóa tìm kiếm, chỉ có bộ lọc website hoặc ký tự rỗng.",
            "instruction": "Gọi lại công cụ với từ khóa cụ thể từ câu hỏi được giao. "
                           "Ví dụ: AI healthcare applications site:who.int. Không gửi lại truy vấn cũ.",
        }
    tavi_client = TavilyClient(api_key=os.environ["TAVILY_API_KEY"])
    try:
        return tavi_client.search(query=query.strip(), max_results=max(1, min(max_reqsult, 5)))
    except BadRequestError as error:
        # Trả lỗi cho Agent sửa truy vấn, không để lỗi 400 làm dừng toàn pipeline.
        return {
            "results": [], "error": str(error),
            "instruction": "Viết lại truy vấn bằng từ khóa từ câu hỏi gốc, bỏ bộ lọc site: "
                           "và gọi lại công cụ. Không xem phản hồi lỗi này là bằng chứng nghiên cứu.",
        }

@tool(description="Tao file bao cao ghi vao o dia dua tren chu de")
def create_report(content: str, name_file:str) -> str:
    # Chỉ cho phép tên file, không cho Agent ghi ra ngoài thư mục reports.
    name = re.sub(r"[^\w-]+", "_", Path(name_file).stem).strip("_")[:100]
    file_path = REPORTS_DIR / "drafts" / f"{name or 'bao_cao'}-{uuid4().hex}.md"
    file_path.parent.mkdir(parents=True, exist_ok=True)
    file_path.write_text(content, encoding="utf-8")
    return f"Đã lưu bản nháp {file_path.name}."
