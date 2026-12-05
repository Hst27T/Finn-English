#!/usr/bin/env python3
"""Dựng data.csv cho 1 Test có SẴN MP3 TÁCH LẺ (kiểu "ETS 2026\\Test 1\\E26-T01-07.mp3", "E26-T01-32-34.mp3").

Không cắt lại audio (giữ nguyên lời dẫn "Number 7…", "Questions 32 through 34…"). Nội dung lấy từ sách:
  - book.json (import_answer_book.py): đáp án, transcript Part 1–4, câu hỏi + lựa chọn Part 3–4.
  - options.json (ocr_part34_options.py đọc từ đề LISTENING): nguồn thứ 2 cho câu hỏi/lựa chọn Part 3–4, so chéo.
  - asr.json (tùy chọn, asr_segments.py): nhận giọng từng file để (1) kiểm tra đuôi file không dính số câu sau,
    (2) so transcript sách với audio, (3) lấy câu lời dẫn Part 3–4 và bù chỗ sách đọc thiếu.
  - images/part1_qNN.jpg, images/graphic_qA-B.jpg (crop_scanned_test_images.py) -> image_url.
Ghi: <Test>/data.csv (+ review.txt liệt kê chỗ cần soát). Sau đó chạy publish_listening_set.py như mọi Test khác.

  py scripts/build_split_test.py --folder "D:\\...\\ETS 2026\\Test 1" --book "D:\\...\\ETS 2026\\_book\\book.json" \\
      --test 1 --test-set "ETS 2026" [--asr "...\\_asr.json"]
"""
from __future__ import annotations

import argparse
import csv
import difflib
import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from listening_common import configure_stdout, natural_key  # noqa: E402

def qnums_from_name(stem: str) -> tuple[int, int] | None:
    """'E26-T01-07' -> (7, 7); 'E26-T01-32-34' -> (32, 34); 'P3_032_034' -> (32, 34)."""
    m = re.search(r"T\d+[-_ ](.*)$", stem, re.I)
    nums = [int(x) for x in re.findall(r"\d+", m.group(1) if m else stem)]
    if not nums:
        return None
    if len(nums) >= 2 and nums[-1] - nums[-2] == 2:
        return nums[-2], nums[-1]
    return nums[-1], nums[-1]
LEAD34_RE = re.compile(r"^\s*questions?\s+\d+\s*(?:through|to|-|and)\s*\d+\s*(.*)$", re.I)
FIELDS = ["id", "test_set", "test_id", "part", "segment_index", "question_numbers", "audio_filename", "image_url",
          "dictation_text", "question_1", "answer_1", "options_1", "question_2", "answer_2", "options_2",
          "question_3", "answer_3", "options_3", "check_score"]


def words(s: str) -> list[str]:
    s = s.lower().replace("’", "'")
    s = re.sub(r"\bnumber\s+\w+\b|\bquestions?\s+\d+\s+(?:through|to)\s+\d+", " ", s)
    return [w for w in re.findall(r"[a-z0-9']+", s) if w not in ("a", "b", "c", "d", "the", "an")]


def sim(a: str, b: str) -> float:
    wa, wb = words(a), words(b)
    if not wa or not wb:
        return 0.0
    return difflib.SequenceMatcher(None, wa, wb, autojunk=False).ratio()


def part_of(a: int) -> int:
    return 1 if a <= 6 else 2 if a <= 31 else 3 if a <= 70 else 4


def asr_text(asr: dict, rel: str, head_only: bool = False) -> str:
    v = asr.get(rel) or {}
    cs = [c[2] for c in v.get("chunks", []) if c[2]]
    return " ".join(cs[:1] if head_only else cs)


def tail_problem(asr: dict, rel: str, nxt: int | None) -> str | None:
    v = asr.get(rel)
    if not v or not v.get("chunks"):
        return None
    cs = v["chunks"]
    if v["dur"] - cs[-1][1] < 0.25:
        return f"tiếng nói chạm đuôi file ({cs[-1][1]:.1f}/{v['dur']:.1f}s)"
    last = next((c[2] for c in reversed(cs) if c[2]), "") or ""
    if nxt and re.search(rf"\b(?:number|questions?)\s+{nxt}\b|^#?{nxt}\b", last.lower()):
        return f"đuôi file có lời dẫn câu {nxt}: \"{last[:50]}\""
    return None


NUM_WORDS = ("zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen "
             "seventeen eighteen nineteen").split()
TENS = {2: "twenty", 3: "thirty", 4: "forty", 5: "fifty", 6: "sixty", 7: "seventy", 8: "eighty", 9: "ninety"}


def drop_stray_numbers(text: str, heard: str, full: bool, a: int, b: int, review: list, qn: str) -> str:
    """Số câu in nhỏ trong sách bị OCR thành số đứng riêng ("results for 52 our new…"): bỏ nếu audio không có."""
    heard_toks = set(re.findall(r"[a-z0-9]+", heard.lower()))
    out = []
    for tok in text.split(" "):
        m = re.fullmatch(r"(\d{1,3})", tok)
        if m:
            n = int(m.group(1))
            spoken = m.group(1) in heard_toks or (n < len(NUM_WORDS) and NUM_WORDS[n] in heard_toks) or \
                (n < 100 and TENS.get(n // 10) in heard_toks) or (n >= 100 and "hundred" in heard_toks)
            if not spoken and (full or a - 2 <= n <= b + 2):
                review.append(f"Câu {qn}: bỏ số lạ \"{tok}\" (số câu in nhỏ trong sách, audio không đọc)")
                continue
        out.append(tok)
    return " ".join(out)


def asr_question(asr: dict, rel: str, q: int) -> str:
    """Câu hỏi đọc lại cuối file Part 3–4: khúc ngay sau "Number q"."""
    cs = [c for c in (asr.get(rel) or {}).get("chunks", []) if c[2]]
    for i, c in enumerate(cs):
        t = c[2].strip()
        m = re.match(rf"^(?:number|#)\s*{q}\b[.,]?\s*(.*)$", t, re.I)
        if m:
            rest = m.group(1).strip() or (cs[i + 1][2].strip() if i + 1 < len(cs) else "")
            return rest
    return ""


def opt_lines(opts: dict, letters: str) -> list[str]:
    return [f"{L}. {opts[L].strip()}" for L in letters if opts.get(L)]


def main() -> int:
    configure_stdout()
    ap = argparse.ArgumentParser(description="Dựng data.csv cho Test có sẵn MP3 tách lẻ")
    ap.add_argument("--folder", required=True)
    ap.add_argument("--book", required=True)
    ap.add_argument("--test", required=True, type=int, help="Số Test trong sách (1..10)")
    ap.add_argument("--test-set", required=True)
    ap.add_argument("--test-id", help="Mặc định 'Test NN'")
    ap.add_argument("--asr", help="asr.json (khóa: '<tên thư mục Test>/<file>.mp3')")
    ap.add_argument("--options", help="options.json đọc từ đề LISTENING (mặc định <folder>/options.json)")
    args = ap.parse_args()
    folder = Path(args.folder)
    book = json.loads(Path(args.book).read_text(encoding="utf-8"))
    T = book["tests"].get(str(args.test)) or {"p1": [], "p2": [], "p34": {}}
    answers = book["answers"].get(str(args.test), {})
    asr = json.loads(Path(args.asr).read_text(encoding="utf-8")) if args.asr else {}
    opt_path = Path(args.options) if args.options else folder / "options.json"
    lopts = json.loads(opt_path.read_text(encoding="utf-8")) if opt_path.exists() else {}
    test_id = args.test_id or f"Test {args.test:02d}"
    review: list[str] = []

    files = sorted(folder.glob("*.mp3"), key=lambda p: natural_key(p.name))
    segs = []
    for f in files:
        qn = qnums_from_name(f.stem)
        if qn and 1 <= qn[0] <= 100:
            segs.append((qn[0], qn[1], f))
    counts = {p: sum(1 for a, _, _ in segs if part_of(a) == p) for p in (1, 2, 3, 4)}
    if counts != {1: 6, 2: 25, 3: 13, 4: 10}:
        review.append(f"Số file theo Part {counts} (cần 6/25/13/10)")

    # Part 2: gán khối transcript theo số câu, khối không số -> theo nhận giọng / thứ tự
    p2 = {b["num"]: b for b in T.get("p2", []) if b.get("num")}
    loose = [b for b in T.get("p2", []) if not b.get("num") or list(p2.values()).count(b) == 0]
    loose = [b for b in T.get("p2", []) if not b.get("num")]
    for q in range(7, 32):
        if q in p2 or not loose:
            continue
        rel = f"{folder.name}/" + next((f.name for a, _, f in segs if a == q), "")
        if asr.get(rel):
            best = max(loose, key=lambda b: sim(b["q"] + " " + " ".join(b["opts"].values()), asr_text(asr, rel)))
            if sim(best["q"] + " " + " ".join(best["opts"].values()), asr_text(asr, rel)) >= 0.5:
                p2[q] = best
                loose.remove(best)

    rows, seg_idx = [], {1: 0, 2: 0, 3: 0, 4: 0}
    for i, (a, b, f) in enumerate(segs):
        part = part_of(a)
        seg_idx[part] += 1
        rel = f"{folder.name}/{f.name}"
        qn = f"{a}-{b}" if b != a else str(a)
        nxt = segs[i + 1][0] if i + 1 < len(segs) else None
        tp = tail_problem(asr, rel, nxt)
        if tp:
            review.append(f"Câu {qn}: {tp}")
        heard = asr_text(asr, rel)
        row = {k: "" for k in FIELDS}
        row.update({"id": f"{args.test_set.replace(' ', '')}_T{args.test:02d}_P{part}_{a:03d}" + (f"_{b:03d}" if b != a else ""),
                    "test_set": args.test_set, "test_id": test_id, "part": str(part), "segment_index": str(seg_idx[part]),
                    "question_numbers": qn, "audio_filename": f.name})
        text, score, src = "", None, "sách"
        if part == 1:
            opts = T["p1"][a - 1] if a - 1 < len(T.get("p1", [])) else {}
            lead = f"Number {a}. Look at the picture marked number {a} in your test book."
            if len(opts) == 4:
                text = "\n".join([lead] + opt_lines(opts, "ABCD"))
            elif heard:
                src = "nhận giọng"
                text = lead + "\n" + re.sub(r"^.*?test\s?book\.?\s*", "", heard, flags=re.I)
            img = folder / "images" / f"part1_q{a:02d}.jpg"
            row["image_url"] = f"images/{img.name}" if img.exists() else ""
            row["answer_1"] = answers.get(str(a), "")
        elif part == 2:
            blk = p2.get(a)
            if blk and len(blk["opts"]) == 3:
                text = "\n".join([f"Number {a}.", blk["q"]] + opt_lines(blk["opts"], "ABC"))
            elif heard:
                src = "nhận giọng"
                text = f"Number {a}.\n" + re.sub(r"^\s*(?:number\s+\w+|#?\d+)\.?\s*", "", heard, flags=re.I)
            row["answer_1"] = answers.get(str(a), "")
        else:
            blk = T.get("p34", {}).get(qn, {})
            head = asr_text(asr, rel, head_only=True)
            m = LEAD34_RE.match(head or "")
            tail = (m.group(1).strip().rstrip(".") if m else "") or ("refer to the following conversation" if part == 3 else "refer to the following talk")
            tail = re.sub(r"^refer", "refer", tail, flags=re.I)
            lead = f"Questions {a} through {b} {tail}."
            turns = blk.get("turns") or []
            full = bool(asr.get(rel))  # lời hội thoại/bài nói nằm trong 55 s đầu file đã nhận giọng
            body = "\n".join((f"{w}: {t}" if w else t) for w, t in turns)
            if heard:
                body = "\n".join(drop_stray_numbers(ln, heard, full, a, b, review, qn) for ln in body.split("\n"))
            if not body and heard:
                src = "nhận giọng"
                body = re.sub(r"^.*?(?:conversation|talk|announcement|message|broadcast|speech|introduction|excerpt|report|advertisement|tour)[^.]*\.\s*", "", heard, count=1, flags=re.I)
            qlines = []
            for k, q in enumerate(range(a, b + 1), 1):
                bq = (blk.get("qs") or {}).get(str(q), {})
                lq = lopts.get(str(q)) if isinstance(lopts.get(str(q)), dict) else {}
                qtext = bq.get("q") or ""
                o_book, o_list = bq.get("opts") or {}, {L: v for L, v in lq.items() if L in "ABCD"}
                opts = o_book if len(o_book) == 4 else (o_list if len(o_list) == 4 else (o_book or o_list))
                if len(o_book) == 4 and len(o_list) == 4:
                    bad = [L for L in "ABCD" if sim(o_book[L], o_list[L]) < 0.6 and o_book[L].lower() != o_list[L].lower()]
                    if bad:
                        review.append(f"Câu {q}: lựa chọn {','.join(bad)} khác nhau giữa TRANSCRIPT và LISTENING "
                                      f"({' | '.join(o_book[L] + ' ≠ ' + o_list[L] for L in bad)})")
                if len(opts) < 4:
                    review.append(f"Câu {q}: chỉ đọc được {len(opts)}/4 lựa chọn")
                if not qtext:
                    qtext = asr_question(asr, rel, q)
                    review.append(f"Câu {q}: sách không đọc được câu hỏi" + (f", tạm lấy từ audio: \"{qtext}\"" if qtext else ", cần điền tay"))
                row[f"question_{k}"] = qtext
                row[f"options_{k}"] = json.dumps(opts, ensure_ascii=False) if opts else ""
                row[f"answer_{k}"] = answers.get(str(q), "")
                if qtext:
                    qlines.append(f"Number {q}. {qtext}")
            text = "\n".join([lead, body] + qlines)
            imgs = list((folder / "images").glob(f"graphic_q{a}-{b}.*")) if (folder / "images").exists() else []
            row["image_url"] = f"images/{imgs[0].name}" if imgs else ""
        if heard and text:
            # so phần lời (bỏ câu hỏi đọc lại ở cuối Part 3–4, phần nhận giọng chỉ có đầu + đuôi file)
            core = "\n".join(ln for ln in text.split("\n") if not re.match(r"^(Number|Questions)\b", ln))
            score = sim(core, heard)
            row["check_score"] = f"{score:.2f}"
            if score < (0.6 if part >= 3 else 0.75):
                review.append(f"Câu {qn}: transcript ({src}) khớp audio {score:.0%} -> nghe lại để soát")
        if src != "sách":
            review.append(f"Câu {qn}: sách thiếu, transcript tạm lấy từ nhận giọng")
        miss = [k for k in (1, 2, 3)[: (1 if part <= 2 else 3)] if row[f"answer_{k}"] not in ("A", "B", "C", "D")]
        if miss:
            review.append(f"Câu {qn}: thiếu đáp án")
        row["dictation_text"] = text
        rows.append(row)

    with open(folder / "data.csv", "w", encoding="utf-8-sig", newline="") as fh:
        w = csv.DictWriter(fh, fieldnames=FIELDS)
        w.writeheader()
        w.writerows(rows)
    (folder / "review.txt").write_text("\n".join(review) + ("\n" if review else ""), encoding="utf-8")
    scores = [float(r["check_score"]) for r in rows if r["check_score"]]
    avg = f", khớp audio trung bình {sum(scores) / len(scores):.0%}" if scores else ""
    print(f"{args.test_set} / {test_id}: {len(rows)} segment ({counts[1]}/{counts[2]}/{counts[3]}/{counts[4]}){avg}, {len(review)} mục cần soát")
    return 0


if __name__ == "__main__":
    sys.exit(main())
