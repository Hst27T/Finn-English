#!/usr/bin/env python3
"""Đọc SÁCH ĐÁP ÁN/TRANSCRIPT ETS bản scan (kiểu "기출/실전 TEST N": bảng đáp án + transcript Anh–Hàn) ra JSON.

Dùng cho bộ đề có transcript gốc dạng PDF scan (ETS 2026 TRANSCRIPT.pdf, ETS 2023 Transcript LC.pdf, …):
  1. Render từng trang (200 dpi, xám) + OCR tesseract theo 2 cột -> <out>/ocr/pNNN.txt (có cache, chạy lại không OCR lại).
  2. Bảng đáp án: tìm khung "TEST N" (5 cột x 20 dòng), OCR từng cột. Trang có 1 khung = trang mở đầu mỗi Test;
     trang có nhiều khung = bảng tổng hợp. Hai nguồn được so chéo, lệch nhau thì ghi vào review.
  3. Transcript tiếng Anh (bỏ dòng tiếng Hàn theo tần suất từ tiếng Anh, cần wordfreq):
     Part 1: 4 câu (A)–(D); Part 2: câu hỏi + (A)–(C); Part 3–4: lượt lời Woman/Man (W-Am, M-Cn… -> Woman/Man),
     câu hỏi + 4 lựa chọn in trong sách. Dọn số câu in nhỏ dính vào chữ (³²So -> So, ³⁴I'll -> I'll).
Kết quả: <out>/book.json  {"answers": {"1": {"1": "B", …}}, "tests": {"1": {"p1": [...], "p2": [...], "p34": {...}}}, "review": [...]}

  py scripts/import_answer_book.py --pdf "D:\\1. Toeic audio Split\\ETS 2026\\TRANSCRIPT.pdf" --out "D:\\1. Toeic audio Split\\ETS 2026\\_book"
Cần: PyMuPDF, opencv-python-headless, numpy, wordfreq; tesseract-ocr trong PATH.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import subprocess
import sys
import tempfile
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import cv2
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from listening_common import configure_stdout  # noqa: E402

try:
    from wordfreq import zipf_frequency
except ImportError:  # pragma: no cover
    sys.exit("Thiếu wordfreq: py -m pip install wordfreq")

DPI = 200

# ------------------------------------------------------------------ render + OCR
def render_pages(pdf: Path, img_dir: Path) -> int:
    try:
        import pymupdf as fitz
    except ImportError:
        import fitz
    img_dir.mkdir(parents=True, exist_ok=True)
    have = sorted(img_dir.glob("p*.jpg"))
    if have and not pdf.is_file():
        return len(have)  # đã render từ trước
    doc = fitz.open(str(pdf))
    for i, page in enumerate(doc, 1):
        out = img_dir / f"p{i:03d}.jpg"
        if not out.exists():
            page.get_pixmap(dpi=DPI, colorspace=fitz.csGRAY).save(str(out))
    return len(doc)


def split_columns(img):
    H, W = img.shape
    ink = (img[int(H * 0.05):int(H * 0.95)] < 160).sum(axis=0).astype(float)
    ink = np.convolve(ink, np.ones(15) / 15, mode="same")
    a, b = int(W * 0.38), int(W * 0.62)
    cut = a + int(np.argmin(ink[a:b]))
    return [img[:, :cut], img[:, cut:]]


def tesseract(img, psm: str = "4", extra: list[str] | None = None) -> str:
    fd, fn = tempfile.mkstemp(suffix=".png")
    os.close(fd)
    try:
        cv2.imwrite(fn, img)
        return subprocess.run(["tesseract", fn, "stdout", "--psm", psm, "-l", "eng"] + (extra or []),
                              capture_output=True, text=True, encoding="utf-8", errors="replace", env={**os.environ, "OMP_THREAD_LIMIT": "1"}).stdout
    finally:
        os.remove(fn)


def ocr_page(args) -> None:
    img_path, out_path = args
    if Path(out_path).exists():
        return
    img = cv2.imread(str(img_path), 0)
    texts = [tesseract(c) for c in split_columns(img)]
    Path(out_path).write_text("\n=====COL=====\n".join(texts), encoding="utf-8")


# ------------------------------------------------------------------ bảng đáp án
def grid_boxes(img):
    H, W = img.shape
    dark = (img < 150).astype(np.uint8)
    n, _, st, _ = cv2.connectedComponentsWithStats(dark)
    return [tuple(int(v) for v in st[i][:4]) for i in range(1, n)
            if 0.28 * W < st[i][2] < 0.46 * W and 0.32 * H < st[i][3] < 0.46 * H]


def read_grid(img, box) -> tuple[int | None, dict]:
    x, y, w, h = box
    head = img[y + 4:y + int(h * 0.11), x + 4:x + w // 2]
    m = re.search(r"TEST\s*(\d{1,2})", tesseract(255 - head if head.mean() < 128 else head, "7"))
    body = img[y + int(h * 0.115):y + h - 8, x + 8:x + w - 8]
    bw = body.shape[1]
    ans = {}
    for c in range(5):
        col = cv2.resize(body[:, int(c * bw / 5):int((c + 1) * bw / 5)], None, fx=2, fy=2, interpolation=cv2.INTER_CUBIC)
        txt = tesseract(col, "6", ["-c", "tessedit_char_whitelist=0123456789()ABCD "])
        for mm in re.finditer(r"(\d{1,3})\s*\(?\s*([ABCD])\s*\)?", txt):
            q = int(mm.group(1))
            if 1 <= q <= 100:
                ans[q] = mm.group(2)
    return (int(m.group(1)) if m else None), ans


# ------------------------------------------------------------------ nhận dạng dòng tiếng Anh
_LABEL_TOKEN = re.compile(r"^\([A-D]\)$")


def _tok_ok(t: str):
    w = re.sub(r"^[\"“‘'(\[]+|[\"”’'),.?!:;\]]+$", "", t)
    if not w:
        return None
    if re.fullmatch(r"[\d.,:$%/–-]+(am|pm|a\.m\.|p\.m\.)?", w) or _LABEL_TOKEN.match(t.strip()):
        return True
    if re.search(r"[^A-Za-z'’\-—.]", w):
        return False
    for p in [p for p in re.split(r"[—\-]", w) if p]:
        core = p.replace("’", "'").strip(".")
        if not core:
            continue
        if not (core.islower() or (core[0].isupper() and core[1:].islower()) or
                core in ("I", "I'm", "I'll", "I've", "I'd", "A", "OK", "TV", "PM", "AM")):
            return False
        if zipf_frequency(core.lower(), "en") < 2.3 and not (core[0].isupper() and len(core) >= 3):
            return False
    return True


def eng_score(line: str) -> float:
    toks = line.split()
    r = [x for x in (_tok_ok(t) for t in toks) if x is not None]
    if not r:
        return 0.0
    common = any(zipf_frequency(re.sub(r"[^a-z']", "", t.lower()), "en") >= 3.5 for t in toks if not _LABEL_TOKEN.match(t))
    return sum(r) / len(r) if common else 0.0


def is_eng(line: str, thr: float = 0.75) -> bool:
    return eng_score(line) >= thr and len(re.findall(r"[A-Za-z]", line)) >= 2


# ------------------------------------------------------------------ dọn chữ OCR
_PREFIX_RE = re.compile(r"^([©®°&*’'\"“”?|$%#@\d]+)(.*)$")
_SUFFIX_UNITS = {"th", "st", "nd", "rd", "am", "pm", "s", "k", "m", "km", "kg", "a.m.", "p.m."}


def clean_token(tok: str, known: set[str] | None = None) -> str:
    if tok == "|":
        return "I"
    m = _PREFIX_RE.match(tok)
    if not m:
        return tok
    pre, rest = m.groups()
    core = re.sub(r"[^A-Za-z'’]", "", rest)
    if re.fullmatch(r"[\d$%.,:/]+", tok) or (re.fullmatch(r"\$?\d[\d,.:]*", pre) and rest.lower() in _SUFFIX_UNITS):
        return tok  # số thật: 3:30, $25, 10th, 5pm
    if pre.startswith("$") and re.match(r"\d", rest):
        return tok
    if pre[-1:] in "’'" and re.fullmatch(r"(m|ll|ve|d)\b.*", rest):  # ³⁴I'll -> *41’ll
        return "I’" + rest
    if not rest:
        return "I" if pre[-1:] in "1|l" and len(pre) > 1 else ""
    if rest[0] in "’'":
        return "I" + rest
    cands = [rest]
    last = pre[-1]
    mapped = {"1": "I", "|": "I", "$": "S", "5": "S", "0": "O", "8": "B"}.get(last)
    if mapped:
        cands.insert(0, mapped + rest)
    for c in cands:
        if known and re.sub(r"[^a-z']", "", c.lower().replace("’", "'")) in known:
            return c
    for c in cands:
        base = re.sub(r"[^A-Za-z']", "", c)
        if base and zipf_frequency(base.lower(), "en") >= 3.0 and (len(base) > 1 or base in ("A", "I")):
            return c
    return rest if core else tok


def clean_text(text: str, known: set[str] | None = None) -> str:
    toks = [clean_token(t, known) for t in text.split()]
    out = " ".join(t for t in toks if t)
    out = re.sub(r"\s+([,.?!;:])", r"\1", out)
    out = out.replace("‘", "'").replace("’", "'").replace("“", '"').replace("”", '"')
    out = re.sub(r"^[\s.,;:|]+", "", out)
    return re.sub(r"\s{2,}", " ", out).strip()


# ------------------------------------------------------------------ phân tích transcript
LAB = re.compile(r"^\s*[\(\{\[]?\s*([ABCD4])\s*[\)\}\]]\s*(.*)$")
TAG = r"[MWmw][-—~]?\s?(?:Am|Br|Au|Cn|am|br|au|cn)"
P34 = re.compile(r"^\s*(\d{2,3})\s*[-~–—]\s*(\d{2,3})\b")
P2 = re.compile(r"^\s*(\d{1,2})[.,]?\s+[=|~—-]*\s*[MWmw]{1,2}[-—~]?\s?[A-Za-z]{2}\s*[/|l1]\s*[MWmw]{1,2}")
SPK = re.compile(r"^(Ww|W_|W-\w{2}|W1|Wi|Wl|W2|W|w|M_|M-\w{2}|M1|Mi|Ml|M2|M|m)\s+(?=\S)")
SPK_NAME = {"1": " 1", "i": " 1", "l": " 1", "2": " 2"}


def stream(pages: list[int], ocr_dir: Path) -> list[str]:
    lines = []
    for p in pages:
        f = ocr_dir / f"p{p:03d}.txt"
        if not f.exists():
            continue
        for col in f.read_text(encoding="utf-8").split("=====COL====="):
            for ln in col.splitlines():
                ln = ln.strip()
                if ln and not re.fullmatch(r"(TEST\s*\d+\s*\d*|\d+\s*TEST\s*\d+)", ln):
                    lines.append(ln)
    return lines


def label_blocks(lines: list[str], nlab: int) -> dict:
    out, cur = {}, None
    for ln in lines:
        m = LAB.match(ln)
        if m:
            lab = m.group(1).replace("4", "A")
            if lab in out or (cur is None and lab != "A"):
                break
            cl = clean_text(ln)  # "| haven't" -> "I haven't" trước khi chấm điểm tiếng Anh
            if is_eng(cl) or (len(out) < nlab and eng_score(cl) >= 0.6):
                out[lab] = m.group(2).strip()
                cur = lab
                continue
            if len(out) >= nlab:
                break
            cur = None
            continue
        short_ok = len(ln.split()) <= 3 and all(_tok_ok(t) for t in ln.split()) and re.search(r"[a-z]", ln)
        if cur and (is_eng(ln) or short_ok) and not ln.startswith("("):
            out[cur] += " " + ln
            continue
        if len(out) >= nlab:
            break
    return {k: clean_text(v) for k, v in out.items() if k in "ABCD"[:nlab]}


def anchors(lines):
    res = []
    for i, ln in enumerate(lines):
        m = P34.match(ln)
        if m and int(m.group(2)) - int(m.group(1)) == 2 and 32 <= int(m.group(1)) <= 98:
            res.append((i, "r", (int(m.group(1)), int(m.group(2)))))
            continue
        m = P2.match(ln)
        if m and 7 <= int(m.group(1)) <= 31:
            res.append((i, "q", int(m.group(1))))
    return res


def p1_blocks(lines, end):
    out, i = [], 0
    while i < end and len(out) < 6:
        m = LAB.match(lines[i])
        if m and m.group(1) in "A4" and is_eng(clean_text(lines[i])):
            b = label_blocks(lines[i:i + 16], 4)
            if len(b) == 4:
                out.append(b)
                i += 4
                continue
        i += 1
    return out


def p2_blocks(lines, s, e):
    out, i = [], s
    while i < e:
        m = LAB.match(lines[i])
        if m and m.group(1) in "A4" and is_eng(clean_text(lines[i])):
            b = label_blocks(lines[i:i + 12], 3)
            if len(b) >= 3:
                j, qt = i - 1, []
                while j >= s and not LAB.match(lines[j]) and not P2.match(lines[j]) and len(qt) < 4 and (
                        is_eng(clean_text(lines[j]), 0.6)
                        or (not qt and re.fullmatch(r"[A-Za-z’'\-]{3,}[?.]", lines[j].strip()))):  # "Steakhouse?" dòng 2
                    qt.insert(0, lines[j])
                    j -= 1
                num = None
                for k in range(j, max(s - 1, j - 3), -1):
                    mm = P2.match(lines[k]) or re.match(r"^\s*(\d{1,2})[.,]?\s*$", lines[k]) or \
                        re.match(r"^\s*(\d{1,2})[.,]?\s+[=|~—-]*\s*[MWmw]", lines[k])
                    if mm and 7 <= int(mm.group(1)) <= 31:
                        num = int(mm.group(1))
                        break
                if qt:
                    out.append({"num": num, "q": clean_text(" ".join(qt)), "opts": b})
                    i += 3
                    continue
        i += 1
    return out


def conv_turns(body: list[str]) -> list[list[str]]:
    """Các lượt lời tiếng Anh đầu khối (trước bản dịch tiếng Hàn): [[speaker, text], ...]."""
    lines, started = [], False
    for ln in body:
        cl = clean_text(ln)
        if is_eng(cl, 0.6) or (started and eng_score(cl) >= 0.5 and len(ln) < 25):
            lines.append(ln)
            started = True
        elif started and len(ln) > 12:
            break
    turns: list[list[str]] = []
    for ln in lines:
        m = SPK.match(ln)
        if m:
            tag = m.group(1)
            who = "Woman" if tag[0] in "Ww" else "Man"
            if re.search(r"-\w{2}$", tag) and not turns:
                who = ""  # Part 4: 1 người đọc (W-Br ...), không ghi nhãn
            elif tag[-1] in SPK_NAME and len(tag) == 2 and tag[1] in SPK_NAME:
                who += SPK_NAME[tag[1]]
            turns.append([who, ln[m.end():]])
        elif turns:
            prev = turns[-1][1]
            turns[-1][1] = (prev[:-1] + ln) if prev.endswith("-") and ln[:1].islower() else f"{prev} {ln}"
        else:
            turns.append(["", ln])
    if len({t[0] for t in turns if t[0]}) <= 1 and all(not t[0] for t in turns[1:]):
        turns = [["", " ".join(t[1] for t in turns)]]
    return [[w, clean_text(t)] for w, t in turns if t.strip()]


def p34_questions(body, nums):
    res = {}
    for q in nums:
        for i, ln in enumerate(body):
            m = re.match(rf"^\s*{q}[.,]?\s+(.*)$", ln)
            if m and is_eng(m.group(1), 0.6):
                qt, j = [m.group(1)], i + 1
                while j < len(body) and not LAB.match(body[j]) and is_eng(body[j], 0.6):
                    qt.append(body[j])
                    j += 1
                res[str(q)] = {"q": clean_text(" ".join(qt)), "opts": label_blocks(body[j:j + 12], 4)}
                break
    return res


def parse_test(lines: list[str]) -> dict:
    A = anchors(lines)
    first = A[0][0] if A else len(lines)
    out = {"p1": p1_blocks(lines, first), "p2": [], "p34": {}}
    p2s = [a[0] for a in A if a[1] == "q"]
    p3s = [a[0] for a in A if a[1] == "r"]
    if p2s:
        # bắt đầu Part 2 từ tiêu đề "PART 2" nếu có (số câu đầu trang hay bị OCR đọc sai: "O18]" thay cho "7")
        hdr = [i for i, ln in enumerate(lines) if re.match(r"^\s*PART\s*2\b", ln, re.I) and i < p2s[0]]
        out["p2"] = p2_blocks(lines, hdr[-1] if hdr else p2s[0], p3s[0] if p3s else len(lines))
    for k, (i, kind, val) in enumerate(A):
        if kind != "r":
            continue
        end = A[k + 1][0] if k + 1 < len(A) else len(lines)
        a, b = val
        body = lines[i + 1:end]
        out["p34"][f"{a}-{b}"] = {"turns": conv_turns(body), "qs": p34_questions(body, [a, a + 1, a + 2])}
    return out


# ------------------------------------------------------------------ main
def main() -> int:
    configure_stdout()
    ap = argparse.ArgumentParser(description="Đọc sách đáp án/transcript ETS scan ra book.json")
    ap.add_argument("--pdf", required=True)
    ap.add_argument("--out", required=True, help="Thư mục làm việc (ảnh trang, OCR, book.json)")
    ap.add_argument("--workers", type=int, default=max(1, (os.cpu_count() or 2) - 1))
    ap.add_argument("--pages", help="Chỉ xử lý dải trang, vd 1-60 (mặc định: tất cả)")
    args = ap.parse_args()
    out = Path(args.out)
    img_dir, ocr_dir = out / "pages", out / "ocr"
    ocr_dir.mkdir(parents=True, exist_ok=True)
    print("1) Render trang ...")
    n = render_pages(Path(args.pdf), img_dir)
    lo, hi = (1, n)
    if args.pages:
        lo, hi = (int(x) for x in args.pages.split("-"))
    pages = list(range(lo, hi + 1))
    print(f"   {n} trang. 2) OCR {len(pages)} trang (cache ở {ocr_dir}) ...")
    with ProcessPoolExecutor(args.workers) as ex:
        list(ex.map(ocr_page, [(img_dir / f"p{p:03d}.jpg", ocr_dir / f"p{p:03d}.txt") for p in pages]))
    print("3) Bảng đáp án ...")
    starts, summary, review = {}, {}, []
    for p in pages:
        img = cv2.imread(str(img_dir / f"p{p:03d}.jpg"), 0)
        boxes = [b for b in grid_boxes(img) if b[1] < img.shape[0] * 0.55]
        if not boxes:
            continue
        top = [b for b in boxes if b[1] < img.shape[0] * 0.2]
        for b in boxes:
            t, ans = read_grid(img, b)
            if len(ans) < 60:
                continue
            if len(top) == 1 and len(boxes) == 1:
                t = t or len(starts) + 1
                starts[t] = (p, ans)
            elif t:
                summary[t] = ans
    answers = {}
    for t in sorted(set(starts) | set(summary)):
        a = starts.get(t, (None, {}))[1]
        b = summary.get(t, {})
        merged = {}
        for q in range(1, 101):
            x, y = a.get(q), b.get(q)
            if x and y and x != y:
                review.append(f"Test {t} câu {q}: bảng đầu Test ghi ({x}), bảng tổng hợp ghi ({y})")
            if x or y:
                merged[str(q)] = x or y
        miss = [q for q in range(1, 101) if str(q) not in merged]
        if miss:
            review.append(f"Test {t}: chưa đọc được đáp án câu {', '.join(map(str, miss))}")
        answers[str(t)] = merged
        src = ("2 bảng" if t in starts and t in summary else "1 bảng")
        print(f"   Test {t}: {len(merged)}/100 đáp án ({src})")
    print("4) Transcript ...")
    order = sorted(starts.items(), key=lambda kv: kv[1][0])
    tests = {}
    for k, (t, (p, _)) in enumerate(order):
        end = order[k + 1][1][0] - 1 if k + 1 < len(order) else hi
        r = parse_test(stream(list(range(p, end + 1)), ocr_dir))
        tests[str(t)] = r
        nums = sorted({b["num"] for b in r["p2"] if b["num"]})
        print(f"   Test {t} (trang {p}–{end}): Part 1 {len(r['p1'])}/6, Part 2 {len(r['p2'])}/25, Part 3–4 {len(r['p34'])}/23")
        if len(r["p1"]) < 6 or len(r["p2"]) < 25 or len(r["p34"]) < 23:
            review.append(f"Test {t}: transcript thiếu (P1 {len(r['p1'])}, P2 {len(r['p2'])}, P3–4 {len(r['p34'])}) -> bước dựng đề dùng nhận giọng bù")
    (out / "book.json").write_text(json.dumps({"answers": answers, "tests": tests, "review": review,
                                               "start_pages": {str(t): v[0] for t, v in starts.items()}},
                                              ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"Xong -> {out / 'book.json'} ({len(review)} mục cần soát)")
    for r in review[:30]:
        print("  ! " + r)
    return 0


if __name__ == "__main__":
    sys.exit(main())
