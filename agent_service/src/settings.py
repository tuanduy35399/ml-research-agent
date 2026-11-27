"""Đường dẫn và cấu hình chung. API key chỉ được đọc ở backend."""

import os
from pathlib import Path

from dotenv import load_dotenv

PROJECT_DIR = Path(__file__).resolve().parents[2]
load_dotenv(PROJECT_DIR / ".env")

RESULTS_DIR = PROJECT_DIR / os.getenv("ML_RESULTS_DIR", "ML/ml_results")
DATA_DIR = PROJECT_DIR / os.getenv("RESEARCH_DATA_DIR", "agent_service/data")
REPORTS_DIR = DATA_DIR / "reports"
RUNS_DIR = DATA_DIR / "runs"
DEFAULT_MODE = os.getenv("RESEARCH_MODE", "demo")


def missing_api_keys():
    names = ["OPENAI_API_KEY", "MODEL_NAME", "TAVILY_API_KEY"]
    missing = [name for name in names if not os.getenv(name, "").strip()]
    if not (os.getenv("JINA_API_KEY") or os.getenv("JINA_AI_API_TOKEN")):
        missing.append("JINA_API_KEY")
    return missing
