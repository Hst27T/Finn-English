#!/usr/bin/env python3
"""Đọc NỘI DUNG 4 LỰA CHỌN (A)–(D) của Part 3–4 từ đề PDF bản scan -> <thư mục Test>/options.json.

data.csv không có nội dung lựa chọn Part 3–4 (đề in trên giấy, audio không đọc), nên học viên cần phần này để
chọn đáp án. Script CHỈ lấy các dòng "(A) …" đến "(D) …" của câu 32–100; không đụng tới transcript, câu hỏi
hay đáp án trong data.csv. publish_listening_set.py tự gộp options.json (nếu có) vào cột questions.

  python scripts/ocr_part34_options.py --pdf "2024 ETS Lis full.pdf" --tests "OUTPUT_SPLIT/ETS_2024_Test_{n:02d}" --count 10

Ghi thêm questions_print.json (câu hỏi in trên đề) để build_split_test.py bù câu hỏi sách đọc thiếu.
Cần tesseract trong PATH + PyMuPDF, opencv-python-headless, numpy. Câu thiếu lựa chọn được liệt kê để soát tay.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path

import cv2
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from crop_scanned_test_images import OCR_DPI, fitz, ocr_words, page_text, render  # noqa: E402
from listening_common import configure_stdout  # noqa: E402

Q_RE = re.compile(r"^(\d{2,3})\s*[.,:]\s*(.*)$")
OPT_RE = re.compile(r"^[\(\[{]?\s*([A-D])\s*[\)\]}]\s*(.*)$")
STOP_RE = re.compile(r"GO ON TO THE NEXT PAGE|^TEST\s*\d|^PART\s*\d|This is the end|Directions|two or more people|"
                     r"answer sheet|You will be asked|Select the best|not be printed|spoken only|only one time", re.I)


def ocr_text(img: np.ndarray) -> str:
    with tempfile.TemporaryDirectory() as td:
        p = Path(td) / "c.png"
        cv2.imwrite(str(p), img)
        res = subprocess.run(["tesseract", str(p), "stdout", "--psm", "4", "-l", "eng"],
                             capture_output=True, text=True, encoding="utf-8", errors="replace", env={**os.environ, "OMP_THREAD_LIMIT": "1"})
    return res.stdout


def split_columns(img: np.ndarray) -> list[np.ndarray]:
    """Tách 2 cột tại khe trắng rộng nhất ở giữa trang."""
    H, W = img.shape
    ink = (img[int(H * 0.05):int(H * 0.95)] < 160).sum(axis=0).astype(float)
    ink = np.convolve(ink, np.ones(15) / 15, mode="same")
    a, b = int(W * 0.38), int(W * 0.62)
    cut = a + int(np.argmin(ink[a:b]))
    return [img[:, :cut], img[:, cut:]]


def word_set(test_dirs: list[Path]) -> set[str]:
    words: set[str] = set()
    seed = Path(__file__).resolve().parent.parent / "data" / "seed-bundle.js"
    if seed.exists():
        words |= set(re.findall(r"[a-z]+", seed.read_text(encoding="utf-8", errors="ignore").lower()))
    for d in {p.parent for p in test_dirs}:
        for f in d.glob("*/data.csv"):
            words |= set(re.findall(r"[a-z]+", f.read_text(encoding="utf-8-sig", errors="ignore").lower()))
    return words


def fix_text(s: str, words: set[str]) -> str:
    s = re.sub(r"\s+", " ", s).strip().strip("|").strip()
    s = s.replace("’", "'").replace("‘", "'").replace("“", '"').replace("”", '"')

    def glue(m):  # "Ameal" -> "A meal", "Ata" -> "At a", "Anew" -> "A new"
        w = m.group(0)
        if w.lower() in words:
            return w
        for pre in ("An", "At", "A"):
            rest = w[len(pre):]
            if w.startswith(pre) and rest and rest.lower() in words | {"a"}:
                return pre + " " + rest
        return w
    s = re.sub(r"\b(\d{1,2}(?::\d{2})?) ?([ap])\.? ?m\b\.?", r"\1 \2.m.", s)  # "11 am." -> "11 a.m."
    return re.sub(r"\bA[a-z]+\b", glue, s)


def csv_questions(test_dir: Path) -> dict[int, str]:
    """Câu hỏi Part 3–4 trong data.csv (chỉ dùng để căn khối lựa chọn đúng số câu, không sửa CSV)."""
    import csv
    out: dict[int, str] = {}
    f = test_dir / "data.csv"
    if not f.exists():
        return out
    for r in csv.DictReader(f.open(encoding="utf-8-sig")):
        m = re.search(r"P[34]_(\d+)_(\d+)", r.get("audio_filename") or r.get("id") or "")
        if not m:
            continue
        for k in range(3):
            out[int(m.group(1)) + k] = (r.get(f"question_{k + 1}") or "").strip()
    return out


def _norm(s: str) -> str:
    return re.sub(r"[^a-z ]", "", s.lower()).strip()


def parse(lines: list[str], words: set[str], csv_q: dict[int, str] | None = None,
          questions: dict[int, str] | None = None, seq: list | None = None) -> dict[int, dict[str, str]]:
    """Gom các khối (A)–(D) theo thứ tự xuất hiện, rồi căn số câu theo câu hỏi đứng trước khối
    (so với câu hỏi trong data.csv, hoặc số câu in đầu dòng); không khớp thì đánh số nối tiếp."""
    from difflib import SequenceMatcher
    groups: list[list] = []  # [số câu đọc được | None, câu hỏi đứng trước, {chữ: nội dung}]
    pending_num, opt, qbuf, num_queue, used_nums = None, None, [], [], set()
    for raw in lines:
        line = raw.strip()
        if not line:
            continue
        if STOP_RE.search(line):
            opt = None
            continue
        m = Q_RE.match(line)
        if m and 32 <= int(m.group(1)) <= 100:
            if len(m.group(2)) > 8:
                pending_num = int(m.group(1))
                used_nums.add(pending_num)
                num_queue = [k for k in num_queue if k != pending_num]
                opt, qbuf = None, [m.group(2)]
            else:
                # số câu đứng riêng ("92." "93." "94." xếp dọc, hoặc "44. 45. 46." gom 1 dòng):
                # xếp hàng để gán lần lượt cho các khối câu hỏi tiếp theo
                # mỗi cụm là 3 câu liền (32-34, 35-37…): OCR hay mất số đầu ("44." thành "."), nên điền đủ cả cụm
                for x in (int(v) for v in re.findall(r"\d{2,3}", line)):
                    if 32 <= x <= 100:
                        s0 = 32 + 3 * ((x - 32) // 3)
                        num_queue += [k for k in range(s0, min(s0 + 3, 101)) if k not in num_queue and k not in used_nums]
                opt = None
            continue
        m = OPT_RE.match(line)
        if m:
            letter = m.group(1)
            cur = groups[-1][2] if groups else None
            if cur is None or letter == "A" or letter in cur or letter < max(cur or "A"):
                if pending_num is None and num_queue:
                    pending_num = num_queue.pop(0)
                    used_nums.add(pending_num)
                groups.append([pending_num, " ".join(qbuf), {}])
                pending_num, qbuf = None, []
            opt = letter
            groups[-1][2][letter] = m.group(2)
            continue
        if opt is not None and groups and line[:1].islower() and not line.endswith("?") and len(groups[-1][2][opt]) < 120:
            groups[-1][2][opt] += " " + line  # dòng lựa chọn bị xuống dòng
            continue
        opt = None
        qbuf.append(line)
    csv_q = {k: _norm(v) for k, v in (csv_q or {}).items() if _norm(v)}
    out: dict[int, dict[str, str]] = {}
    q = 32
    for num, qtext, g in groups:
        t = _norm(qtext)
        best, score = None, 0.0
        if t and csv_q:
            for k in range(max(32, q - 2), min(101, q + 6)):
                if k in csv_q:
                    r = SequenceMatcher(None, t[-120:], csv_q[k][-120:]).ratio()
                    if r > score:
                        best, score = k, r
        if num is not None and q - 1 <= num <= q + 6:
            q = num  # số câu in cùng dòng với câu hỏi: tin nhất
        elif best is not None and score >= 0.8:
            q = best
        if seq is not None:  # mọi khối theo thứ tự in (kể cả số đọc lệch), để so chéo với audio
            seq.append({"num": q, "question": fix_text(re.sub(r"\s+", " ", qtext).strip()[-300:], words),
                        "options": {o: fix_text(v, words) for o, v in g.items()}})
        if q > 100:
            q += 1
            continue
        if q not in out:
            out[q] = {o: fix_text(v, words) for o, v in g.items()}
            qt = re.sub(r"\s+", " ", qtext).strip()
            if questions is not None and qt.endswith("?") and len(qt) > 10:
                questions[q] = fix_text(qt[-200:], words)
        q += 1
    return out


def main() -> int:
    configure_stdout()
    ap = argparse.ArgumentParser(description="Đọc nội dung lựa chọn (A)–(D) Part 3–4 từ đề PDF bản scan")
    ap.add_argument("--pdf", required=True)
    ap.add_argument("--tests", required=True, help="Thư mục Test; PDF gộp dùng mẫu có {n}")
    ap.add_argument("--count", type=int, default=1)
    ap.add_argument("--first", type=int, default=1)
    ap.add_argument("--dry-run", action="store_true", help="Chỉ in kết quả, không ghi options.json")
    args = ap.parse_args()

    doc = fitz.open(args.pdf)
    directions = []
    for i in range(doc.page_count):
        t = page_text(ocr_words(render(doc[i], OCR_DPI), "3"))
        if re.search(r"LISTENING TEST", t) and re.search(r"PART\s*1", t):
            directions.append(i)
    print(f"{Path(args.pdf).name}: trang hướng dẫn {[d + 1 for d in directions]}")
    test_dirs = [Path(args.tests.format(n=args.first + k)) for k in range(args.count)]
    words = word_set(test_dirs)
    bad_total = 0
    for k, d in enumerate(directions[:args.count]):
        test_dir = test_dirs[k]
        end = directions[k + 1] if k + 1 < len(directions) else doc.page_count
        lines: list[str] = []
        for pg in range(d + 4, end):
            for col in split_columns(render(doc[pg], OCR_DPI)):
                lines += ocr_text(col).splitlines()
        qtexts: dict[int, str] = {}
        seq: list = []
        opts = parse(lines, words, csv_questions(test_dir), qtexts, seq)
        bad = [q for q in range(32, 101) if sorted(opts.get(q, {})) != ["A", "B", "C", "D"]
               or any(not v for v in opts[q].values())]
        bad_total += len(bad)
        print(f"== {test_dir.name}: {69 - len(bad)}/69 câu đủ 4 lựa chọn" + (f"; cần soát: {bad}" if bad else ""))
        if not args.dry_run:
            test_dir.mkdir(parents=True, exist_ok=True)
            data = {str(q): opts[q] for q in sorted(opts) if q not in bad}
            (test_dir / "options.json").write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")
            # câu hỏi in trên đề (nguồn bù khi sách đáp án đọc thiếu; build_split_test.py dùng)
            (test_dir / "questions_print.json").write_text(
                json.dumps({str(k): v for k, v in sorted(qtexts.items())}, ensure_ascii=False, indent=1), encoding="utf-8")
            # toàn bộ khối câu hỏi + lựa chọn theo thứ tự in: merge_print_questions.py căn lại số câu bằng audio
            (test_dir / "ocr_print.json").write_text(json.dumps(seq, ensure_ascii=False, indent=1), encoding="utf-8")
    return 0 if bad_total == 0 else 3


if __name__ == "__main__":
    sys.exit(main())
