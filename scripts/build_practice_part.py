#!/usr/bin/env python3
"""Dựng bộ "Luyện tập theo Part" từ thư mục LUYEN_TAP_TUNG_PART\\Part 1 … Part 4.

Cách dùng hằng ngày: chép file MP3 của các câu/đoạn chọn lọc (lấy từ thư mục đề đã nạp: OUTPUT_SPLIT\\ETS_2024_Test_01,
ETS 2026\\Test 3, …) vào đúng "Part N", rồi chạy:

  py scripts/build_practice_part.py "D:\\1. Toeic audio Split\\LUYEN_TAP_TUNG_PART"
  py scripts/publish_listening_set.py "D:\\1. Toeic audio Split\\LUYEN_TAP_TUNG_PART"

Script nhận ra file MP3 lấy từ đề nào (so nội dung file, đổi tên cũng được) và chép sang data.csv của Part đó:
câu hỏi + 4 lựa chọn + đáp án (cột questions dạng JSON), transcript, ảnh (chép vào images/). File MP3 lạ (không thuộc
đề nào) vẫn được thêm 1 dòng với đáp án trống -> tự điền question_1..3 / answer_1..3 / dictation_text trong data.csv.

- Dòng đã có giữ nguyên (kể cả chỉnh tay) và giữ segment_index; file mới nối vào cuối.
- Dòng có MP3 đã bị xóa khỏi thư mục: bỏ khỏi data.csv. Trên web, ẩn câu đó trong Quản lý đề Nghe.
- test_set = "Luyện tập theo Part", test_id = "Part N" (trang Nghe hiện thành 4 thẻ Luyện Part 1–4).
- --sources: thư mục chứa các đề nguồn (mặc định: thư mục cha của LUYEN_TAP_TUNG_PART, quét mọi data.csv bên dưới).
"""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import shutil
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from listening_common import (  # noqa: E402
    CSV_NAME, configure_stdout, natural_key, question_numbers_list, read_csv, row_part, to_int, write_csv,
)
from publish_listening_set import (  # noqa: E402
    AUDIO_COLS, FileIndex, build_questions, fill_question_numbers, guess_audio_by_number, guess_image,
    load_json_file, media_files,
)

PRACTICE_SET = "Luyện tập theo Part"
FIELDS = ["test_set", "test_id", "part", "segment_index", "question_numbers", "audio_filename", "image_url",
          "dictation_text", "questions", "question_1", "answer_1", "question_2", "answer_2", "question_3", "answer_3",
          "source"]


def md5(path: Path) -> str:
    h = hashlib.md5()
    with open(path, "rb") as f:
        for block in iter(lambda: f.read(1 << 20), b""):
            h.update(block)
    return h.hexdigest()


def index_sources(roots: list[Path], skip: Path) -> dict[str, dict]:
    """md5 MP3 -> {row, test_dir, rel_audio, rel_image, questions, transcript} của mọi đề nguồn."""
    found: dict[str, dict] = {}
    for root in roots:
        for csv_path in sorted(root.rglob(CSV_NAME)):
            test_dir = csv_path.parent
            if skip in test_dir.parents or test_dir == skip or "_backup" in test_dir.as_posix():
                continue
            _, rows, _ = read_csv(csv_path)
            files = media_files(test_dir)
            index = FileIndex(test_dir, files)
            audio_keys = [k for k in index.rel if k.lower().endswith(".mp3")]
            opts = load_json_file(test_dir / "options.json")
            trans = load_json_file(test_dir / "transcript.json")
            for row in rows:
                fill_question_numbers(row)
                rel = next((index.resolve(row.get(c, ""), "") for c in AUDIO_COLS if index.resolve(row.get(c, ""), "")), None)
                rel = rel or guess_audio_by_number(row, audio_keys)
                if not rel:
                    continue
                qs = build_questions(row)
                for q in qs:
                    o = opts.get(str(q.get("number")))
                    if not q.get("options") and isinstance(o, dict) and sorted(o) == ["A", "B", "C", "D"]:
                        q["options"] = o
                img = None
                if (row.get("image_url") or "").strip():
                    img = index.resolve(row["image_url"], "")
                img = img or guess_image(row, index)
                qn = (row.get("question_numbers") or "").strip()
                found[md5(index.rel[rel])] = {
                    "row": row, "dir": test_dir, "audio": rel, "image": img, "questions": qs,
                    "transcript": trans.get(qn) if isinstance(trans.get(qn), str) else (row.get("dictation_text") or ""),
                    "label": f"{row.get('test_set') or test_dir.parent.name} / {row.get('test_id') or test_dir.name} / câu {qn}",
                }
    return found


def main() -> int:
    configure_stdout()
    ap = argparse.ArgumentParser(description="Dựng data.csv cho LUYEN_TAP_TUNG_PART\\Part 1..4")
    ap.add_argument("root", help="Thư mục LUYEN_TAP_TUNG_PART")
    ap.add_argument("--sources", nargs="*", help="Thư mục chứa đề nguồn (mặc định: thư mục cha của root)")
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()
    root = Path(args.root).resolve()
    for n in range(1, 5):
        (root / f"Part {n}").mkdir(parents=True, exist_ok=True)
    mp3_total = sum(len(list((root / f"Part {n}").glob("*.mp3"))) for n in range(1, 5))
    print(f"{root}: {mp3_total} file MP3 trong Part 1–4.")
    if not mp3_total:
        print("Chưa có file nào. Chép MP3 câu/đoạn chọn lọc vào Part 1..4 rồi chạy lại.")
        return 0
    sources = [Path(s).resolve() for s in (args.sources or [str(root.parent)])]
    print("Đang lập chỉ mục đề nguồn: " + ", ".join(str(s) for s in sources))
    src = index_sources(sources, root)
    print(f"  {len(src)} file MP3 nguồn.")
    for n in range(1, 5):
        pdir = root / f"Part {n}"
        mp3s = sorted(pdir.glob("*.mp3"), key=lambda p: natural_key(p.name))
        csv_path = pdir / CSV_NAME
        old = {}
        if csv_path.exists():
            _, rows, _ = read_csv(csv_path)
            old = {r.get("audio_filename", ""): r for r in rows if r.get("audio_filename")}
        next_idx = max([to_int(r.get("segment_index"), 0) or 0 for r in old.values()] + [0]) + 1
        out, added, unknown = [], 0, []
        for mp3 in mp3s:
            prev = old.get(mp3.name)
            if prev and (prev.get("source") or prev.get("questions") or prev.get("answer_1")):
                out.append(prev)  # đã có nội dung (tự động hoặc điền tay): giữ nguyên
                continue
            hit = src.get(md5(mp3))
            row = {k: "" for k in FIELDS}
            row.update({"test_set": PRACTICE_SET, "test_id": f"Part {n}", "part": str(n),
                        "segment_index": prev.get("segment_index") if prev else str(next_idx), "audio_filename": mp3.name})
            if not prev:
                next_idx += 1
            if hit:
                if row_part(hit["row"]) != n:
                    print(f"  ! {pdir.name}/{mp3.name}: là Part {row_part(hit['row'])} ({hit['label']}), đang để ở Part {n}.")
                row["question_numbers"] = (hit["row"].get("question_numbers") or "").strip()
                row["dictation_text"] = hit["transcript"]
                row["questions"] = json.dumps(hit["questions"], ensure_ascii=False) if hit["questions"] else ""
                row["source"] = hit["label"]
                if hit["image"]:
                    src_img = hit["dir"] / hit["image"]
                    dest = pdir / "images" / f"{mp3.stem}{src_img.suffix.lower()}"
                    if not args.dry_run:
                        dest.parent.mkdir(exist_ok=True)
                        shutil.copy2(src_img, dest)
                    row["image_url"] = dest.relative_to(pdir).as_posix()
            else:
                unknown.append(mp3.name)
            out.append(row)
            added += 0 if prev else 1
        dropped = [k for k in old if not (pdir / k).exists()]
        fields = list(dict.fromkeys(FIELDS + [k for r in out for k in r]))
        if out and not args.dry_run:
            if not csv_path.exists():
                csv_path.write_text(",".join(fields) + "\n", encoding="utf-8")
            write_csv(csv_path, fields, out, ",")
        no_ans = [r["audio_filename"] for r in out if not (r.get("questions") or r.get("answer_1"))]
        print(f"  Part {n}: {len(out)} câu/đoạn (thêm {added}, bỏ {len(dropped)} dòng mất file)."
              + (f" Chưa có đáp án: {', '.join(no_ans[:8])}" if no_ans else ""))
        for name in unknown:
            print(f"    ? {name}: không thuộc đề nào đã nạp -> điền question_/answer_/dictation_text trong data.csv")
    print("\nTiếp theo: py scripts/publish_listening_set.py \"" + str(root) + "\"")
    return 0


if __name__ == "__main__":
    sys.exit(main())
