"""Hàm dùng chung cho extract_test_images.py và publish_listening_set.py.

Chỉ dùng thư viện chuẩn của Python. Đọc/ghi data.csv giữ nguyên thứ tự cột và dấu phân cách gốc.
"""
from __future__ import annotations

import csv
import json
import os
import re
import shutil
import sys
from pathlib import Path

CSV_NAME = "data.csv"
GRAPHIC_PATTERN = re.compile(r"look\s+at\s+the\s+(graphic|chart|table|map|schedule|list|floor\s*plan)", re.I)


def configure_stdout() -> None:
    """Windows console mặc định cp1252 -> in tiếng Việt bị lỗi. Ép UTF-8."""
    for stream in (sys.stdout, sys.stderr):
        try:
            stream.reconfigure(encoding="utf-8", errors="replace")
        except Exception:  # noqa: BLE001
            pass


def natural_key(value) -> list:
    return [int(t) if t.isdigit() else t.lower() for t in re.split(r"(\d+)", str(value))]


def find_test_dirs(root: Path) -> list[Path]:
    """Trả về các thư mục Test (có data.csv). root có thể là 1 Test hoặc cả bộ đề chứa nhiều Test."""
    root = root.resolve()
    if (root / CSV_NAME).is_file():
        return [root]
    found = {p.parent for p in root.glob(f"*/{CSV_NAME}")} | {p.parent for p in root.glob(f"*/*/{CSV_NAME}")}
    return sorted(found, key=lambda p: natural_key(p.relative_to(root).as_posix()))


def read_csv(path: Path) -> tuple[list[str], list[dict], str]:
    text = path.read_text(encoding="utf-8-sig")
    sample = text[:20000]
    delimiter = ","
    try:
        delimiter = csv.Sniffer().sniff(sample, delimiters=",\t;").delimiter
    except csv.Error:
        pass
    reader = csv.DictReader(text.splitlines(keepends=True), delimiter=delimiter)
    fieldnames = [f.strip() for f in (reader.fieldnames or [])]
    rows = []
    for raw in reader:
        rows.append({(k or "").strip(): (v if v is not None else "") for k, v in raw.items()})
    return fieldnames, rows, delimiter


def write_csv(path: Path, fieldnames: list[str], rows: list[dict], delimiter: str = ",") -> None:
    backup = path.with_suffix(path.suffix + ".bak")
    if not backup.exists():
        shutil.copy2(path, backup)  # giữ bản gốc lần đầu
    tmp = path.with_suffix(path.suffix + ".tmp")
    with tmp.open("w", encoding="utf-8-sig", newline="") as fh:
        writer = csv.DictWriter(fh, fieldnames=fieldnames, delimiter=delimiter, extrasaction="ignore")
        writer.writeheader()
        writer.writerows(rows)
    os.replace(tmp, path)


def to_int(value, default: int | None = None) -> int | None:
    m = re.search(r"\d+", str(value or ""))
    return int(m.group()) if m else default


def question_numbers_list(value) -> list[int]:
    nums = [int(n) for n in re.findall(r"\d+", str(value or ""))]
    if len(nums) == 2 and nums[1] > nums[0] and nums[1] - nums[0] <= 5:
        return list(range(nums[0], nums[1] + 1))
    return nums


def row_part(row: dict) -> int | None:
    return to_int(row.get("part"))


def sort_rows(rows: list[dict]) -> list[dict]:
    """Thứ tự chuẩn: Part tăng dần, rồi segment_index (hoặc số câu đầu tiên)."""
    def key(r):
        nums = question_numbers_list(r.get("question_numbers"))
        return (row_part(r) or 99, to_int(r.get("segment_index"), nums[0] if nums else 9999), nums[0] if nums else 9999)
    return sorted(rows, key=key)


def row_question_texts(row: dict) -> str:
    texts = [row.get(f"question_{k}", "") or "" for k in (1, 2, 3)]
    if row.get("questions"):
        texts.append(str(row["questions"]))
    return "\n".join(texts)


def needs_graphic(row: dict) -> bool:
    return (row_part(row) in (3, 4)) and bool(GRAPHIC_PATTERN.search(row_question_texts(row)))


def load_env(paths: list[Path]) -> dict:
    """Đọc file .env đơn giản (KEY=VALUE). Biến môi trường thật được ưu tiên."""
    values: dict[str, str] = {}
    for p in paths:
        if p and p.is_file():
            for line in p.read_text(encoding="utf-8-sig").splitlines():
                line = line.strip()
                if not line or line.startswith("#") or "=" not in line:
                    continue
                k, v = line.split("=", 1)
                v = v.strip()
                if len(v) >= 2 and v[0] == v[-1] and v[0] in "\"'":
                    v = v[1:-1]
                values.setdefault(k.strip(), v)
            break
    for k in list(values):
        if os.environ.get(k):
            values[k] = os.environ[k]
    for k, v in os.environ.items():
        if k.startswith(("R2_", "SUPABASE_")):
            values[k] = v
    return values


def parse_json_maybe(text):
    if not isinstance(text, str):
        return text
    t = text.strip()
    if not t or t[0] not in "[{":
        return None
    try:
        return json.loads(t)
    except json.JSONDecodeError:
        return None
