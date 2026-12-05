#!/usr/bin/env python3
"""Cắt lại Part 1 (câu 1–6) từ file nghe NGUYÊN ĐỀ: GIỮ lời dẫn "Number X. Look at the picture marked number X…",
dừng dứt khoát ngay sau lựa chọn (D), không lấn sang tiếng đọc số câu kế tiếp.

Cách định vị (không chạy lại Whisper):
  1. Mốc Whisper có sẵn (cache [[start, end, word], …]) chỉ dùng để tìm vùng Part 1: sau "Part 1 will begin",
     trước "Part 2" (2 câu này Whisper luôn nghe đúng).
  2. Trong vùng đó, ffmpeg silencedetect tách các khúc tiếng nói. Giữa 2 câu luôn có khoảng lặng dài (~5 s) còn
     trong 1 câu chỉ ~0,7 s -> khoảng lặng ≥ --gap giây chia câu. Nhóm có < 6 khúc (vd "Go on to the next page")
     bị bỏ. Phải ra đúng 6 nhóm, nếu không script dừng và báo.
  3. Đầu clip = đầu khúc "Number X" − 0,25 s; cuối clip = cuối khúc (D) + 0,45 s (luôn trước khúc kế tiếp ≥ 0,6 s).

Transcript Part 1 (part1 trong transcript.json) lấy từ --transcript (JSON {"1": "A. …\\nB. …"} đọc từ sách đáp án) nếu có,
không thì ghép chữ Whisper trong khung thời gian của clip. Dòng đầu là lời dẫn, rồi A–D mỗi dòng.

  py scripts/recut_part1.py --audio "ETS 2023/Test 01.mp3" --words "OUTPUT_SPLIT/_cache/whisper_full/ETS_2023_Test_01.json" \\
      --out "OUTPUT_SPLIT/ETS_2023_Test_01" [--transcript p1_text.json] [--dry-run]

Ghi: P1_001.mp3 … P1_006.mp3 (bản cũ chép vào _backup_part1/ trước khi ghi đè, bản sao lưu không bao giờ bị ghi đè)
và gộp text vào transcript.json của thư mục Test (publish_listening_set.py dùng làm dictation_text). Cần ffmpeg.
"""
from __future__ import annotations

import argparse
import json
import re
import shutil
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from listening_common import configure_stdout  # noqa: E402


def norm(w: str) -> str:
    return re.sub(r"[^a-z0-9]", "", str(w).lower())


def speech_chunks(audio: Path, t0: float, t1: float, noise: str = "-35dB", dur: float = 0.25) -> list[list[float]]:
    log = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-ss", f"{t0:.3f}", "-t", f"{t1 - t0:.3f}", "-i", str(audio),
                          "-af", f"silencedetect=noise={noise}:d={dur}", "-f", "null", "-"], capture_output=True, text=True, encoding="utf-8", errors="replace").stderr
    st = [float(x) + t0 for x in re.findall(r"silence_start: (-?[\d.]+)", log)]
    en = [float(x) + t0 for x in re.findall(r"silence_end: ([\d.]+)", log)]
    if len(en) < len(st):
        en.append(t1)
    out, cur = [], t0
    for a, b in zip(st, en):
        if a - cur > 0.12:
            out.append([cur, a])
        cur = b
    if t1 - cur > 0.12:
        out.append([cur, t1])
    return out


def part1_region(words) -> tuple[float, float]:
    t0 = t1 = None
    for i, w in enumerate(words):
        n = norm(w[2])
        if t0 is None and n == "begin" and any(norm(x[2]) == "part" for x in words[max(0, i - 4):i]) and \
                any(norm(x[2]) in ("1", "one") for x in words[max(0, i - 4):i]):
            t0 = w[1]
        elif t0 is not None and n == "part" and i + 1 < len(words) and norm(words[i + 1][2]) in ("2", "two"):
            t1 = w[0]
            break
    if t0 is None or t1 is None:
        raise SystemExit("Không thấy 'Part 1 will begin' / 'Part 2' trong mốc Whisper.")
    return t0, t1


def group_questions(chunks, gap: float):
    groups, cur = [], [chunks[0]]
    for prev, c in zip(chunks, chunks[1:]):
        if c[0] - prev[1] >= gap:
            groups.append(cur)
            cur = []
        cur.append(c)
    groups.append(cur)
    groups = [g for g in groups if len(g) >= 6]
    for g in groups:  # bỏ khúc vụn đứng trước "Number X" (đuôi câu "Part 1 will begin", tiếng động)
        while len(g) > 9 and g[0][1] - g[0][0] < 0.5 and g[1][0] - g[0][1] > 1.0:
            g.pop(0)
    return groups


def lines_from_words(words, a: float, b: float) -> str:
    toks = [w[2].strip() for w in words if a - 0.05 <= (w[0] + w[1]) / 2 <= b + 0.05]
    text = re.sub(r"\s+", " ", " ".join(toks))
    text = re.sub(r"\s+(?=[A-D][.,]\s)", "\n", text)
    text = re.sub(r"(test\s?book\.)\s+", r"\1\n", text, flags=re.I)
    return re.sub(r"\b([A-D])[,]\s", r"\1. ", text).strip()


def main() -> int:
    configure_stdout()
    ap = argparse.ArgumentParser(description="Cắt lại Part 1: giữ lời dẫn, cắt chuẩn đuôi")
    ap.add_argument("--audio", required=True, help="File nghe nguyên đề (.mp3)")
    ap.add_argument("--words", required=True, help="JSON mốc từng chữ Whisper [[start,end,word],…]")
    ap.add_argument("--out", required=True, help="Thư mục Test (ghi P1_00N.mp3 + transcript.json)")
    ap.add_argument("--transcript", help='JSON {"1": "Number 1. …\\nA. …", …} đọc từ sách đáp án (ưu tiên hơn chữ Whisper)')
    ap.add_argument("--gap", type=float, default=2.5, help="Khoảng lặng tối thiểu giữa 2 câu (giây, mặc định 2.5)")
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()

    words = [w for w in json.load(open(args.words, encoding="utf-8")) if str(w[2]).strip()]
    t0, t1 = part1_region(words)
    chunks = speech_chunks(Path(args.audio), t0, t1)
    groups = group_questions(chunks, args.gap)
    if len(groups) != 6:
        print(f"  ! Tìm thấy {len(groups)} nhóm (cần 6) trong vùng {t0:.1f}–{t1:.1f}s. Thử --gap 2.0 hoặc 3.0.")
        for g in groups:
            print(f"    {g[0][0]:.2f}–{g[-1][1]:.2f}s ({len(g)} khúc)")
        return 3
    given = json.load(open(args.transcript, encoding="utf-8")) if args.transcript else {}
    out = Path(args.out)
    plan, texts, problems = [], {}, 0
    for q, g in enumerate(groups, 1):
        prev_end = chunks[chunks.index(g[0]) - 1][1] if chunks.index(g[0]) > 0 else t0
        nxt = chunks.index(g[-1]) + 1
        next_start = chunks[nxt][0] if nxt < len(chunks) else t1
        start = max(prev_end + 0.1, g[0][0] - 0.25)
        end = min(g[-1][1] + 0.45, next_start - 0.6)
        dur = end - start
        text = (given.get(str(q)) or "").strip() or lines_from_words(words, g[0][0], g[-1][1])
        n_opts = len(re.findall(r"^(?:\([A-D]\)|[A-D]\.)", text, flags=re.M))
        flag = ""
        if not (9 <= dur <= 30) or n_opts != 4 or len(g) < 8:
            flag = f"  ! KIỂM TRA ({len(g)} khúc, {n_opts} lựa chọn)"
            problems += 1
        print(f"  Câu {q}: {start:7.2f}s → {end:7.2f}s ({dur:4.1f}s, {len(g)} khúc){flag}")
        plan.append((q, start, end))
        texts[str(q)] = text
    if args.dry_run:
        for q, t in texts.items():
            print(f"--- {q}\n{t}")
        return 0 if problems == 0 else 3
    backup = out / "_backup_part1"
    backup.mkdir(parents=True, exist_ok=True)
    for q, start, end in plan:
        dest = out / f"P1_{q:03d}.mp3"
        if dest.exists() and not (backup / dest.name).exists():
            shutil.copy2(dest, backup / dest.name)
        subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-ss", f"{start:.3f}", "-i", args.audio,
                        "-t", f"{end - start:.3f}", "-af", "afade=t=in:d=0.02,areverse,afade=t=in:d=0.08,areverse",
                        "-c:a", "libmp3lame", "-b:a", "128k", str(dest)], check=True)
    tpath = out / "transcript.json"
    merged = json.loads(tpath.read_text(encoding="utf-8")) if tpath.exists() else {}
    merged.update(texts)
    tpath.write_text(json.dumps(merged, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"  Đã ghi {len(plan)} file P1 (bản cũ ở {backup.name}/) + transcript.json")
    return 0 if problems == 0 else 3


if __name__ == "__main__":
    sys.exit(main())
