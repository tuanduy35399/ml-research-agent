"""Đường dẫn và cấu hình chung. API key chỉ được đọc ở backend."""

import os
from dataclasses import dataclass
from pathlib import Path

from dotenv import load_dotenv

PROJECT_DIR = Path(__file__).resolve().parents[2]
load_dotenv(PROJECT_DIR / ".env")

RESULTS_DIR = PROJECT_DIR / os.getenv("ML_RESULTS_DIR", "ML/ml_results")
DATA_DIR = PROJECT_DIR / os.getenv("RESEARCH_DATA_DIR", "agent_service/data")
REPORTS_DIR = DATA_DIR / "reports"
RUNS_DIR = DATA_DIR / "runs"
DEFAULT_MODE = os.getenv("RESEARCH_MODE", "demo")


@dataclass(frozen=True)
class SearchLimits:
    max_tasks: int = 3
    parallel_agents: int = 2
    per_run: int = 15
    per_agent: int = 5
    max_results: int = 5
    attempt_timeout: float = 15
    retries: int = 1
    retry_delay: float = 0.25
    agent_timeout: float = 75
    agent_recursion: int = 24
    no_new_queries: int = 2
    min_score: float = 0.20
    snippet_chars: int = 800


SEARCH_LIMITS = SearchLimits()


def missing_api_keys():
    names = ["OPENAI_API_KEY", "MODEL_NAME", "TAVILY_API_KEY"]
    missing = [name for name in names if not os.getenv(name, "").strip()]
    if not (os.getenv("JINA_API_KEY") or os.getenv("JINA_AI_API_TOKEN")):
        missing.append("JINA_API_KEY")
    return missing
