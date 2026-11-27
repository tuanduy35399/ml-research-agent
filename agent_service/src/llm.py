import os
from functools import lru_cache

from dotenv import dotenv_values
from langchain_openai import ChatOpenAI
from . import settings  # Nạp .env qua cấu hình chung trước khi tạo LLM.


@lru_cache(maxsize=1)
def get_llm():
    # Chỉ tạo LLM khi chạy thật. Backend vẫn khởi động được khi chưa điền key.
    base_url = os.getenv("BASE_URL") or None
    api_key = os.getenv("OPENAI_API_KEY") or None
    if base_url:
        project = dotenv_values(settings.PROJECT_DIR / ".env")
        project_url = project.get("BASE_URL") or ""
        if project_url.rstrip("/") == base_url.rstrip("/"):
            # Keep the gateway URL and its project key paired despite inherited Windows variables.
            api_key = project.get("OPENAI_API_KEY") or api_key
    return ChatOpenAI(
        model=os.environ["MODEL_NAME"],
        base_url=base_url,
        api_key=api_key,
        temperature=0.5,
        timeout=float(os.getenv("LLM_TIMEOUT_SECONDS", "180")),
        max_retries=int(os.getenv("LLM_MAX_RETRIES", "1")),
    )
