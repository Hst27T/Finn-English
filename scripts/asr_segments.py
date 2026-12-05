#!/usr/bin/env python3
"""Nhận giọng NHANH từng file MP3 đã tách để kiểm tra chéo (không dùng làm transcript chính).

Mỗi file được chia theo khoảng lặng; mỗi khúc nhận giọng riêng (faster-whisper, model base.en mặc định) ->
asr.json {"Test 1/E26-T01-07.mp3": {"dur": 19.1, "chunks": [[0.38, 1.24, "Number 7"], …]}, …}.
build_split_test.py dùng file này để: kiểm tra đuôi không dính lời dẫn câu sau, so transcript sách với audio,
lấy câu lời dẫn Part 3–4. File dài > 40 s chỉ nhận giọng 55 s đầu + 20 s cuối (đủ để soát, nhanh gấp đôi).
Có cache: chạy lại chỉ xử lý file mới.

  py scripts/asr_segments.py "D:\\1. Toeic audio Split\\ETS 2026" --out "D:\\1. Toeic audio Split\\ETS 2026\\_asr.json"
Cần: pip install faster-whisper numpy ; ffmpeg trong PATH.
"""
from __future__ import annotations

import argparse
import json
import subprocess
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from listening_common import configure_stdout, natural_key  # noqa: E402

SR = 16000


def load(path: Path) -> np.ndarray:
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(path), "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"],
                         capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype=np.float32)


def chunks_of(samples: np.ndarray, thr_db: float = -35, min_sil: float = 0.3) -> list[list[float]]:
    hop = int(SR * 0.02)
    n = len(samples) // hop
    if n == 0:
        return []
    fr = samples[:n * hop].reshape(n, hop)
    voiced = 20 * np.log10(np.sqrt((fr ** 2).mean(1)) + 1e-9) > thr_db
    out, i, ms = [], 0, int(min_sil / 0.02)
    while i < n:
        if not voiced[i]:
            i += 1
            continue
        j = k = i
        gap = 0
        while k < n:
            if voiced[k]:
                j, gap = k, 0
            else:
                gap += 1
                if gap >= ms:
                    break
            k += 1
        out.append([i * 0.02, (j + 1) * 0.02])
        i = k
    return [c for c in out if c[1] - c[0] >= 0.12]


def main() -> int:
    configure_stdout()
    ap = argparse.ArgumentParser(description="Nhận giọng từng khúc của các file MP3 (kiểm tra chéo)")
    ap.add_argument("root", help="Thư mục bộ đề (quét mọi .mp3 trong thư mục con)")
    ap.add_argument("--out", required=True)
    ap.add_argument("--model", default="base.en")
    args = ap.parse_args()
    try:
        from faster_whisper import WhisperModel
    except ImportError:
        sys.exit("Thiếu faster-whisper: py -m pip install faster-whisper")
    root, out = Path(args.root), Path(args.out)
    res = json.loads(out.read_text(encoding="utf-8")) if out.exists() else {}
    files = sorted((p for p in root.rglob("*.mp3") if "_backup" not in p.as_posix()),
                   key=lambda p: natural_key(p.relative_to(root).as_posix()))
    todo = [p for p in files if p.relative_to(root).as_posix() not in res]
    print(f"{len(files)} file, cần nhận giọng {len(todo)}.")
    model = WhisperModel(args.model, device="cpu", compute_type="int8")
    for n, p in enumerate(todo, 1):
        s = load(p)
        dur = len(s) / SR
        cs = []
        for a, b in chunks_of(s):
            if dur > 40 and a > 55 and b < dur - 20:
                cs.append([round(a, 2), round(b, 2), None])
                continue
            seg = s[int(max(0, a - 0.1) * SR):int((b + 0.1) * SR)]
            text = " ".join(x.text.strip() for x in model.transcribe(seg, language="en", beam_size=1,
                                                                        condition_on_previous_text=False)[0])
            cs.append([round(a, 2), round(b, 2), text.strip()])
        res[p.relative_to(root).as_posix()] = {"dur": round(dur, 2), "chunks": cs}
        if n % 10 == 0 or n == len(todo):
            out.write_text(json.dumps(res, ensure_ascii=False), encoding="utf-8")
            print(f"  {n}/{len(todo)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
