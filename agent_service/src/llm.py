import os
from functools import lru_cache

from langchain_openai import ChatOpenAI
from . import settings  # Nạp .env qua cấu hình chung trước khi tạo LLM.


@lru_cache(maxsize=1)
def get_llm():
    # Chỉ tạo LLM khi chạy thật. Backend vẫn khởi động được khi chưa điền key.
    return ChatOpenAI(
        model=os.environ["MODEL_NAME"],
        base_url=os.getenv("BASE_URL") or None,
        temperature=0.5,
        timeout=90,
        max_retries=2,
    )
