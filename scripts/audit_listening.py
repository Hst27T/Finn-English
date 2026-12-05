#!/usr/bin/env python3
"""Kiểm tra chéo toàn bộ đề Nghe trước/sau khi nạp. Chỉ ĐỌC, không sửa gì.

Hai chế độ (dùng được cả hai cùng lúc):
  - Thư mục cục bộ:  py scripts/audit_listening.py "D:\\1. Toeic audio Split\\OUTPUT_SPLIT" "D:\\1. Toeic audio Split\\ETS 2026"
  - Dữ liệu trên web (Supabase, đọc bằng khóa trong .env):  py scripts/audit_listening.py --db

Mỗi Test (trừ bộ "Luyện tập theo Part") phải có đúng 54 segment: Part 1 = 6, Part 2 = 25, Part 3 = 13, Part 4 = 10.
Mỗi segment: có audio (file tồn tại / link http), thời lượng hợp lý, transcript không rỗng, không còn lời dẫn của câu
KẾ TIẾP ở đuôi ("Number 8" trong câu 7), Part 1 đủ 4 dòng A–D, Part 2 đủ 3 dòng A–C, đủ đáp án A–D, Part 3–4 đủ câu hỏi
+ 4 lựa chọn, ảnh đúng câu (Part 1 câu 1–6; câu "Look at the graphic" có ảnh graphic_qA-B).
Ghi báo cáo ra audit_report.txt (thư mục hiện tại). Mã thoát 0 = sạch, 1 = còn lỗi.
"""
from __future__ import annotations

import argparse
import json
import re
import subprocess
import sys
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from dictation_holes import format_lines, strip_holes  # noqa: E402
from listening_common import CSV_NAME, configure_stdout, find_test_dirs, load_env, natural_key, question_numbers_list, read_csv, row_part  # noqa: E402
from publish_listening_set import (  # noqa: E402
    AUDIO_COLS, REPO_ROOT, FileIndex, apply_question_fix, build_questions, fill_question_numbers, guess_audio_by_number, guess_image,
    load_json_file, media_files, names_from_folder, first_value, strip_next_lead,
)

EXPECT = {1: 6, 2: 25, 3: 13, 4: 10}
PRACTICE_SET = "Luyện tập theo Part"
GRAPHIC_SETS = {"62-64", "65-67", "68-70", "95-97", "98-100"}
DUR = {1: (8, 40), 2: (6, 35), 3: (25, 150), 4: (25, 150)}
LEAD_RE = re.compile(r"\b(?:number|#)\s*(\d{1,3})\b|\bquestions?\s+(\d{1,3})\s+(?:through|to)\s+\d{1,3}", re.I)


def duration(path: Path) -> float | None:
    try:
        out = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(path)],
                             capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=30).stdout.strip()
        return float(out)
    except (ValueError, OSError, subprocess.SubprocessError):
        return None


def check_segment(seg: dict, nxt_first: int | None, issues: list[str]) -> None:
    part, qn = seg["part"], seg["qn"] or f"#{seg['idx']}"
    nums = question_numbers_list(seg["qn"])
    tag = f"P{part} câu {qn}"
    if not seg["audio"]:
        issues.append(f"{tag}: thiếu audio")
    d = seg.get("dur")
    if d is not None and not (DUR[part][0] <= d <= DUR[part][1]):
        issues.append(f"{tag}: thời lượng bất thường {d:.1f}s (chuẩn {DUR[part][0]}–{DUR[part][1]}s)")
    text = strip_holes(seg["text"] or "").strip()
    if not text:
        issues.append(f"{tag}: transcript rỗng")
    else:
        lines = [ln for ln in text.split("\n") if ln.strip()]
        last = lines[-1]
        for m in LEAD_RE.finditer(" ".join(lines[-2:])):
            n = int(m.group(1) or m.group(2))
            if nxt_first and n == nxt_first and n not in nums:
                issues.append(f"{tag}: đuôi transcript dính lời dẫn câu {n}: \"{last[-60:]}\"")
        mt = re.search(r"\b(?:number|#)\s*(\d+)\s*[.!?]?$", last, re.I)
        if mt and part <= 2 and int(mt.group(1)) <= 100 and abs(int(mt.group(1)) - (nums[0] if nums else 0)) <= 2:
            issues.append(f"{tag}: đuôi transcript còn số câu: \"{last[-50:]}\"")
        opts = sum(1 for ln in lines if re.match(r"^\s*(?:\([A-D]\)|[A-D]\.)\s", ln))
        if part == 1 and opts != 4:
            issues.append(f"⚠ {tag}: transcript Part 1 có {opts}/4 dòng A–D (Whisper nghe sót nhãn)")
        if part == 2 and opts != 3:
            issues.append(f"⚠ {tag}: transcript Part 2 có {opts}/3 dòng A–C (Whisper nghe sót nhãn)")
        if part >= 3 and len(lines) < 2:
            issues.append(f"⚠ {tag}: transcript Part {part} chưa ngắt dòng")
    qs = seg["questions"] or []
    want = 1 if part <= 2 else 3
    good = [q for q in qs if str(q.get("answer", "")).upper() in ("A", "B", "C", "D")]
    if len(good) < want:
        issues.append(f"{tag}: thiếu đáp án ({len(good)}/{want})")
    if part >= 3:
        for q in qs:
            o = q.get("options") or {}
            if sorted(k for k in o if str(o[k]).strip()) != ["A", "B", "C", "D"]:
                issues.append(f"{tag}: câu {q.get('number')} thiếu lựa chọn ({len(o)}/4)")
            if not str(q.get("question") or "").strip():
                issues.append(f"{tag}: câu {q.get('number')} chưa có nội dung câu hỏi")
    need_img = part == 1 or (part >= 3 and (seg["qn"] in GRAPHIC_SETS or any(
        re.search(r"look at the (graphic|chart|table|map|schedule|list)", str(q.get("question") or ""), re.I) for q in qs)))
    if need_img and not seg["image"]:
        issues.append(f"{tag}: thiếu ảnh")
    if seg["image"] and part >= 3 and seg["qn"] not in GRAPHIC_SETS and not any(
            "look at the" in str(q.get("question") or "").lower() for q in qs):
        issues.append(f"{tag}: có ảnh nhưng không phải câu graphic (kiểm tra ảnh gắn nhầm)")


def audit_test(name: str, segs: list[dict], issues_out: list[str]) -> bool:
    counts = {p: sum(1 for s in segs if s["part"] == p) for p in (1, 2, 3, 4)}
    issues: list[str] = []
    practice = name.startswith(PRACTICE_SET)
    if not practice and counts != EXPECT:
        issues.append(f"số segment theo Part {counts[1]}/{counts[2]}/{counts[3]}/{counts[4]} (cần 6/25/13/10)")
    segs = sorted(segs, key=lambda s: (s["part"], s["idx"]))
    for i, s in enumerate(segs):
        nxt = question_numbers_list(segs[i + 1]["qn"])[0] if i + 1 < len(segs) and segs[i + 1]["qn"] and not practice else None
        check_segment(s, nxt, issues)
    total = sum(counts.values())
    errs = [x for x in issues if not x.startswith("⚠")]
    warns = len(issues) - len(errs)
    print(f"  {'✓' if not errs else '✗'} {name}: {total} segment ({counts[1]}/{counts[2]}/{counts[3]}/{counts[4]})"
          + (f", {len(errs)} lỗi" if errs else "") + (f", {warns} cảnh báo" if warns else ""))
    issues_out += [f"{name}: {x}" for x in errs] + [f"{name}: {x}" for x in issues if x.startswith("⚠")]
    return not errs


def local_tests(root: Path, with_dur: bool):
    for test_dir in find_test_dirs(root):
        if "_backup" in test_dir.as_posix():
            continue
        _, rows, _ = read_csv(test_dir / CSV_NAME)
        for r in rows:
            fill_question_numbers(r)
        ff = names_from_folder(test_dir.name)
        test_set = first_value(rows, "test_set") or (ff[0] if ff else test_dir.parent.name)
        test_id = first_value(rows, "test_id") or (ff[1] if ff else test_dir.name)
        files = media_files(test_dir)
        index = FileIndex(test_dir, files)
        audio_keys = [k for k in index.rel if k.lower().endswith(".mp3")]
        opts = load_json_file(test_dir / "options.json")
        trans = load_json_file(test_dir / "transcript.json")
        answers = {str(k): str(v).upper()[:1] for k, v in load_json_file(test_dir / "answers.json").items()}
        qfix = load_json_file(test_dir / "questions_fix.json")
        segs, seen = [], {}
        for r in rows:
            part = row_part(r)
            if part not in (1, 2, 3, 4):
                continue
            seen[part] = seen.get(part, 0) + 1
            qn = (r.get("question_numbers") or "").strip()
            for k, num in enumerate(question_numbers_list(qn)[:3], 1):
                if not (r.get(f"answer_{k}") or "").strip() and answers.get(str(num)):
                    r[f"answer_{k}"] = answers[str(num)]
            qs = build_questions(r)
            for q in qs:
                o = opts.get(str(q.get("number")))
                if not q.get("options") and isinstance(o, dict):
                    q["options"] = o
                apply_question_fix(q, qfix)
            rel = next((index.resolve(r.get(c, ""), "") for c in AUDIO_COLS if index.resolve(r.get(c, ""), "")), None)
            rel = rel or guess_audio_by_number(r, audio_keys)
            img = (index.resolve(r.get("image_url", ""), "") if (r.get("image_url") or "").strip() else None) or guess_image(r, index)
            raw = trans.get(qn) if isinstance(trans.get(qn), str) else (r.get("dictation_text") or "")
            segs.append({"part": part, "idx": int(r.get("segment_index") or seen[part]), "qn": qn,
                         "audio": rel or ((r.get("audio_url") or "").startswith("http") and r["audio_url"]),
                         "dur": duration(test_dir / rel) if (with_dur and rel) else None,
                         "image": img or ((r.get("image_url") or "").startswith("http") and r["image_url"]),
                         "text": format_lines(strip_next_lead(raw, qn), part), "questions": qs})
        yield f"{test_set} / {test_id}", segs


def db_tests(env: dict):
    url = env["SUPABASE_URL"].rstrip("/") + "/rest/v1/listening_segments?select=test_set,test_id,part,segment_index," \
        "question_numbers,audio_url,image_url,questions,dictation_text,is_published&order=test_set,test_id,part,segment_index"
    key = env["SUPABASE_SERVICE_ROLE_KEY"]
    rows, start = [], 0
    while True:
        req = urllib.request.Request(url, headers={"apikey": key, "Authorization": f"Bearer {key}",
                                                   "Range": f"{start}-{start + 999}", "Range-Unit": "items"})
        with urllib.request.urlopen(req, timeout=60) as res:
            batch = json.loads(res.read().decode("utf-8"))
        rows += batch
        if len(batch) < 1000:
            break
        start += 1000
    tests: dict[str, list] = {}
    pub: dict[str, set] = {}
    for r in rows:
        name = f"{r['test_set']} / {r['test_id']}"
        qs = r.get("questions")
        if isinstance(qs, str):
            qs = json.loads(qs or "[]")
        tests.setdefault(name, []).append({"part": int(r["part"]), "idx": r["segment_index"], "qn": r.get("question_numbers") or "",
                                           "audio": r.get("audio_url"), "image": r.get("image_url"), "dur": None,
                                           "text": r.get("dictation_text") or "", "questions": qs or []})
        pub.setdefault(name, set()).add(bool(r.get("is_published")))
    for name in sorted(tests, key=natural_key):
        state = pub[name]
        yield name + (" [đã công khai]" if state == {True} else " [ẩn]" if state == {False} else " [công khai 1 phần]"), tests[name]


def main() -> int:
    configure_stdout()
    ap = argparse.ArgumentParser(description="Kiểm tra chéo đề Nghe (chỉ đọc)")
    ap.add_argument("paths", nargs="*", help="Thư mục đề cục bộ (1 Test, 1 bộ đề, hoặc thư mục chứa nhiều bộ)")
    ap.add_argument("--db", action="store_true", help="Kiểm tra dữ liệu đang có trên Supabase")
    ap.add_argument("--no-duration", action="store_true", help="Bỏ đo thời lượng MP3 (nhanh hơn)")
    ap.add_argument("--env", help="Đường dẫn .env")
    args = ap.parse_args()
    if not args.paths and not args.db:
        ap.error("Cần đường dẫn thư mục hoặc --db")
    issues: list[str] = []
    ok = bad = 0
    for p in args.paths:
        print(f"\n== Thư mục: {p}")
        for name, segs in local_tests(Path(p), not args.no_duration):
            if audit_test(name, segs, issues):
                ok += 1
            else:
                bad += 1
    if args.db:
        env = load_env([Path(args.env)] if args.env else [Path.cwd() / ".env", REPO_ROOT / ".env"])
        if not env.get("SUPABASE_URL") or not env.get("SUPABASE_SERVICE_ROLE_KEY"):
            print("Thiếu SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY trong .env")
            return 1
        print("\n== Supabase (listening_segments)")
        for name, segs in db_tests(env):
            if audit_test(name, segs, issues):
                ok += 1
            else:
                bad += 1
    report = Path.cwd() / "audit_report.txt"
    report.write_text("\n".join(issues) + "\n", encoding="utf-8")
    errs = [x for x in issues if ": ⚠" not in x]
    print(f"\nTổng: {ok} Test sạch, {bad} Test còn lỗi; {len(errs)} lỗi, {len(issues) - len(errs)} cảnh báo. Chi tiết: {report}")
    for x in errs[:40]:
        print("  - " + x)
    if len(errs) > 40:
        print(f"  … và {len(errs) - 40} lỗi khác (xem file báo cáo)")
    return 0 if not errs else 1


if __name__ == "__main__":
    sys.exit(main())
