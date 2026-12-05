#!/usr/bin/env python3
"""Câu hỏi + lựa chọn Part 3–4 sạch cho đề đã có data.csv (ETS 2023/2024): lấy chữ IN trên đề,
căn số câu bằng câu hỏi ĐỌC trong audio, ghi vào questions_fix.json (publish_listening_set.py gộp lúc upsert).

Vì sao: câu hỏi trong data.csv do Whisper nghe từng clip nên hay cụt ("is the speaker calling?"), dính số
("93 what is…"), lệch sang câu khác; còn OCR đề in thì chữ sạch nhưng có khi đọc lệch số (mất "44." hoặc
lẫn lời hướng dẫn) nên không tin số in tuyệt đối.

Nguồn (đều có sẵn trên máy, không chạy lại Whisper/OCR):
  - <Test>/ocr_print.json        do ocr_part34_options.py ghi: mọi khối câu hỏi + (A)–(D) theo thứ tự in
  - _cache/whisper_full/<Test>.json  bản Whisper cả đề (từng từ có mốc giờ): "Number 80. What type of …"
  - <Test>/data.csv              câu hỏi Whisper theo clip (nguồn so sánh thứ 2)
Căn bằng quy hoạch động (giữ thứ tự in, cho phép bỏ khối thừa/thiếu). Câu khớp audio >= 0.7 dùng chữ in;
không khớp thì dùng câu nghe nếu đủ câu, còn lại in "CẦN SỬA TAY".
Mục sửa tay trong questions_fix.json (không có khóa "src") luôn được giữ nguyên; mục script ghi có "src".

  py scripts/merge_print_questions.py "D:\\1. Toeic audio Split\\OUTPUT_SPLIT" --dry-run
  py scripts/merge_print_questions.py "D:\\1. Toeic audio Split\\OUTPUT_SPLIT"
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from difflib import SequenceMatcher
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from listening_common import configure_stdout, find_test_dirs, read_csv  # noqa: E402

QW = r"(?:What|Why|Who|Whom|Whose|Where|When|How|Which|In what|At what|For what|According to|Look at the graphic)"
TENS = {"thirty": 30, "forty": 40, "fifty": 50, "sixty": 60, "seventy": 70, "eighty": 80, "ninety": 90}
UNITS = {"one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "seven": 7, "eight": 8, "nine": 9}


def clean_print(p: str) -> str:
    """Bỏ chữ của bảng/biểu đồ dính phía trước, giữ đúng 1 câu hỏi kết thúc bằng '?'."""
    p = re.sub(r"\s+", " ", p or "").strip()
    p = re.sub(r"\?\s*(\d{2,3}\.?|[A-Za-z][\w ]{0,11}\.?)$", "?", p)  # rác sau dấu ? ("? 38.", "? TT.", "? Elm Lane")
    for m in re.finditer(QW + r"\b", p):
        rest = p[m.start():]
        if rest.endswith("?") and rest.count("?") == 1:
            p = rest
            break
    else:
        return ""
    p = re.sub(r'"\|\s', '"I ', p)
    p = re.sub(r"(?<=\s)\|(?=\s)", "I", p)
    if re.search(r'["“]', p):
        p = re.sub(r"[‘’']\?$", '"?', p)
    p = re.sub(r"\s+([?,.])", r"\1", p)
    p = re.sub(r"\s+\d{2,3}\.\s+", " ", p)  # số câu khác lọt vào giữa ("last 79. week?")
    return p


def fix_opt(o: str) -> str:
    o = re.sub(r"\s*(of )?the Listening test\.?$", "", o or "").strip()
    o = re.sub(r"\s+\d{2,3}\.$", "", o)  # số câu cột bên lọt vào ("Post a sign 43.")
    o = re.sub(r"\bItis\b", "It is", o)
    o = re.sub(r"^(In|On|At|By|For|To)(an?|the)\b", r"\1 \2", o)  # "Ina hotel" -> "In a hotel"
    o = re.sub(r"^Apart (?=(was|is|has|will|of)\b)", "A part ", o)
    o = re.sub(r"^A(new|few|lot|bus|car|map|fee|tour|staff|chess|swimmer|book)\b", r"A \1", o)
    return re.sub(r"\s+([?,.])", r"\1", o)


def norm(s: str) -> str:
    return re.sub(r"[^a-z ]", "", re.sub(r"^\W*\d+\W*", "", (s or "").lower())).strip()


def sim(a: str, b: str) -> float:
    a, b = norm(a), norm(b)
    if not a or not b:
        return 0.0
    if len(b) >= 15 and a.startswith(b):  # câu nghe bị cụt đuôi nhưng khớp phần đầu câu in
        return 0.9
    return SequenceMatcher(None, a, b).ratio()


def good(s: str) -> bool:
    return bool(re.match(QW + r"\b[^?]{6,}\?$", s or "")) and not re.search(r"\bsays\? ", s)


def tidy_spoken(s: str) -> str:
    s = re.sub(r"\s+(Number|Questions?)\W*$", "", (s or "").strip())
    s = re.sub(r"^\W*\d+\W*", "", s)
    if s and s[0].islower():
        s = s[0].upper() + s[1:]
    if s and not s.endswith("?") and re.match(QW, s):
        s = s.rstrip(".") + "?"
    return s


def spoken_questions(path: Path) -> dict[int, str]:
    """Câu hỏi đọc sau "Number N" trong bản Whisper cả đề ([[start, end, word], ...])."""
    if not path.exists():
        return {}
    w = json.loads(path.read_text(encoding="utf-8"))
    n, out, i = len(w), {}, 0

    def tok(k):
        return re.sub(r"[^\w#-]", "", str(w[k][2])).lower()

    def num_at(k):
        t, j = tok(k), k
        if t in ("number", "#"):
            j = k + 1
            if j >= n:
                return None, k
            t = tok(j)
        t = t.lstrip("#")
        if t.isdigit():
            return int(t), j
        if t == "one" and j + 1 < n and tok(j + 1) == "hundred":
            return 100, j + 1
        if "-" in t:
            a, _, b = t.partition("-")
            if a in TENS and b in UNITS:
                return TENS[a] + UNITS[b], j
        if t in TENS:
            if j + 1 < n and tok(j + 1) in UNITS:
                return TENS[t] + UNITS[tok(j + 1)], j + 1
            return TENS[t], j
        return None, k

    while i < n:
        t = tok(i)
        if t in ("number", "#") or t.startswith("#") or (
                re.fullmatch(r"\d{2,3}\W*", str(w[i][2]).strip()) and i > 0 and w[i][0] - w[i - 1][1] > 1.5):
            q, j = num_at(i)
            if q and 32 <= q <= 100 and q not in out:
                k, words = j + 1, []
                while k < n and (not words or w[k][0] - w[k - 1][1] < 1.6):
                    words.append(str(w[k][2]).strip())
                    k += 1
                txt = " ".join(words).strip()
                if txt and not re.match(r"(?i)questions?\b", txt):
                    out[q] = tidy_spoken(txt)
                i = k
                continue
        i += 1
    return out


def csv_questions(test_dir: Path) -> dict[int, str]:
    out = {}
    if not (test_dir / "data.csv").exists():
        return out
    _, rows, _ = read_csv(test_dir / "data.csv")
    for r in rows:
        m = re.search(r"P[34]_(\d+)_", r.get("audio_filename") or r.get("id") or "")
        if m:
            for k in range(3):
                out[int(m.group(1)) + k] = tidy_spoken((r.get(f"question_{k + 1}") or "").split("\n")[0])
    return out


def align(groups: list[dict], refs: dict[int, list[str]]) -> dict[int, tuple[int, float]]:
    """Quy hoạch động: gán khối in (theo thứ tự) cho câu 32..100, tối đa tổng độ khớp."""
    nums = list(range(32, 101))
    G, N = len(groups), len(nums)

    def score(g, n):
        r = max((sim(groups[g]["q"], x) for x in refs.get(n, []) if x), default=0.0)
        if not any(good(x) for x in refs.get(n, [])):
            r = max(r, 0.75 if groups[g]["num"] == n else 0.0)  # audio không có câu: tin số in
        return r

    S = [[score(g, n) for n in nums] for g in range(G)]
    NEG = -1e9
    dp = [[0.0] * (N + 1) for _ in range(G + 1)]
    bk = [[0] * (N + 1) for _ in range(G + 1)]
    for g in range(G + 1):
        for j in range(N + 1):
            if g == 0 or j == 0:
                continue
            best, how = dp[g - 1][j], 1  # bỏ khối in
            if dp[g][j - 1] > best:
                best, how = dp[g][j - 1], 2  # câu không có khối
            v = dp[g - 1][j - 1] + (S[g - 1][j - 1] - 0.5)
            if v > best:
                best, how = v, 3
            dp[g][j], bk[g][j] = best, how
    out, g, j = {}, G, N
    while g > 0 and j > 0:
        how = bk[g][j]
        if how == 3:
            out[nums[j - 1]] = (g - 1, S[g - 1][j - 1])
            g, j = g - 1, j - 1
        elif how == 1:
            g -= 1
        else:
            j -= 1
    return out


def merge_test(test_dir: Path, whisper_dir: Path) -> tuple[dict, list[str], dict]:
    name = test_dir.name
    raw = json.loads((test_dir / "ocr_print.json").read_text(encoding="utf-8"))
    groups = [{"num": g["num"], "q": clean_print(g["question"]), "opts": g["options"]} for g in raw]
    groups = [g for g in groups if g["q"] or sorted(g["opts"]) == ["A", "B", "C", "D"]]
    S = spoken_questions(whisper_dir / f"{name}.json")
    C = csv_questions(test_dir)
    fx_path = test_dir / "questions_fix.json"
    fx = json.loads(fx_path.read_text(encoding="utf-8")) if fx_path.exists() else {}
    refs = {n: [S.get(n, ""), C.get(n, "")] for n in range(32, 101)}
    match = align(groups, refs)
    out, notes, stats = {}, [], {"print": 0, "audio": 0, "manual": 0, "missing": 0}
    for n in range(32, 101):
        old = fx.get(str(n))
        if isinstance(old, dict) and old.get("question") and not old.get("src"):  # mục sửa tay (không có "src")
            out[str(n)] = old
            if not old.get("options") and n in match and match[n][1] >= 0.7:
                out[str(n)] = {**old, "options": groups[match[n][0]]["opts"]}
            stats["manual"] += 1
            continue
        g, sc = match.get(n, (None, 0.0))
        if g is not None and sc >= 0.7 and groups[g]["q"]:
            ent = {"question": groups[g]["q"], "src": "print"}
            if groups[g]["num"] != n:
                notes.append(f"{name} {n}: dùng câu in (OCR ghi số {groups[g]['num']})")
            stats["print"] += 1
        else:
            alt = next((x for x in (S.get(n), C.get(n)) if good(x)), "")
            if not alt:
                notes.append(f"{name} {n}: CẦN SỬA TAY | in: {groups[g]['q'] if g is not None else ''}"
                             f" | nghe: {S.get(n, '')} | csv: {C.get(n, '')}")
                stats["missing"] += 1
                continue
            ent = {"question": alt, "src": "audio"}
            notes.append(f"{name} {n}: không đọc được câu in, dùng câu nghe: {alt}")
            stats["audio"] += 1
            if g is None or sc < 0.5:
                g = None
        if g is not None and sorted(groups[g]["opts"]) == ["A", "B", "C", "D"] and all(groups[g]["opts"].values()):
            ent["options"] = {k: fix_opt(v) for k, v in sorted(groups[g]["opts"].items())}
        else:
            notes.append(f"{name} {n}: chưa có lựa chọn (A)–(D) từ đề in, giữ options.json cũ")
        out[str(n)] = ent
    return out, notes, stats


def main() -> int:
    configure_stdout()
    ap = argparse.ArgumentParser(description="Câu hỏi + lựa chọn Part 3–4 từ đề in, căn số câu bằng audio")
    ap.add_argument("root", help="Thư mục Test hoặc OUTPUT_SPLIT")
    ap.add_argument("--whisper-dir", help="Mặc định <OUTPUT_SPLIT>/_cache/whisper_full")
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()
    root = Path(args.root)
    tests = [d for d in find_test_dirs(root) if (d / "ocr_print.json").exists()]
    if not tests:
        print("Không thấy thư mục Test nào có ocr_print.json (chạy ocr_part34_options.py trước).")
        return 1
    missing = 0
    for d in tests:
        wdir = Path(args.whisper_dir) if args.whisper_dir else d.parent / "_cache" / "whisper_full"
        out, notes, st = merge_test(d, wdir)
        for line in notes:
            print("  " + line)
        print(f"== {d.name}: {st['print']} câu chữ in, {st['audio']} câu nghe, {st['manual']} sửa tay, "
              f"{st['missing']} cần sửa tay")
        missing += st["missing"]
        if not args.dry_run:
            (d / "questions_fix.json").write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
    return 0 if missing == 0 else 3


if __name__ == "__main__":
    sys.exit(main())
