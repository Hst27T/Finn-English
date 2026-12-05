#!/usr/bin/env python3
"""Rà ĐUÔI từng clip MP3: tìm clip bị lấn sang lời dẫn câu kế tiếp ("Number 4", "Questions 95 through 97…")
và cắt lại dứt khoát ngay sau câu/đoạn cuối. Mỗi clip được đo riêng (không dùng mốc cố định giữa các đề).

Cách nhận biết (ffmpeg silencedetect, không cần Whisper):
  - Tách khúc tiếng nói (ngưỡng -35 dB, lặng ≥ 0,25 s; gộp các khúc cách nhau < 0,8 s).
  - Lời dẫn câu sau = khúc CUỐI ngắn (≤ 2,2 s), đứng sau một khoảng lặng dài (≥ 2 s, giữa 2 câu trong đề luôn
    có khoảng lặng trả lời) và chạm sát đuôi file (≤ 1 s). Khi đó điểm cắt mới = cuối khúc trước + 0,45 s.
  - Ranh giới lệch giữa 2 clip liền nhau (clip trước bị cắt giữa câu, phần còn lại nằm ở ĐẦU clip sau, vd P2_012
    hết ở "12", P2_013 mở đầu bằng "euros"): ghép 2 clip, trả mẩu đầu về clip trước (+0,45 s) và cho clip sau
    bắt đầu lại từ lời dẫn của nó (−0,25 s).
  - Khúc cuối chạm đuôi mà không ghép được như trên -> chỉ báo, không sửa.
  - Đầu clip giữ nguyên (lời dẫn mở đầu được giữ theo quy ước).

  py scripts/fix_tail_bleed.py "..\\OUTPUT_SPLIT"            # chỉ xem trước, ghi tail_report.txt
  py scripts/fix_tail_bleed.py "..\\OUTPUT_SPLIT" --apply    # cắt thật (bản gốc chép vào <Test>/_backup_tail/)

Sau khi cắt, chạy lại nap_de.py / publish_listening_set.py: file đổi dung lượng sẽ được upload ghi đè trên R2.
Cần ffmpeg + ffprobe trong PATH.
"""
from __future__ import annotations

import argparse
import re
import shutil
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from listening_common import configure_stdout, natural_key  # noqa: E402

PAD = 0.45


def duration(p: Path) -> float:
    out = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(p)],
                         capture_output=True, text=True, encoding="utf-8", errors="replace").stdout.strip()
    return float(out or 0)


def chunks(p: Path, dur: float, noise: str = "-35dB", sil: float = 0.25, merge: float = 0.8) -> list[list[float]]:
    log = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", str(p), "-af", f"silencedetect=noise={noise}:d={sil}",
                          "-f", "null", "-"], capture_output=True, text=True, encoding="utf-8", errors="replace").stderr
    st = [float(x) for x in re.findall(r"silence_start: (-?[\d.]+)", log)]
    en = [float(x) for x in re.findall(r"silence_end: ([\d.]+)", log)]
    if len(en) < len(st):
        en.append(dur)
    out, cur = [], 0.0
    for a, b in zip(st, en):
        if a - cur > 0.12:
            out.append([max(cur, 0.0), a])
        cur = b
    if dur - cur > 0.12:
        out.append([cur, dur])
    merged: list[list[float]] = []
    for a, b in out:
        if merged and a - merged[-1][1] < merge:
            merged[-1][1] = b
        else:
            merged.append([a, b])
    return merged


def analyse(p: Path) -> tuple[str, float | None, str]:
    """-> (trạng thái 'ok'|'bleed'|'touch', điểm cắt mới, mô tả)."""
    dur = duration(p)
    cs = chunks(p, dur)
    if not cs:
        return "touch", None, f"không thấy tiếng nói ({dur:.1f}s)"
    last = cs[-1]
    if len(cs) >= 2:
        prev = cs[-2]
        gap = last[0] - prev[1]
        if last[1] - last[0] <= 2.2 and gap >= 2.0 and dur - last[1] <= 1.0:
            cut = min(prev[1] + PAD, last[0] - 0.3)
            return "bleed", cut, (f"đuôi dính lời dẫn câu sau: khúc {last[0]:.2f}–{last[1]:.2f}s sau {gap:.1f}s lặng; "
                                  f"cắt {dur:.2f}s -> {cut:.2f}s")
    if dur - last[1] < 0.05:
        return "touch", None, f"tiếng nói chạm đuôi file ({last[1]:.2f}/{dur:.2f}s) -> nghe lại"
    return "ok", None, ""


def cut_file(p: Path, end: float) -> None:
    bak = p.parent / "_backup_tail" / p.name
    bak.parent.mkdir(exist_ok=True)
    if not bak.exists():
        shutil.copy2(p, bak)
    tmp = p.with_suffix(".tmp.mp3")
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(bak), "-t", f"{end:.3f}", "-af",
                    f"afade=t=out:st={max(end - 0.08, 0):.3f}:d=0.08", "-codec:a", "libmp3lame", "-b:a", "128k",
                    str(tmp)], check=True)
    tmp.replace(p)


def head_tail_piece(p: Path) -> tuple[float, list[list[float]]] | None:
    """Clip mở đầu bằng mẩu ngắn của câu trước (≤ 2,5 s, ngay đầu file, sau đó lặng ≥ 1,5 s rồi mới tới lời dẫn)."""
    dur = duration(p)
    cs = chunks(p, dur)
    if len(cs) >= 2 and cs[0][0] < 0.3 and cs[0][1] - cs[0][0] <= 2.5 and cs[1][0] - cs[0][1] >= 1.5:
        return dur, cs
    return None


def fix_boundary(a: Path, b: Path, a_dur: float, b_cs: list[list[float]]) -> tuple[float, float]:
    """Ghép a+b rồi cắt lại: a kết thúc sau mẩu đầu của b, b bắt đầu từ lời dẫn của nó."""
    a_end = a_dur + b_cs[0][1] + PAD
    b_start = a_dur + b_cs[1][0] - 0.25
    srcs = []
    for p in (a, b):
        bak = p.parent / "_backup_tail" / p.name
        bak.parent.mkdir(exist_ok=True)
        if not bak.exists():
            shutil.copy2(p, bak)
        srcs.append(bak)
    for out, trim in ((a, f"atrim=0:{a_end:.3f}"), (b, f"atrim={b_start:.3f},asetpts=PTS-STARTPTS")):
        tmp = out.with_suffix(".tmp.mp3")
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(srcs[0]), "-i", str(srcs[1]), "-filter_complex",
                        f"[0:a][1:a]concat=n=2:v=0:a=1,{trim}[o]", "-map", "[o]", "-codec:a", "libmp3lame", "-b:a", "128k",
                        str(tmp)], check=True)
        tmp.replace(out)
    return a_end, b_start


def main() -> int:
    configure_stdout()
    ap = argparse.ArgumentParser(description="Rà và cắt đuôi clip lấn sang câu sau")
    ap.add_argument("paths", nargs="+", help="Thư mục Test hoặc thư mục chứa nhiều Test")
    ap.add_argument("--apply", action="store_true", help="Cắt thật (mặc định chỉ xem trước)")
    ap.add_argument("--report", default="tail_report.txt")
    args = ap.parse_args()
    files: list[Path] = []
    for root in map(Path, args.paths):
        files += [f for f in root.rglob("*.mp3") if not any(x.startswith("_") for x in f.relative_to(root).parts[:-1])]
    files.sort(key=lambda f: natural_key(str(f)))
    lines, n_bleed, n_touch = [], 0, 0
    for i, f in enumerate(files, 1):
        state, cut, msg = analyse(f)
        if state == "ok":
            continue
        tag = f"{f.parent.name}/{f.name}"
        nxt = files[i] if i < len(files) and files[i].parent == f.parent else None
        ht = head_tail_piece(nxt) if state == "touch" and nxt else None
        if ht:
            n_bleed += 1
            a_dur = duration(f)
            msg = (f"bị cắt giữa câu, phần cuối ({ht[1][0][1]:.2f}s) nằm ở đầu {nxt.name}: trả mẩu đó về {f.name}, "
                   f"{nxt.name} bắt đầu lại từ lời dẫn")
            if args.apply:
                fix_boundary(f, nxt, a_dur, ht[1])
                msg += " (đã sửa)"
            lines.append(f"SỬA  {tag} + {nxt.name}: {msg}")
            print(lines[-1])
            continue
        if state == "bleed":
            n_bleed += 1
            if args.apply:
                cut_file(f, cut)
                msg += " (đã cắt)"
        else:
            n_touch += 1
        lines.append(f"{'SỬA' if state == 'bleed' else 'SOÁT'}  {tag}: {msg}")
        print(lines[-1])
    summary = (f"Đã rà {len(files)} file: {n_bleed} file dính lời dẫn câu sau"
               f"{' (đã cắt, bản gốc trong _backup_tail)' if args.apply else ' (chưa cắt, thêm --apply để cắt)'}, "
               f"{n_touch} file cần nghe lại.")
    print(summary)
    Path(args.report).write_text("\n".join(lines + [summary]) + "\n", encoding="utf-8")
    return 0


if __name__ == "__main__":
    sys.exit(main())
