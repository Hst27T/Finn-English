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
            if re.fullmatch(r"look at the graphic\.?", rest, re.I) and i + 1 < len(cs):
                nxt = cs[i + (1 if m.group(1).strip() else 2)][2].strip() if i + (1 if m.group(1).strip() else 2) < len(cs) else ""
                if nxt and not re.match(r"^(?:number|#)", nxt, re.I):
                    rest = f"Look at the graphic. {nxt}"
            return rest
    return ""


def tidy(text: str) -> str:
    t = re.sub(r"[\s,;:]+$", "", text.strip())
    return t + "." if t and t[-1].isalnum() else t


def opt_lines(opts: dict, letters: str) -> list[str]:
    return [f"{L}. {tidy(opts[L])}" for L in letters if opts.get(L)]


try:
    from wordfreq import zipf_frequency
except ImportError:  # wordfreq không bắt buộc: coi mọi từ là hợp lệ
    def zipf_frequency(w: str, lang: str) -> float:
        return 4.0

JUNK_OPT_RE = re.compile(r"\s*(?:of the Listening test|This is the end of the Listening test)\.?\s*$", re.I)


def _norm(tok: str) -> str:
    import unicodedata
    t = unicodedata.normalize("NFKD", tok.lower().replace("’", "'"))
    return re.sub(r"[^a-z0-9']", "", t)


OK_CHARS_RE = re.compile(r"[A-Za-z0-9.,!?;:'’\"“”()—–\-$%&À-ỹ]")


def _odd(tok: str) -> bool:
    """Token mang dấu vết OCR: ký tự lạ dính chữ, số dính chữ, chữ cái đơn lẻ (trừ a/I)."""
    core = tok.strip(".,!?;:\"“”()—-")
    if not core:
        return False
    if any(not OK_CHARS_RE.match(ch) for ch in core) or (re.search(r"\d", core) and re.search(r"[A-Za-z]", core)):
        return True
    if re.fullmatch(r"\d{1,3}", core):
        return True
    return len(core) == 1 and core.lower() not in ("a", "i", "&")


def repair_with_asr(line: str, heard: str, fixes: list) -> str:
    """Sửa lỗi OCR trong transcript sách bằng chữ nhận giọng cùng vị trí (chỉ chỗ sách rõ ràng hỏng):
    "54 m still" -> "I'm still", "Isee." -> "I see.", ">my" -> "my". Tên riêng và từ hợp lệ giữ nguyên."""
    m0 = re.match(r"^((?:Woman|Man)(?: \d)?: )(.*)$", line)
    if m0:  # nhãn người nói không có trong audio: tách ra để căn chữ chính xác
        return m0.group(1) + repair_with_asr(m0.group(2), heard, fixes)
    btok = line.split(" ")
    atok = heard.split()
    bn, an = [_norm(t) for t in btok], [_norm(t) for t in atok]
    out: list[str] = []
    sm = difflib.SequenceMatcher(None, bn, an, autojunk=False)
    for op, i1, i2, j1, j2 in sm.get_opcodes():
        span = btok[i1:i2]
        if op != "replace" or i2 - i1 > 3 or j2 - j1 > 3 or not (j2 - j1):
            out.extend(span)
            continue
        bj, aj = "".join(bn[i1:i2]).replace("'", ""), "".join(an[j1:j2]).replace("'", "")
        one = i2 - i1 == 1 and re.fullmatch(r"[A-Za-z]+(?:['’][a-z]+)?[.,!?;:]?", span[0] or "")
        # dính chữ: "Isee." -> "I see.", "apleasure" -> "a pleasure" (sách 1 từ không có nghĩa, audio 2+ từ)
        glued = bool(one) and j2 - j1 >= 2 and bj == aj and zipf_frequency(bn[i1], "en") < 2.5
        # mất dấu nháy: "Ill" -> "I'll", "Id" -> "I'd"
        glued = glued or (bool(one) and j2 - j1 == 1 and bn[i1] in ("ill", "id", "im", "ive") and an[j1] in ("i'll", "i'd", "i'm", "i've"))
        odd = any(_odd(t) for t in span)
        misspelt = (i2 - i1 == j2 - j1 == 1 and len(bj) >= 4 and "'" not in bn[i1] and not span[0][:1].isupper()
                    and zipf_frequency(bn[i1], "en") < 2.0 and zipf_frequency(an[j1], "en") >= 3.0
                    and difflib.SequenceMatcher(None, bj, aj).ratio() >= 0.75)
        if not (glued or odd or misspelt):
            out.extend(span)
            continue
        rep = [_norm(t) if "'" in _norm(t) else re.sub(r"[^\w'’-]", "", t) for t in atok[j1:j2]]
        rep = [t.replace("'", "’") if "’" in line else t for t in rep if t]
        if not rep:
            out.extend(span)
            continue
        if span[0][:1].isupper() or (not out or re.search(r"[.!?]$", out[-1])):
            rep[0] = rep[0][:1].upper() + rep[0][1:]
        if rep[0].lower() in ("i", "i'm", "i’m", "i've", "i’ve", "i'll", "i’ll", "i'd", "i’d"):
            rep[0] = "I" + rep[0][1:]
        trail = re.search(r"[.,!?;:”\"]+$", span[-1])
        if trail:
            rep[-1] += trail.group(0)
        fixes.append(f"{' '.join(span)} -> {' '.join(rep)}")
        out.extend(rep)
    return " ".join(out)


def _quality(s: str) -> float:
    ws = re.findall(r"[A-Za-z']+", s)
    if not ws:
        return 0.0
    good = sum(1 for w in ws if (len(w) > 1 or w in "aAI") and (
        zipf_frequency(w.lower(), "en") >= 2.5 or re.fullmatch(r"[A-Z][a-z']{2,}", w)))
    junk = len(re.findall(r"[<>|\\~^*_=#@]", s))
    return good / len(ws) - 0.2 * junk


SPLIT_HEADS = ("I", "a", "A", "an", "An", "in", "In", "at", "At", "on", "On", "of", "it", "It", "to", "is", "the", "The")


def split_glued(tok: str) -> str:
    """"Isee" -> "I see", "Ican't" -> "I can't", "Inthe" -> "In the", "Itis" -> "It is" (không đụng tên riêng)."""
    m = re.match(r"^([A-Za-z]+(?:['’][a-z]+)?)([.,!?;:]*)$", tok)
    if not m:
        return tok
    w = m.group(1)
    zw = zipf_frequency(w.lower(), "en")
    if zw >= 3.3:
        return tok
    for h in sorted(SPLIT_HEADS, key=len, reverse=True):
        rest = w[len(h):]
        if not w.startswith(h) or not (len(rest) >= 3 or rest.lower() in ("a", "an", "the", "is")):
            continue
        zr = zipf_frequency(rest.lower(), "en")
        if zr >= 3.5 and min(zr, zipf_frequency(h.lower(), "en")) >= zw + 1.5 and not rest[:1].isupper():
            return f"{h} {rest}{m.group(2)}"
    return tok


L_FOR_I = {"|": "I", "l|": "I", "lt's": "It's", "lt’s": "It’s", "l'm": "I'm", "l’m": "I’m", "l'll": "I'll", "l’ll": "I’ll", "l've": "I've",
           "l’ve": "I’ve", "l'd": "I'd", "l’d": "I’d", "lagree": "I agree", "lt": "It", "l": "I"}


def clean_tokens(toks: list[str]) -> list[str]:
    """Dọn từng token rác OCR: số câu "58]", mũi tên ">we're", nhãn "W1"/"w257", ký hiệu "©!", "—|" -> "—I"."""
    out = []
    for t in toks:
        t = re.sub(r"^>+", "", t)
        t = re.sub(r"^[©®°]+[!|1l]$", "I", t)  # "°°!" = số câu in nhỏ + chữ "I"
        t = re.sub(r"[©®°]+['’]?", "", t)
        t = re.sub(r"^['’]?\d+(?=[A-Z][a-z])", "", t)           # "'7Koji," -> "Koji,"
        t = re.sub(r"([—\"“‘'])\|$", r"\1I", t)               # "you—|" -> "you—I", '"|' -> '"I'
        t = re.sub(r"^([\"“‘'])\|(?=[a-z’']|$)", r"\1I", t)
        if not t or re.fullmatch(r"[$]?\d{1,3}[\]}]|[wWmM][12]\d*|[!'’.,|]+|[MWmw]-[A-Za-z][a-z][_/]?", t):
            continue
        core = t.strip(".,!?;:\"“”()—-")
        if re.search(r"[\[\]{}|]", t) or (re.search(r"\d", core) and re.search(r"[A-Za-z]", core)
                                            and not re.fullmatch(r"\$?\d[\d,.:]*(?:st|nd|rd|th|s|am|pm|a\.m|p\.m|k|m)?", core)):
            continue  # mẩu chữ Hàn đọc thành Latin: "Solo]", "D4So|", "SAp7t"
        m = re.fullmatch(r"l([a-z]{4,})([.,!?;:]*)", t)
        if m and zipf_frequency(t.lower().strip(".,!?;:"), "en") < 2 and zipf_frequency(m.group(1), "en") >= 3.5:
            t = f"I {m.group(1)}{m.group(2)}"  # "lappreciate" -> "I appreciate"
        m = re.fullmatch(r"([a-z]{3,})(a)([.,!?;:]*)", t)
        if m and zipf_frequency(m.group(1) + "a", "en") < 2 and zipf_frequency(m.group(1), "en") >= 4:
            t = f"{m.group(1)} a{m.group(3)}"  # "oncea" -> "once a"
        out.append(t)
    return out


def strip_junk(line: str, review: list, qn: str) -> str:
    """Bỏ mẩu rác OCR (chữ Hàn đọc thành Latin: "sf MSHS, Tol, SS AAO|…", "M|Z7lo|7+") và sửa l/I."""
    m = re.match(r"^((?:Woman|Man)(?: \d)?: )?(.*)$", line)
    lab, body = m.group(1) or "", m.group(2)
    body = re.sub(r"^\d{1,3}['’]?\s+(?=[A-Z])", "", body)  # "5' I'm Sakura" (số câu in nhỏ)
    body = re.sub(r"(?<![A-Za-z])I! (?=[a-z])", "I ", body).replace("''", "'").replace("’’", "’")  # "°°!" bị sửa thành "I!" trước chữ thường
    body = re.sub(r"[:;]?\d{1,3}[\])]?['’](m|ll|ve|d)\b", r" I'\1", body)  # "Well,:55)'m" -> "Well, I'm"
    toks = []
    for t in clean_tokens(body.split(" ")):
        m2 = re.match(r"^(.*?)([.,!?;:]*)$", t)
        t2 = re.sub(r"^l\|(?=[a-z])", "I ", m2.group(1))
        toks.append(split_glued(L_FOR_I.get(t2, t2) + m2.group(2)))
    body = " ".join(toks)
    keep, sents = [], re.split(r"(?<!\bMr\.)(?<!\bMs\.)(?<!Mrs\.)(?<!\bDr\.)(?<!\bSt\.)(?<=[.!?])\s+", body)
    for si, snt in enumerate(sents):
        bad = len(re.findall(r"[|~^*_=#@<>+\[\]{}®°©]", snt))
        caps = re.findall(r"\b[A-Z]{2,}\b", snt)
        if snt and (_quality(snt) < 0.5 or bad >= 2 or (len(caps) >= 2 and len(caps) > 0.25 * len(snt.split())) or re.fullmatch(r"[\W\d_ a-zA-Z]{0,6}", snt) and not re.search(r"[A-Za-z]{2}", snt)):
            if si > 0 and si + 1 < len(sents):  # rác OCR (bản dịch tiếng Hàn) luôn nằm ở đuôi: bỏ luôn phần sau
                snt = " ".join(sents[si:])
                review.append(f"Câu {qn}: bỏ mẩu rác OCR \"{snt[:60]}\"")
                break
            review.append(f"Câu {qn}: bỏ mẩu rác OCR \"{snt[:50]}\"")
            continue
        keep.append(snt)
    return lab + " ".join(keep) if keep else ""


def deglue(opt: str) -> str:
    """"Anew product" -> "A new product", "Aboard member" -> "A board member" (OCR dính mạo từ)."""
    m = re.match(r"^(An?)([a-z]{3,})\b(.*)$", opt)
    if m and zipf_frequency(m.group(2), "en") > zipf_frequency((m.group(1) + m.group(2)).lower(), "en") + 0.5:
        return f"{m.group(1)} {m.group(2)}{m.group(3)}"
    return opt


def choose_option(book: str, listen: str) -> str:
    """Một lựa chọn có ở cả 2 nguồn: mặc định theo đề LISTENING, lấy bản sách nếu bản LISTENING kém hơn
    (dính chữ "Ahat", dư rác ở đuôi, tỉ lệ từ hợp lệ thấp hơn)."""
    b, l = JUNK_OPT_RE.sub("", book or "").strip(), JUNK_OPT_RE.sub("", listen or "").strip()
    if not l:
        return b
    if not b:
        return l
    if b.lower() == l.lower():
        return l
    if b.replace(" ", "").lower() == l.replace(" ", "").lower():
        if b.count(" ") != l.count(" "):
            return b if b.count(" ") > l.count(" ") else l  # "Ahat" / "A hat": lấy bản có tách từ
        zs = lambda x: sum(zipf_frequency(w.lower(), "en") for w in re.findall(r"[A-Za-z']+", x))
        return b if zs(b) >= zs(l) else l  # "A training" / "At raining"
    nb, nl = words(b), words(l)
    if nb and nl and len(nl) > len(nb) and nl[: len(nb)] == nb:
        return b  # LISTENING dư chữ ở đuôi (chữ của hình/câu sau)
    if nb and nl and len(nb) > len(nl) and nb[: len(nl)] == nl:
        return l
    return b if _quality(b) > _quality(l) + 0.05 else l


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
    qp_path = folder / "questions_print.json"  # câu hỏi in trên đề (ocr_part34_options.py)
    qprint = json.loads(qp_path.read_text(encoding="utf-8")) if qp_path.exists() else {}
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

    # Part 1–2: gán khối transcript cho từng câu. Có nhận giọng thì ghép theo độ khớp với audio (tham lam, khớp
    # cao trước); số câu in trong sách chỉ dùng khi không có audio để so. Khớp < 0.5 -> để trống, lấy từ nhận giọng.
    def blk_text(bk: dict) -> str:
        return (bk.get("q", "") + " " + " ".join(bk.get("opts", {}).values())).strip()

    def assign(blocks: list, qs: range, numbered: dict) -> dict:
        got: dict = {}
        pairs = []
        for q in qs:
            rel = f"{folder.name}/" + next((f.name for a, _, f in segs if a == q), "")
            heard = asr_text(asr, rel)
            if not heard:
                if q in numbered:
                    got[q] = numbered[q]
                continue
            for bi, bk in enumerate(blocks):
                sc = sim(blk_text(bk), heard) + (0.05 if numbered.get(q) is bk else 0)
                pairs.append((sc, q, bi))
        used = {id(v) for v in got.values()}
        for sc, q, bi in sorted(pairs, reverse=True):
            if sc < 0.5 or q in got or id(blocks[bi]) in used:
                continue
            got[q] = blocks[bi]
            used.add(id(blocks[bi]))
        return got

    p2_blocks = T.get("p2", [])
    p2 = assign(p2_blocks, range(7, 32), {bk["num"]: bk for bk in p2_blocks if bk.get("num")})
    p1_blocks = [{"opts": o} for o in T.get("p1", [])]
    p1 = assign(p1_blocks, range(1, 7), {k + 1: bk for k, bk in enumerate(p1_blocks)})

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
            opts = (p1.get(a) or {}).get("opts", {})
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
        if part <= 2 and text:
            text = "\n".join(ln if ln.startswith("Number") else " ".join(clean_tokens(ln.split(" ")))
                             for ln in text.split("\n"))
        if part >= 3:
            blk = T.get("p34", {}).get(qn, {})
            head = asr_text(asr, rel, head_only=True)
            m = LEAD34_RE.match(head or "")
            tail = (m.group(1).strip().rstrip(".") if m else "") or ("refer to the following conversation" if part == 3 else "refer to the following talk")
            tail = re.sub(r"^refer\w*", "refer", tail.lstrip(" ,.;:"), flags=re.I)
            lead = f"Questions {a} through {b} {tail}."
            turns = blk.get("turns") or []
            full = bool(asr.get(rel))  # lời hội thoại/bài nói nằm trong 55 s đầu file đã nhận giọng
            body = "\n".join((f"{w}: {t}" if w else t) for w, t in turns)
            if heard:
                fixes: list[str] = []
                body = "\n".join(repair_with_asr(ln, heard, fixes) for ln in body.split("\n"))
                body = "\n".join(drop_stray_numbers(ln, heard, full, a, b, review, qn) for ln in body.split("\n"))
                if fixes:
                    review.append(f"Câu {qn}: sửa lỗi OCR theo audio: " + "; ".join(fixes))
            body = "\n".join(x for x in (strip_junk(ln, review, qn) for ln in body.split("\n")) if x.strip())
            if not body and heard:
                src = "nhận giọng"
                body = re.sub(r"^.*?(?:conversation|talk|announcement|message|broadcast|speech|introduction|excerpt|report|advertisement|tour)[^.]*\.\s*", "", heard, count=1, flags=re.I)
            qlines = []
            for k, q in enumerate(range(a, b + 1), 1):
                bq = (blk.get("qs") or {}).get(str(q), {})
                lq = lopts.get(str(q)) if isinstance(lopts.get(str(q)), dict) else {}
                qtext = bq.get("q") or ""
                pq = (qprint.get(str(q)) or "").strip()
                if qtext and not qtext.rstrip().endswith("?"):
                    aq = pq or asr_question(asr, rel, q)
                    if aq.rstrip().endswith("?"):
                        review.append(f"Câu {q}: câu hỏi trong sách không giống câu hỏi (\"{qtext[:60]}…\"), "
                                      f"lấy từ {'đề in' if pq else 'audio'}: \"{aq}\"")
                        qtext = aq
                if not qtext and pq:
                    qtext = pq
                    review.append(f"Câu {q}: sách không đọc được câu hỏi, lấy từ đề in: \"{pq}\"")
                o_book, o_list = bq.get("opts") or {}, {L: v for L, v in lq.items() if L in "ABCD"}
                o_list = {L: JUNK_OPT_RE.sub("", v).strip() for L, v in o_list.items() if JUNK_OPT_RE.sub("", v).strip()}
                if len(o_book) == 4 and len(o_list) == 4:
                    bad = [L for L in "ABCD" if sim(o_book[L], o_list[L]) < 0.6 and o_book[L].lower() != o_list[L].lower()]
                    if len(bad) >= 3:
                        # cả bộ lệch nhau (thường do sách/OCR gán nhầm câu): câu hình -> theo đề LISTENING
                        dup = any(q2 != str(q) and set(map(str.lower, (bq2.get("opts") or {}).values())) ==
                                  set(map(str.lower, o_book.values())) for q2, bq2 in (blk.get("qs") or {}).items())
                        use_list = "graphic" in qtext.lower() or not qtext or dup or \
                            sum(_quality(v) for v in o_list.values()) > sum(_quality(v) for v in o_book.values()) + 0.4
                        opts = dict(o_list if use_list else o_book)
                        review.append(f"Câu {q}: cả bộ lựa chọn khác nhau giữa TRANSCRIPT và LISTENING, đang dùng "
                                      f"{'LISTENING' if use_list else 'TRANSCRIPT'} -> soát với đề in "
                                      f"(sách: {' / '.join(o_book[L] for L in 'ABCD')} | đề: {' / '.join(o_list[L] for L in 'ABCD')})")
                    else:
                        opts = {L: choose_option(o_book[L], o_list[L]) for L in "ABCD"}
                        for L in bad:
                            review.append(f"Câu {q}{L}: TRANSCRIPT \"{o_book[L]}\" ≠ LISTENING \"{o_list[L]}\", đã chọn \"{opts[L]}\"")
                else:
                    opts = {L: choose_option(o_book.get(L, ""), o_list.get(L, "")) for L in "ABCD"
                            if o_book.get(L) or o_list.get(L)}
                opts = {L: deglue(v) for L, v in opts.items()}
                if len(opts) < 4:
                    review.append(f"Câu {q}: chỉ đọc được {len(opts)}/4 lựa chọn")
                if not qtext:
                    qtext = asr_question(asr, rel, q)
                    review.append(f"Câu {q}: sách không đọc được câu hỏi" + (f", tạm lấy từ audio: \"{qtext}\"" if qtext else ", cần điền tay"))
                qtext = " ".join(clean_tokens(qtext.split(" ")))
                qtext = re.sub(r"""(says, "[^"]+)['’]\?$""", r'\1"?', qtext)  # ...yet'? -> ...yet"?
                if qtext.count('"') == 1 and qtext.endswith('"?'):  # mất ngoặc mở: says, these things…"?
                    qtext = re.sub(r"(says|say|writes|mean by),\s+", r'\1, "', qtext, count=1)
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
            if score < (0.6 if part >= 3 else 0.7):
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
