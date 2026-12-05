"""Đục lỗ transcript cho bài Nghe chép từ khóa: mỗi câu ẩn khoảng 50–65% số từ.

Ưu tiên ẩn: từ mang nghĩa chính (danh/động/tính từ), từ vựng TOEIC (lấy từ data/seed-bundle.js nếu có),
số/giờ/giá tiền, cụm động từ + tiểu từ (pick up, check out...), và cụm dễ nghe nhầm/nối âm
(going to, want to, have to, a lot of, kind of...).
Giữ lại một phần từ nối/đại từ/mạo từ làm điểm tựa ngữ cảnh, không ẩn nhãn đáp án (A) (B) / A. B.
Các từ ẩn liền nhau gộp thành 1 ô [cụm từ], tối đa 4 từ/ô.

Kết quả ổn định (cùng đầu vào + seed -> cùng kết quả) để chạy lại script không làm đổi đề.
"""
from __future__ import annotations

import hashlib
import json
import re
from pathlib import Path

STOPWORDS = set("""
a an the and or but so nor yet if then than as of at by for from in into on onto to up with about over under
i me my mine we us our ours you your yours he him his she her hers it its they them their theirs this that these those
is am are was were be been being do does did have has had will would can could shall should may might must
not no yes oh um uh okay ok well just very too also there here what which who whom whose when where why how
all any some each every both either neither such own same other another more most much many few
let let's i'm you're we're they're he's she's it's that's there's what's i've you've we've they've i'll you'll
we'll they'll he'll she'll it'll i'd you'd we'd they'd don't doesn't didn't isn't aren't wasn't weren't won't
can't couldn't shouldn't wouldn't hasn't haven't hadn't
""".split())

# Từ đệm / danh xưng / thán từ: không bao giờ ẩn (Whisper hay ghi "Uh", "Hmm", "Mr." thành câu riêng)
FILLERS = set("uh um oh hmm hm ah er mm huh okay ok hi hey hello mr mrs ms dr yes yeah no well".split())

PARTICLES = set("up out off on in over down back away around through along ahead".split())
# Cụm nối âm / dễ nghe nhầm hay gặp trong TOEIC
LINKED_PHRASES = [
    "going to", "want to", "have to", "has to", "got to", "need to", "used to", "supposed to", "able to",
    "a lot of", "kind of", "sort of", "out of", "instead of", "in front of", "next to", "as well as",
    "would you", "could you", "did you", "don't you", "can you", "let me", "give me", "take a look",
    "find out", "figure out", "set up", "sign up", "pick up", "drop off", "fill out", "turn in", "look into",
    "check out", "check in", "run out", "carry out", "put off", "call back", "get back", "come up with",
]
LABEL_RE = re.compile(r"^\(?[A-D][\).]$")
WORD_RE = re.compile(r"[A-Za-z0-9$£€%][A-Za-z0-9'’$£€%.,:\-]*[A-Za-z0-9%]|[A-Za-z0-9$£€%]")
SENT_SPLIT_RE = re.compile(r"(?<=[.!?])\s+|\n+")
# Dòng lời dẫn đề (đọc số câu / giới thiệu đoạn / câu hỏi đọc lại): giữ nguyên, không đục lỗ
LEAD_LINE_RE = re.compile(
    r"^\s*(?:number\s+\w+\b|questions?\s+\d+\s+(?:through|to|and)\s+\d+|look\s+at\s+the\s+picture\s+marked|\d{1,3}\.\s+look\s+at)",
    re.I)
# Nhãn người nói đầu dòng (Man:, Woman 1:, W-Am:, Narrator:) giữ nguyên, chỉ đục phần lời
SPEAKER_RE = re.compile(r"^(\s*(?:(?:Wo)?man(?:\s*\d)?|[MW]\d?|[MW]-(?:Am|Br|Au|Cn)|Speaker(?:\s*\d)?|Narrator)\s*:\s*)", re.I)

_VOCAB: set[str] | None = None


def toeic_vocab() -> set[str]:
    global _VOCAB
    if _VOCAB is not None:
        return _VOCAB
    _VOCAB = set()
    seed = Path(__file__).resolve().parent.parent / "data" / "seed-bundle.js"
    try:
        text = seed.read_text(encoding="utf-8")
        for w in re.findall(r'"word":"([^"]+)"', text):
            w = w.strip().lower()
            if w and " " not in w and w.isascii():
                _VOCAB.add(w)
    except OSError:
        pass
    return _VOCAB


def strip_holes(text: str) -> str:
    """Bỏ dấu [ ] cũ, giữ nguyên chữ bên trong. '[...]' rỗng bị loại."""
    text = re.sub(r"\[\s*(?:\.\.\.|…)\s*\]", "", text or "")
    return re.sub(r"\[([^\[\]]*)\]", r"\1", text)


def _core(token: str) -> str:
    return token.lower().replace("’", "'").strip(".,:;!?\"'")


def _score(tok: str, prev: str | None, nxt: str | None, vocab: set[str], sentence_start: bool) -> float:
    w = _core(tok)
    if not w:
        return -10
    if w in FILLERS:
        return -10
    if re.search(r"\d", w) or w.startswith("$"):
        return 9  # số, giờ, giá tiền: đặc trưng TOEIC
    if w in STOPWORDS:
        s = 0.5
        if w in PARTICLES and prev and _core(prev) not in STOPWORDS:
            s = 6  # tiểu từ của cụm động từ
        return s
    s = 4 + min(len(w), 12) * 0.35
    if w in vocab or w.rstrip("s") in vocab or re.sub(r"(ed|ing|ly)$", "", w) in vocab:
        s += 3
    if w.endswith(("tion", "sion", "ment", "ance", "ence", "ity", "ive", "ize", "ise", "ful", "able", "ible")):
        s += 1
    if tok[:1].isupper() and not sentence_start:
        s -= 2.5  # tên riêng: vẫn có thể ẩn nhưng ưu tiên thấp hơn
    return s


def _rng(seed: str):
    state = int(hashlib.sha256(seed.encode("utf-8")).hexdigest()[:12], 16)

    def nxt() -> float:
        nonlocal state
        state = (state * 6364136223846793005 + 1442695040888963407) % (1 << 64)
        return (state >> 11) / float(1 << 53)
    return nxt


def punch_sentence(sentence: str, rand, vocab: set[str], lo: float = 0.50, hi: float = 0.65) -> str:
    # tách token giữ khoảng trắng gốc
    parts = re.split(r"(\s+)", sentence)
    toks = [(i, p) for i, p in enumerate(parts) if p and not p.isspace()]
    words = [(i, p) for i, p in toks if not LABEL_RE.match(p) and WORD_RE.search(p)]
    n = len(words)
    if n == 0:
        return sentence
    if n <= 2:
        target = 1
    else:
        ratio = lo + (hi - lo) * rand()
        target = max(1, min(n - 1, round(n * ratio)))

    lowers = [_core(p) for _, p in words]
    scores = []
    for k, (i, p) in enumerate(words):
        prev = words[k - 1][1] if k else None
        nxt = words[k + 1][1] if k + 1 < n else None
        scores.append(_score(p, prev, nxt, vocab, k == 0) + rand() * 0.8)
    # cộng điểm cho cụm nối âm
    joined = " ".join(lowers)
    for phrase in LINKED_PHRASES:
        for m in re.finditer(r"(?:^| )" + re.escape(phrase) + r"(?= |$)", joined):
            start = joined[:m.start()].count(" ") + (1 if m.start() else 0)
            if m.start() == 0:
                start = 0
            for k in range(start, min(n, start + len(phrase.split()))):
                scores[k] = max(scores[k], 6.5)

    order = [k for k in sorted(range(n), key=lambda k: -scores[k]) if scores[k] > -5]
    target = min(target, len(order))
    hidden = set(order[:target])

    # tối đa 4 từ liền nhau trong 1 ô: tách cụm dài bằng cách giữ lại từ ít quan trọng nhất ở giữa
    def runs():
        out, cur = [], []
        for k in range(n):
            if k in hidden:
                cur.append(k)
            elif cur:
                out.append(cur)
                cur = []
        if cur:
            out.append(cur)
        return out
    while True:
        long_runs = [r for r in runs() if len(r) > 4]
        if not long_runs:
            break
        r = long_runs[0]
        hidden.discard(min(r[1:-1], key=lambda x: scores[x]))
    # bù lại số từ ẩn nếu bị bớt ở bước trên (chọn từ không tạo cụm > 4)
    for k in order[target:]:
        if len(hidden) >= target:
            break
        if k in hidden:
            continue
        left = right = 0
        j = k - 1
        while j >= 0 and j in hidden:
            left += 1
            j -= 1
        j = k + 1
        while j < n and j in hidden:
            right += 1
            j += 1
        if left + right + 1 <= 4:
            hidden.add(k)

    # dựng lại câu: gộp các từ ẩn liên tiếp vào 1 cặp [ ]
    word_pos = {i: k for k, (i, _) in enumerate(words)}
    out = []
    open_run = False
    pending_space = ""
    for i, p in enumerate(parts):
        if p.isspace() or not p:
            pending_space += p
            continue
        k = word_pos.get(i)
        is_hidden = k is not None and k in hidden
        if is_hidden:
            m = re.match(r"^([\"'(“‘]*)(.*?)([\"'),.:;!?”’]*)$", p)
            pre, core, post = m.group(1), m.group(2), m.group(3)
            if open_run:
                out.append(pending_space + core)
            else:
                out.append(pending_space + pre + "[" + core)
                open_run = True
            pending_space = ""
            next_hidden = (k + 1) in hidden and k + 1 < n and words[k + 1][0] == _next_word_index(parts, i)
            if post or not next_hidden:
                out.append("]" + post)
                open_run = False
        else:
            if open_run:
                out.append("]")
                open_run = False
            out.append(pending_space + p)
            pending_space = ""
    if open_run:
        out.append("]")
    out.append(pending_space)
    return "".join(out)


def _next_word_index(parts: list[str], i: int) -> int | None:
    for j in range(i + 1, len(parts)):
        if parts[j] and not parts[j].isspace():
            return j
    return None


def punch_text(text: str, seed: str = "", lo: float = 0.50, hi: float = 0.65) -> str:
    """Đục lỗ toàn bộ transcript, từng câu một. Giữ nguyên xuống dòng."""
    raw = strip_holes(text).strip()
    if not raw:
        return ""
    vocab = toeic_vocab()
    rand = _rng(seed or raw)
    lines = raw.split("\n")
    out_lines = []
    for line in lines:
        if LEAD_LINE_RE.match(line) or not line.strip():
            out_lines.append(line)
            continue
        sp = SPEAKER_RE.match(line)
        head, line = (sp.group(1), line[sp.end():]) if sp else ("", line)
        pieces = re.split(r"(?<=[.!?])(\s+)", line)
        # gộp mảnh quá ngắn (< 4 từ, vd "Mr.", "Hmm.", "Okay.") vào câu kế tiếp để đục lỗ theo ngữ cảnh
        chunks, cur = [], ""
        for piece in pieces:
            cur += piece
            if piece and not piece.isspace() and len(WORD_RE.findall(cur)) >= 4:
                chunks.append(cur)
                cur = ""
        if cur.strip():
            if chunks and len(WORD_RE.findall(cur)) < 4:
                chunks[-1] += cur
            else:
                chunks.append(cur)
        out = []
        for chunk in chunks:
            lead = re.match(r"^\s*", chunk).group(0)
            out.append(lead + punch_sentence(chunk[len(lead):], rand, vocab, lo, hi))
        out_lines.append(head + "".join(out))
    return "\n".join(out_lines)


ABBREV_RE = re.compile(r"\b(?:Mr|Mrs|Ms|Dr|St|Jr|Sr|Inc|Co|Ltd|vs|etc|a\.m|p\.m|U\.S)\.$", re.I)
TAG_NOISE_RE = re.compile(r"(?:^|(?<=\n))\s*[MWmw]{1,2}[-—~](?:Am|Br|Au|Cn|am|br|au|cn)\b\s*(?:[/|]\s*[MWmw][-—~]?\w{2}\s*)?")


def _split_sentences(line: str) -> list[str]:
    out, cur = [], ""
    for piece in re.split(r"(?<=[.!?])\s+", line):
        cur = f"{cur} {piece}".strip() if cur else piece
        if ABBREV_RE.search(cur) or len(WORD_RE.findall(cur)) < 3:
            continue  # "Mr." / "Okay." gộp với câu sau
        out.append(cur)
        cur = ""
    if cur:
        if out and len(WORD_RE.findall(cur)) < 3:
            out[-1] += " " + cur
        else:
            out.append(cur)
    return out


def format_lines(text: str, part) -> str:
    """Ngắt dòng transcript cho khung Nghe chép.

    Part 1: (lời dẫn) rồi mỗi lựa chọn A–D một dòng. Part 2: câu hỏi một dòng, A–C mỗi lựa chọn một dòng.
    Part 3–4: mỗi lượt lời (Man:/Woman:) hoặc mỗi câu hoàn chỉnh một dòng. Bỏ nhãn giọng đọc thừa (W-Am, M-Cn).
    Văn bản đã có dòng thì giữ, chỉ bổ sung chỗ ngắt còn thiếu.
    """
    t = (text or "").replace("\r\n", "\n").replace("\r", "\n").replace("\\n", "\n")
    t = TAG_NOISE_RE.sub("", t)
    try:
        part = int(part)
    except (TypeError, ValueError):
        part = 0
    if part in (1, 2):
        t = re.sub(r"\s+(?=(?:\([A-D]\)|[A-D]\.)\s)", "\n", t)
        if part == 1:  # lời dẫn "Number 1. Look at the picture ... test book." riêng 1 dòng
            t = re.sub(r"(test\s?book\.)\s+", r"\1\n", t, flags=re.I)
        else:
            t = re.sub(r"^((?:Number\s+\w+|\d{1,2})\.)\s+", r"\1\n", t, flags=re.I)
    elif part in (3, 4):
        t = re.sub(r"\s+(?=(?:(?:Wo)?[Mm]an(?:\s*\d)?|Speaker(?:\s*\d)?|Narrator)\s*:)", "\n", t)
        t = re.sub(r"\s+(?=(?:Number\s+\d+|Questions?\s+\d+\s+(?:through|to|and)\s+\d+)\b)", "\n", t)
        lines = []
        for ln in t.split("\n"):
            sp = SPEAKER_RE.match(ln)
            if sp or LEAD_LINE_RE.match(ln):
                lines.append(ln.strip())
                continue
            lines.extend(_split_sentences(ln.strip()))
        t = "\n".join(lines)
    t = "\n".join(re.sub(r"[ \t]+", " ", ln).strip() for ln in t.split("\n"))
    return re.sub(r"\n{2,}", "\n", t).strip()


def hidden_ratio(punched: str) -> list[float]:
    """Tỉ lệ từ bị ẩn của từng câu (dùng để kiểm tra)."""
    res = []
    for line in punched.split("\n"):
        for sent in re.split(r"(?<=[.!?\]])\s+(?=[A-Z(\[])", line):
            words = [t for t in re.split(r"\s+", sent) if t and not LABEL_RE.match(t.strip("[]")) and WORD_RE.search(t)]
            if not words:
                continue
            hidden, inside = 0, False
            for t in words:
                if "[" in t:
                    inside = True
                if inside:
                    hidden += 1
                if "]" in t:
                    inside = False
            res.append(hidden / len(words))
    return res


if __name__ == "__main__":
    import sys
    sample = sys.argv[1] if len(sys.argv) > 1 else (
        "Hi, I'm here to pick up a cake for the Fraton company. Hmm, I don't see that name here. "
        "Maybe the cake was ordered under an individual's name.\n(A) She's eating in a picnic area.")
    print(punch_text(sample, seed="demo"))
    print(json.dumps([round(r, 2) for r in hidden_ratio(punch_text(sample, seed="demo"))]))
