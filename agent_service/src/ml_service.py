"""Đọc kết quả Colab và dùng lại đúng bộ phân loại đã huấn luyện."""

import csv
import json
from functools import lru_cache

import numpy as np

from ML.topic_classifier import TopicClassifier, embed_questions
from .settings import RESULTS_DIR
from .topics import TOPIC_NAMES, SEARCH_POLICIES, demo_topic


@lru_cache(maxsize=1)
def get_classifier():
    return TopicClassifier(RESULTS_DIR / "topic_classifier.joblib")


def read_csv(name):
    with (RESULTS_DIR / name).open(encoding="utf-8", newline="") as file:
        return list(csv.DictReader(file))


def get_overview():
    experiment = json.loads((RESULTS_DIR / "experiment_config.json").read_text(encoding="utf-8"))
    counts = read_csv("class_counts.csv")
    metrics = []
    validation = {row["model"]: row for row in read_csv("validation_metrics.csv")}
    for row in read_csv("test_metrics.csv"):
        metrics.append({
            "name": row["model"],
            "accuracy": float(row["accuracy"]),
            "macroF1": float(row["macro_f1"]),
            "trainSeconds": float(row["train_seconds"]),
            "predictSeconds": float(row["predict_seconds"]),
            "validationMacroF1": float(validation[row["model"]]["macro_f1"]),
            "selected": row["selected_by_validation"].lower() == "true",
        })
    distribution = []
    for row in counts:
        distribution.append({
            "label": row["topic"], "train": int(row["train"]),
            "validation": int(row["val"]), "test": int(row["test"]),
        })
    return {
        "dataset": experiment["dataset"],
        "revision": experiment["dataset_revision"],
        "embedding": experiment["embedding_config"],
        "selectedModel": experiment["selected_model"],
        "distribution": distribution,
        "metrics": metrics,
        "modelReady": (RESULTS_DIR / "topic_classifier.joblib").exists(),
        "confusionMatrixUrl": "/api/ml/confusion-matrix.png",
        "classificationReport": (RESULTS_DIR / "classification_report.txt").read_text(encoding="utf-8"),
    }


def classify_questions(questions, mode):
    if mode == "demo":
        results = []
        for question in questions:
            topic = demo_topic(question)
            results.append({
                "question": question, "topic_id": TOPIC_NAMES.index(topic),
                "topic": topic, "vector": [], "search_policy": SEARCH_POLICIES[topic],
            })
        return {"mode": "demo", "model": None, "predictions": results}

    classifier = get_classifier()
    vectors = embed_questions(
        questions, config=classifier.embedding_config,
        request_interval=0, request_timeout=60, max_retries=2,
    )
    labels = classifier.model.predict(vectors)
    results = []
    for question, label, vector in zip(questions, labels, vectors):
        topic = classifier.topic_names[int(label)]
        results.append({
            "question": question, "topic_id": int(label), "topic": topic,
            "vector": vector[:8].tolist(), "search_policy": SEARCH_POLICIES[topic],
        })
    return {"mode": "live", "model": "SVM", "predictions": results}


def predict_saved_sample():
    # Mẫu này có vector Jina thật từ Colab, nên không cần gọi API lần nữa.
    with (RESULTS_DIR / "test.csv").open(encoding="utf-8", newline="") as file:
        row = next(csv.DictReader(file))
    with np.load(RESULTS_DIR / "embeddings.npz", allow_pickle=False) as vectors:
        vector = vectors["X_test"][:1]
    classifier = get_classifier()
    label = int(classifier.model.predict(vector)[0])
    topic = classifier.topic_names[label]
    return {
        "mode": "saved_sample", "model": "SVM",
        "predictions": [{
            "question": row["text"], "topic_id": label, "topic": topic,
            "actual_topic": classifier.topic_names[int(row["topic"])],
            "vector": vector[0, :8].tolist(), "search_policy": SEARCH_POLICIES[topic],
        }],
    }
