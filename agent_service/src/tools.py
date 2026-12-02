import asyncio
import os
import re
from collections import defaultdict
from pathlib import Path
from urllib.parse import unquote_plus, urlsplit, urlunsplit
from uuid import uuid4

import httpx
from langchain.tools import tool

from .settings import REPORTS_DIR, SEARCH_LIMITS

TAVILY_SEARCH_URL = "https://api.tavily.com/search"
SITE_FILTER = re.compile(r'(?i)-?\bsite\s*:\s*(?:"[^"]*"|[^\s()]+)')
SINGLE_SITE = re.compile(r'(?i)\s+site\s*:\s*([a-z0-9-]+(?:\.[a-z0-9-]+)+)$')
TRACKING_PARAMS = {"fbclid", "gclid", "dclid", "msclkid"}
SEARCH_MESSAGES = {
    "budget": "Đã hết ngân sách Tavily. Tổng hợp từ nguồn đã có và ghi rõ những điểm còn thiếu.",
    "no_new_results": "Các truy vấn gần đây không bổ sung nguồn hữu ích. Tổng hợp từ nguồn đã có.",
    "timeout": "Đã hết thời gian chờ. Dùng bằng chứng đã có và ghi rõ giới hạn.",
    "provider_error": "Tavily tạm thời không truy xuất được. Dùng bằng chứng đã có và ghi rõ giới hạn.",
}


def safe_source_url(url):
    if not isinstance(url, str) or re.search(r"[\s\x00-\x1f\x7f\\]", url):
        return None
    try:
        parsed = urlsplit(url)
        host, port = parsed.hostname, parsed.port
    except ValueError:
        return None
    if parsed.scheme not in {"http", "https"} or not host or parsed.username is not None:
        return None
    netloc = f"[{host}]" if ":" in host else host
    if port is not None and port != (443 if parsed.scheme == "https" else 80):
        netloc += f":{port}"
    query = []
    for parameter in parsed.query.split("&"):
        name = unquote_plus(parameter.partition("=")[0]).casefold()
        if not name.startswith("utm_") and name not in TRACKING_PARAMS:
            query.append(parameter)
    fragment = parsed.fragment if parsed.fragment.startswith(("/", "!")) else ""
    return urlunsplit((parsed.scheme, netloc, parsed.path or "/", "&".join(query), fragment))


def references_source(text, url):
    boundary = r"""[\s<>\[\]()'"`]"""
    return bool(re.search(
        rf"(?<![\w/=%&-]){re.escape(url)}(?=$|{boundary}|[.,;:!?](?=$|{boundary}))", text,
    ))


def snippet_fingerprint(text):
    words = re.findall(r"\w+", text.casefold())
    if len(words) < 12:
        return None
    return set(zip(words, words[1:], words[2:], words[3:])), re.findall(r"\d+", text)


def near_duplicate(candidate, previous):
    if not candidate:
        return False
    words, numbers = candidate
    return any(
        numbers == other_numbers and len(words & other_words) >= 0.9 * min(len(words), len(other_words))
        for other_words, other_numbers in previous
    )


class SearchBudget:
    """One event loop owns the provider attempts and query cache for a run."""

    def __init__(self, client, limits=SEARCH_LIMITS, stop=None):
        self.client = client
        self.limits = limits
        self.stop = stop
        self.provider_calls = 0
        self.query_locks = defaultdict(asyncio.Lock)
        self.responses = {}
        self.urls = set()
        self.unavailable = False

    def agent(self):
        return AgentSearch(self)

    def check_stop(self):
        if self.stop is not None and self.stop.is_set():
            raise asyncio.CancelledError


class AgentSearch:
    def __init__(self, budget):
        self.budget = budget
        self.provider_calls = 0
        self.sources = {}
        self.fingerprints = []
        self.no_new_count = 0
        self.end_reason = None
        self.last_failure = None
        self.lock = asyncio.Lock()
        self.closed = False

    def stop_reason(self):
        budget = self.budget
        if self.provider_calls >= budget.limits.per_agent or budget.provider_calls >= budget.limits.per_run:
            return "budget"
        if self.no_new_count >= budget.limits.no_new_queries:
            return "no_new_results"
        if budget.unavailable:
            return "provider_error"
        return None

    async def query(self, query, report_attempt=None, max_results=None):
        budget = self.budget
        budget.check_stop()
        async with self.lock:
            budget.check_stop()
            if self.closed:
                raise asyncio.CancelledError
            if reason := self.stop_reason():
                self.end_reason = reason
                return self.reply(error=SEARCH_MESSAGES[reason], reason=reason)

            query = query.strip()
            keywords = re.sub(r'(?i)\b(AND|OR|NOT)\b', ' ', SITE_FILTER.sub(' ', query))
            if not re.search(r'[^\W_]', keywords):
                self.no_new_count += 1
                return self.reply(
                    error="Truy vấn chưa có từ khóa cụ thể.",
                    instruction="Gọi lại với từ khóa từ câu hỏi gốc, rồi thêm site: nếu cần.",
                )

            key = " ".join(query.casefold().split())
            async with budget.query_locks[key]:
                budget.check_stop()
                if self.closed:
                    raise asyncio.CancelledError
                if key in budget.responses:
                    return self.select(budget.responses[key])
                return await self.fetch(query, key, report_attempt, max_results)

    async def fetch(self, query, key, report_attempt, max_results):
        budget = self.budget
        limits = budget.limits
        maximum = limits.max_results if max_results is None else max(1, min(max_results, limits.max_results))
        payload = {
            "query": query, "search_depth": "basic", "max_results": maximum,
            "include_raw_content": False, "include_answer": False, "include_published_date": True,
        }
        if scope := SINGLE_SITE.search(query):
            payload.update(query=query[:scope.start()], include_domains=[scope[1].lower()])
        attempts = 0
        for retry in range(limits.retries + 1):
            if retry:
                await asyncio.sleep(limits.retry_delay)
            budget.check_stop()
            if self.closed:
                raise asyncio.CancelledError
            if reason := self.stop_reason():
                self.end_reason = reason
                return self.reply(attempts=attempts, error=SEARCH_MESSAGES[reason], reason=reason)
            if report_attempt:
                report_attempt(attempts + 1)
            budget.check_stop()
            # Mỗi lần gửi HTTP tính một lượt Tavily, kể cả retry.
            self.provider_calls += 1
            budget.provider_calls += 1
            attempts += 1
            try:
                async with asyncio.timeout(limits.attempt_timeout):
                    response = await budget.client.post(TAVILY_SEARCH_URL, json=payload)
            except (TimeoutError, httpx.TimeoutException):
                failure = "timeout"
                continue
            except httpx.TransportError:
                failure = "provider_error"
                continue
            budget.check_stop()
            if self.closed:
                raise asyncio.CancelledError
            status = response.status_code
            if status in {408, 429, 434} or status >= 500:
                failure = "provider_error"
                continue
            if status in {400, 422}:
                self.no_new_count += 1
                return self.reply(
                    attempts=attempts, error="Tavily từ chối truy vấn.",
                    instruction="Viết lại từ khóa tìm kiếm và gọi lại nếu còn thiếu bằng chứng.",
                )
            if status != 200:
                budget.unavailable = status in {401, 403, 432, 433}
                failure = "provider_error"
                break
            try:
                rows = response.json()["results"]
                if not isinstance(rows, list):
                    raise ValueError("Tavily results must be a list")
            except (KeyError, TypeError, ValueError):
                failure = "provider_error"
                break
            candidates = {}
            for row in rows[:maximum]:
                if not isinstance(row, dict) or not (url := safe_source_url(row.get("url"))):
                    continue
                candidate = {
                    "url": url, "title": str(row.get("title") or url)[:200],
                    "content": str(row.get("content") or "")[:limits.snippet_chars],
                }
                score = row.get("score")
                if isinstance(score, (int, float)):
                    candidate["score"] = score
                if isinstance(row.get("published_date"), str):
                    candidate["published_date"] = row["published_date"][:64]
                if url not in candidates or candidate.get("score", 0) > candidates[url].get("score", 0):
                    candidates[url] = candidate
            budget.responses[key] = list(candidates.values())
            return self.select(budget.responses[key], attempts, len(rows))

        budget.check_stop()
        if self.closed:
            raise asyncio.CancelledError
        self.last_failure = failure
        return self.reply(attempts=attempts, error=SEARCH_MESSAGES[failure], reason=failure)

    def select(self, candidates, attempts=0, raw_count=0):
        budget = self.budget
        urls = {source["url"] for source in candidates}
        new_count = len(urls - budget.urls)
        budget.urls.update(urls)
        selected = []
        for source in candidates:
            url = source["url"]
            if url in self.sources or source.get("score", 1) < budget.limits.min_score or not source["content"].strip():
                continue
            fingerprint = snippet_fingerprint(source["content"])
            if near_duplicate(fingerprint, self.fingerprints):
                continue
            if fingerprint:
                self.fingerprints.append(fingerprint)
            self.sources[url] = source
            selected.append(source)
        self.no_new_count = 0 if selected else self.no_new_count + 1
        retrieved = [{"url": source["url"], "title": source["title"]} for source in candidates]
        return self.reply(
            attempts=attempts, results=selected, rawResultCount=raw_count, retrievedSources=retrieved,
            uniqueResultCount=len(retrieved), newSessionResultCount=new_count,
            reused=attempts == 0,
            **({"instruction": "Không có nguồn hữu ích mới. Chỉ tìm tiếp nếu còn một điểm quan trọng chưa có bằng chứng."}
               if not selected else {}),
        )

    @staticmethod
    def reply(attempts=0, **data):
        return {
            "results": [], "retrievedSources": [], "providerCalls": attempts,
            "rawResultCount": 0, "uniqueResultCount": 0, "newSessionResultCount": 0, **data,
        }


def tavily_client():
    return httpx.AsyncClient(
        headers={"Authorization": f"Bearer {os.environ['TAVILY_API_KEY']}"},
        follow_redirects=False, timeout=None,
    )


@tool(description="Tìm kiếm thông tin mới nhất trên Internet theo từ khóa query.")
def research_web(query: str, max_reqsult: int = SEARCH_LIMITS.max_results):
    async def search():
        async with tavily_client() as client:
            return await SearchBudget(client).agent().query(query, max_results=max_reqsult)

    return asyncio.run(search())


@tool(description="Tao file bao cao ghi vao o dia dua tren chu de")
def create_report(content: str, name_file:str) -> str:
    # Chỉ cho phép tên file, không cho Agent ghi ra ngoài thư mục reports.
    name = re.sub(r"[^\w-]+", "_", Path(name_file).stem).strip("_")[:100]
    file_path = REPORTS_DIR / "drafts" / f"{name or 'bao_cao'}-{uuid4().hex}.md"
    file_path.parent.mkdir(parents=True, exist_ok=True)
    file_path.write_text(content, encoding="utf-8")
    return f"Đã lưu bản nháp {file_path.name}."
