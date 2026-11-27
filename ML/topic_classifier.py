"""Embedding bằng Jina API và dự đoán chủ đề bằng mô hình đã train."""

import asyncio
import hashlib
import html
import json
import os
import re
import time
from email.utils import parsedate_to_datetime
from pathlib import Path

import joblib
import numpy as np
import requests


EMBEDDING_CONFIG = {
    "model": "jina-embeddings-v5-text-small",
    "task": "classification",
    "dimensions": 1024,
    "normalized": True,
    "embedding_type": "float",
}
DEFAULT_MODEL_PATH = Path(__file__).parent / "ml_results" / "topic_classifier.joblib"


def clean_text(text: str) -> str:
    """Bỏ thẻ HTML và khoảng trắng thừa; giữ nguyên chữ hoa, dấu và nội dung."""
    text = re.sub(r"<[^>]+>", " ", html.unescape(text))
    return " ".join(text.split())


def embed_questions(
    questions, config=None, batch_size=32, cache_dir=None,
    request_interval=5, request_timeout=120, max_retries=5, *, stop=None,
):
    """Một câu hỏi thành một vector. Train và dự đoán dùng chung hàm này.

    Cache phụ thuộc cả nội dung và cấu hình. Batch đã lưu không gọi lại API.
    Giãn các request, tự chờ và thử lại khi bị giới hạn hoặc lỗi máy chủ tạm thời.
    """
    if not isinstance(questions, list) or any(not isinstance(q, str) for q in questions):
        raise TypeError("questions phải là list[str].")
    if not isinstance(batch_size, int) or batch_size < 1:
        raise ValueError("batch_size phải là số nguyên dương.")
    if request_interval < 0 or request_timeout <= 0:
        raise ValueError("request_interval phải >= 0 và request_timeout phải > 0.")
    if not isinstance(max_retries, int) or max_retries < 0:
        raise ValueError("max_retries phải là số nguyên không âm.")
    config = dict(EMBEDDING_CONFIG if config is None else config)
    texts = [clean_text(q) for q in questions]
    if any(not text for text in texts):
        raise ValueError("Câu hỏi không được rỗng sau khi làm sạch.")
    if not texts:
        return np.empty((0, config["dimensions"]), dtype=np.float32)
    if cache_dir is not None:
        cache_dir = Path(cache_dir)
        cache_dir.mkdir(parents=True, exist_ok=True)

    def pause(seconds):
        if stop is None:
            time.sleep(seconds)
        elif stop.wait(seconds):
            raise asyncio.CancelledError

    batches = []
    for start in range(0, len(texts), batch_size):
        batch = texts[start : start + batch_size]
        cache_path = None
        if cache_dir is not None:
            content = json.dumps({"config": config, "texts": batch}, sort_keys=True)
            key = hashlib.sha256(content.encode("utf-8")).hexdigest()
            cache_path = cache_dir / f"{key}.npy"

        if cache_path is not None and cache_path.exists():
            vectors = np.load(cache_path, allow_pickle=False)
        else:
            api_key = os.getenv("JINA_API_KEY") or os.getenv("JINA_AI_API_TOKEN")
            if not api_key:
                raise ValueError("Thiếu JINA_API_KEY. Thêm key vào .env rồi chạy lại.")
            # Giữ cấu trúc template Jina: url -> headers -> data -> requests.post.
            url = "https://api.jina.ai/v1/embeddings"
            headers = {
                "Content-Type": "application/json",
                "Authorization": f"Bearer {api_key}",
            }
            data = {**config, "input": batch}
            for attempt in range(max_retries + 1):
                # Chỉ chờ khi cần gọi API; batch lấy từ cache không phải chờ.
                pause(request_interval)
                response = requests.post(
                    url, headers=headers, data=json.dumps(data), timeout=request_timeout,
                )
                if stop is not None and stop.is_set():
                    response.close()
                    raise asyncio.CancelledError
                if response.status_code not in (429, 500, 502, 503, 504) or attempt == max_retries:
                    response.raise_for_status()
                    break

                # Nếu API không báo thời gian chờ, dùng 30 -> 60 -> 120 giây.
                wait_seconds = min(30 * 2**attempt, 120)
                retry_after = response.headers.get("Retry-After")
                if retry_after:
                    try:
                        retry_seconds = float(retry_after)
                    except ValueError:
                        try:
                            retry_seconds = parsedate_to_datetime(retry_after).timestamp() - time.time()
                        except (TypeError, ValueError, OverflowError):
                            retry_seconds = 0
                    wait_seconds = max(wait_seconds, retry_seconds)
                print(
                    f"Jina HTTP {response.status_code}: chờ {wait_seconds:.0f} giây, "
                    f"thử lại {attempt + 1}/{max_retries}...", flush=True,
                )
                response.close()
                pause(wait_seconds)
            # Dùng index để giữ đúng thứ tự câu hỏi và nhãn, kể cả khi API trả đảo thứ tự.
            data = sorted(response.json()["data"], key=lambda item: item["index"])
            if [item["index"] for item in data] != list(range(len(batch))):
                raise ValueError("Jina trả thiếu hoặc trùng index của câu hỏi.")
            vectors = np.asarray([item["embedding"] for item in data], dtype=np.float32)

        if vectors.shape != (len(batch), config["dimensions"]) or not np.isfinite(vectors).all():
            raise ValueError("Embedding sai số chiều hoặc chứa giá trị không hợp lệ.")
        if cache_path is not None and not cache_path.exists():
            np.save(cache_path, vectors)
        batches.append(vectors)

    return np.vstack(batches).astype(np.float32)


class TopicClassifier:
    """Nạp một lần khi khởi động ứng dụng, rồi gọi classify_topics cho mỗi yêu cầu."""

    def __init__(self, model_path=DEFAULT_MODEL_PATH):
        # Bundle chỉ chứa mô hình sklearn và cấu hình; không lưu API key.
        bundle = joblib.load(model_path)
        self.model = bundle["classifier"]
        self.embedding_config = bundle["embedding_config"]
        self.topic_names = bundle["topic_names"]

    def classify_topics(self, questions: list[str]) -> list[dict]:
        if not isinstance(questions, list):
            raise TypeError("questions phải là list[str].")
        if not questions:
            return []
        vectors = embed_questions(questions, config=self.embedding_config)
        labels = self.model.predict(vectors)
        return [
            {"question": question, "topic_id": int(label), "topic": self.topic_names[int(label)]}
            for question, label in zip(questions, labels)
        ]
