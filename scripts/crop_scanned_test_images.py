#!/usr/bin/env python3
"""Lấy ảnh Part 1 + graphic Part 3/4 từ đề PDF BẢN SCAN (mỗi trang là 1 ảnh chụp, không có object ảnh riêng).

Dùng khi extract_test_images.py báo "đề là bản scan". Bố cục ETS: mỗi Test có trang hướng dẫn
"LISTENING TEST / PART 1" (D); ảnh câu 1–6 nằm ở D+1..D+3 (2 ảnh/trang); graphic nằm ngay phía trên
câu 62, 65, 68 (Part 3) và 95, 98 (Part 4), cùng cột.

- Ảnh Part 1: nhận diện vùng ảnh chụp theo mật độ điểm ảnh, cắt theo khung ảnh + lề an toàn (không mất góc).
- Graphic: OCR (tesseract) CHỈ để định vị số câu và các dòng đáp án "(A)…(D)"; không đọc lại nội dung câu hỏi.
  Vùng graphic = từ dòng đáp án cuối của câu trước đến số câu, trong cùng cột, rồi thu gọn theo nét mực.
- 1 file PDF gộp nhiều Test: tự tách theo trang hướng dẫn. Số ảnh mỗi Test = 6 + 5 (62, 65, 68, 95, 98).

Cần: pip install PyMuPDF opencv-python-headless numpy; cài tesseract-ocr (có trong PATH).

  python scripts/crop_scanned_test_images.py --pdf "LC ETS summer 2021.pdf" --tests "OUTPUT_SPLIT/ETS_2021_Test_0{n}" --count 5
  python scripts/crop_scanned_test_images.py --pdf "ĐỀ ETS 2023 LC TEST 01.pdf" --tests "OUTPUT_SPLIT/ETS_2023_Test_01"
Ảnh ghi vào <thư mục Test>/images/part1_q01.jpg … graphic_q62-64.jpg (publish_listening_set.py tự gắn vào segment).
"""
from __future__ import annotations

import argparse
import csv
import io
import re
import subprocess
import sys
import tempfile
from pathlib import Path

import cv2
import numpy as np

try:
    import pymupdf as fitz
except ImportError:  # PyMuPDF bản cũ
    import fitz

OCR_DPI = 150
CROP_DPI = 220
GRAPHIC_SETS = [(62, 64), (65, 67), (68, 70), (95, 97), (98, 100)]


def render(page, dpi: int) -> np.ndarray:
    pix = page.get_pixmap(dpi=dpi, colorspace=fitz.csGRAY)
    return np.frombuffer(pix.samples, dtype=np.uint8).reshape(pix.height, pix.width).copy()


def ocr_words(img: np.ndarray, psm: str = "3") -> list[dict]:
    with tempfile.TemporaryDirectory() as td:
        p = Path(td) / "p.png"
        cv2.imwrite(str(p), img)
        res = subprocess.run(["tesseract", str(p), "stdout", "--psm", psm, "-l", "eng", "tsv"],
                             capture_output=True, text=True, encoding="utf-8", errors="replace", env={**__import__("os").environ, "OMP_THREAD_LIMIT": "1"})
    words = []
    rows = csv.reader(io.StringIO(res.stdout), delimiter="\t", quoting=csv.QUOTE_NONE)
    next(rows, None)
    for r in rows:
        if len(r) >= 12 and r[11].strip():
            x, y, w, h = map(int, r[6:10])
            words.append({"t": r[11].strip(), "x": x, "y": y, "w": w, "h": h})
    return words


def page_text(words) -> str:
    return " ".join(w["t"] for w in words)


def find_photos(img: np.ndarray, expect: int = 2) -> list[tuple[int, int, int, int]]:
    """Khung ảnh chụp trên trang: vùng tối/xám dày đặc, diện tích lớn."""
    H, W = img.shape
    mask = (img < 225).astype(np.uint8)
    k = max(3, W // 120)
    mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, np.ones((k, k), np.uint8))
    mask = cv2.morphologyEx(mask, cv2.MORPH_OPEN, np.ones((k, k), np.uint8))
    n, _, stats, _ = cv2.connectedComponentsWithStats(mask)
    boxes = []
    for i in range(1, n):
        x, y, w, h, area = stats[i]
        if w > W * 0.25 and h > H * 0.12 and area > 0.45 * w * h and w < W * 0.97 and h < H * 0.9:
            boxes.append((x, y, w, h))
    boxes.sort(key=lambda b: -b[2] * b[3])
    boxes = boxes[:expect]
    boxes.sort(key=lambda b: (round(b[1] / (H * 0.2)), b[0]))
    return boxes


def _has_follow(w, words, W):
    return any(o is not w and abs(o["y"] - w["y"]) < w["h"] and 0 < o["x"] - (w["x"] + w["w"]) < W * 0.06
               and re.search(r"[A-Za-z]", o["t"]) for o in words)


def column_starts(words, W) -> list[float]:
    """Vị trí lề trái của các cột, suy ra từ số câu đầu dòng (bản scan có thể lệch lề)."""
    xs = sorted(w["x"] for w in words if re.fullmatch(r"\d{1,3}\.", w["t"]) and _has_follow(w, words, W))
    if not xs:
        return [W * 0.06, W * 0.5]
    cols = [[xs[0]]]
    for x in xs[1:]:
        if x - cols[-1][-1] > W * 0.15:
            cols.append([x])
        else:
            cols[-1].append(x)
    starts = [float(np.median(c)) for c in cols if len(c) >= 1]
    if len(starts) == 1:  # chỉ thấy 1 cột: đoán cột còn lại
        starts = [starts[0], starts[0] + W * 0.44] if starts[0] < W * 0.4 else [W * 0.06, starts[0]]
    return starts[:2]


def find_token(words, number: int, W: int, starts: list[float]):
    """Số câu in đầu dòng, sát lề trái của cột (bỏ qua số nằm trong bảng/biểu đồ)."""
    cands = []
    for w in words:
        if not re.fullmatch(rf"{number}[.,:]?", w["t"]):
            continue
        near = min(abs(w["x"] - st) for st in starts)
        if near < W * 0.05 and _has_follow(w, words, W):
            cands.append(w)
    return min(cands, key=lambda w: w["y"]) if cands else None


def graphic_box(img: np.ndarray, words, q: int):
    H, W = img.shape
    starts = column_starts(words, W)
    tok = find_token(words, q, W, starts)
    if not tok:
        return None
    ci = min(range(len(starts)), key=lambda i: abs(tok["x"] - starts[i]))
    x0 = int(max(0, starts[ci] - W * 0.03))
    x1 = int(starts[ci + 1] - W * 0.02) if ci + 1 < len(starts) else int(W * 0.91)
    in_col = lambda w: x0 <= w["x"] < x1
    # đáy của câu hỏi phía trên (dòng đáp án "(A)…(D)" hoặc số câu sát lề cột)
    upper = int(H * 0.04)
    for w in words:
        if not in_col(w) or w["y"] + w["h"] >= tok["y"] - 4 or w["x"] - starts[ci] > W * 0.06:
            continue
        if re.fullmatch(r"\(?[A-D]\)", w["t"]) or (re.fullmatch(r"\d{1,3}\.", w["t"]) and _has_follow(w, words, W)):
            upper = max(upper, w["y"] + w["h"] + 6)
    if upper > int(H * 0.04):  # cả dòng chứa đáp án đó cũng nằm trên
        for w in words:
            if in_col(w) and abs(w["y"] + w["h"] + 6 - upper) < 14 and w["y"] + w["h"] < tok["y"]:
                upper = max(upper, w["y"] + w["h"] + 6)
    lower = tok["y"] - 6
    if lower - upper < H * 0.05:
        return None
    region = (img[upper:lower, x0:x1] < 200).astype(np.uint8)
    region = cv2.dilate(region, np.ones((5, 5), np.uint8))
    ys, xs = np.nonzero(region)
    if len(xs) == 0 or (ys.max() - ys.min()) < H * 0.04:
        return None
    return (x0 + xs.min(), upper + ys.min(), xs.max() - xs.min() + 1, ys.max() - ys.min() + 1)


def crop_save(page, box_ocr, out: Path, pad_ratio: float = 0.02):
    scale = CROP_DPI / OCR_DPI
    img = render(page, CROP_DPI)
    H, W = img.shape
    x, y, w, h = [int(v * scale) for v in box_ocr]
    pad = int(max(w, h) * pad_ratio) + 6
    x0, y0 = max(0, x - pad), max(0, y - pad)
    x1, y1 = min(W, x + w + pad), min(H, y + h + pad)
    out.parent.mkdir(parents=True, exist_ok=True)
    cv2.imwrite(str(out), img[y0:y1, x0:x1], [cv2.IMWRITE_JPEG_QUALITY, 88])
    return (x1 - x0, y1 - y0)


def main() -> int:
    ap = argparse.ArgumentParser(description="Cắt ảnh Part 1 + graphic từ đề PDF bản scan")
    ap.add_argument("--pdf", required=True)
    ap.add_argument("--tests", required=True, help="Thư mục Test; với PDF gộp dùng mẫu có {n}, vd OUTPUT_SPLIT/ETS_2024_Test_{n:02d}")
    ap.add_argument("--count", type=int, default=1, help="Số Test trong file PDF")
    ap.add_argument("--first", type=int, default=1, help="Số thứ tự Test đầu tiên trong PDF")
    args = ap.parse_args()

    doc = fitz.open(args.pdf)
    ocr_cache: dict[int, list] = {}

    def words_of(i):
        if i not in ocr_cache:
            img = render(doc[i], OCR_DPI)
            ocr_cache[i] = ocr_words(img, "3") + ocr_words(img, "11")
        return ocr_cache[i]

    directions = [i for i in range(doc.page_count)
                  if re.search(r"LISTENING TEST", page_text(words_of(i))) and re.search(r"PART\s*1", page_text(words_of(i)))]
    print(f"{Path(args.pdf).name}: {doc.page_count} trang, trang hướng dẫn: {[d + 1 for d in directions]}")
    if len(directions) < args.count:
        print(f"! Chỉ tìm thấy {len(directions)}/{args.count} Test.")
    problems = 0
    for k, d in enumerate(directions[:args.count]):
        n = args.first + k
        test_dir = Path(args.tests.format(n=n))
        out_dir = test_dir / "images"
        end = directions[k + 1] if k + 1 < len(directions) else doc.page_count
        print(f"\n== Test {n:02d}: trang {d + 1}–{end} -> {out_dir}")
        # Part 1
        photos = []
        for pg in range(d + 1, min(d + 4, end)):
            img = render(doc[pg], OCR_DPI)
            photos += [(pg, b) for b in find_photos(img)]
        if len(photos) != 6:
            print(f"  ! Part 1: tìm thấy {len(photos)}/6 ảnh")
            problems += 1
        for qi, (pg, box) in enumerate(photos[:6], start=1):
            size = crop_save(doc[pg], box, out_dir / f"part1_q{qi:02d}.jpg")
            print(f"  + part1_q{qi:02d}.jpg  trang {pg + 1}  {size[0]}x{size[1]}")
        # Graphic
        for a, b in GRAPHIC_SETS:
            found = False
            for pg in range(d + 4, end):
                ws = words_of(pg)
                box = graphic_box(render(doc[pg], OCR_DPI), ws, a)
                if box:
                    size = crop_save(doc[pg], box, out_dir / f"graphic_q{a}-{b}.jpg", pad_ratio=0.03)
                    print(f"  + graphic_q{a}-{b}.jpg  trang {pg + 1}  {size[0]}x{size[1]}")
                    found = True
                    break
            if not found:
                print(f"  ! Không tìm thấy graphic cho câu {a}-{b}")
                problems += 1
    print(f"\nXong. {problems} cảnh báo.")
    return 0 if problems == 0 else 3


if __name__ == "__main__":
    sys.exit(main())
