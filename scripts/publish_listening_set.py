#!/usr/bin/env python3
"""Đẩy 1 Test hoặc cả bộ đề Nghe lên Cloudflare R2 và nạp vào Supabase (bảng listening_segments).

Các bước (mỗi thư mục Test có data.csv):
  1. Khóa an toàn chi phí: tổng dung lượng .mp3 + images/ vượt --max-gb (mặc định 2 GB) -> dừng ngay.
  2. Upload .mp3 và images/ lên bucket R2 theo khóa <test_set>/<test_id>/<đường dẫn trong thư mục>.
     File đã có trên R2 (cùng dung lượng) được bỏ qua để tiết kiệm lượt ghi Class A.
  3. Gắn link công khai R2 vào cột audio_url / image_url của data.csv (bản gốc giữ ở data.csv.bak).
  4. Upsert toàn bộ segment vào Supabase. KHÔNG đụng tới is_published: đề mới mặc định ẩn,
     đề đã công khai vẫn giữ nguyên trạng thái. Giảng viên bật trong Bảng điều khiển -> Quản lý đề Nghe.

Cách dùng:
  python scripts/publish_listening_set.py "D:/ETS/ETS 2021/Test 01" --dry-run   # xem trước, không ghi gì
  python scripts/publish_listening_set.py "D:/ETS/ETS 2021/Test 01"
  python scripts/publish_listening_set.py "D:/ETS/ETS 2021"                      # cả bộ (mọi thư mục con có data.csv)
  Tùy chọn: --test-set "ETS 2021"  --test-id "Test 01"  --skip-upload  --skip-db  --max-gb 2

Cấu hình đọc từ .env (xem .env.example). Cần: pip install boto3
"""
from __future__ import annotations

import argparse
import json
import mimetypes
import re
import sys
import urllib.error
import urllib.request
from pathlib import Path
from urllib.parse import quote

sys.path.insert(0, str(Path(__file__).resolve().parent))
from dictation_holes import format_lines, punch_text  # noqa: E402
from listening_common import (  # noqa: E402
    CSV_NAME, configure_stdout, find_test_dirs, load_env, natural_key, parse_json_maybe,
    question_numbers_list, read_csv, row_part, sort_rows, to_int, write_csv,
)

REPO_ROOT = Path(__file__).resolve().parent.parent
AUDIO_EXTS = {".mp3"}
IMAGE_EXTS = {".png", ".jpg", ".jpeg", ".gif", ".webp"}
AUDIO_COLS = ["audio_url", "audio_filename", "audio_file", "audio_path", "audio", "mp3", "file_name", "filename"]
IMAGE_COLS = ["image_url", "image_file", "image_path", "image"]
UPSERT_COLS = ["program", "test_set", "test_id", "part", "segment_index", "question_numbers",
               "audio_url", "image_url", "questions", "dictation_text"]


# ---------------------------------------------------------------- tiện ích
def fmt_size(n: float) -> str:
    for unit in ("B", "KB", "MB", "GB"):
        if n < 1024 or unit == "GB":
            return f"{n:.1f} {unit}" if unit != "B" else f"{int(n)} B"
        n /= 1024
    return f"{n:.1f} GB"


def media_files(test_dir: Path) -> list[Path]:
    # bỏ thư mục phụ bắt đầu bằng "_" (_backup_part1, _backup_tail, _fixed…): không upload, không nhận nhầm audio
    files = [p for p in test_dir.rglob("*") if p.is_file() and p.suffix.lower() in AUDIO_EXTS
             and not any(x.startswith("_") for x in p.relative_to(test_dir).parts[:-1])]
    img_dir = test_dir / "images"
    if img_dir.is_dir():
        files += [p for p in img_dir.rglob("*") if p.is_file() and p.suffix.lower() in IMAGE_EXTS]
    return sorted(set(files), key=lambda p: natural_key(p.relative_to(test_dir).as_posix()))


def public_url(base: str, key: str, path: Path | None = None) -> str:
    url = f"{base.rstrip('/')}/{quote(key, safe='/')}"
    return f"{url}?v={file_version(path)}" if path is not None and path.is_file() else url


_VERSIONS: dict[Path, str] = {}


def file_version(path: Path) -> str:
    """8 ký tự md5 nội dung file: link đổi khi file được cắt lại/ghi đè -> trình duyệt không dùng bản cũ trong cache."""
    if path not in _VERSIONS:
        import hashlib
        _VERSIONS[path] = hashlib.md5(path.read_bytes()).hexdigest()[:8]
    return _VERSIONS[path]


FOLDER_RE = re.compile(r"(ETS|TOEIC|VSTEP)[\s_-]*(\d{4})[\s_-]*Test[\s_-]*(\d+)", re.I)
FILE_QNUM_RE = re.compile(r"P([1-4])_(\d{1,3})(?:_(\d{1,3}))?", re.I)


def names_from_folder(name: str) -> tuple[str, str] | None:
    """'ETS_2021_Test_01' -> ('ETS 2021', 'Test 01')."""
    m = FOLDER_RE.search(name)
    if not m:
        return None
    return f"{m.group(1).upper()} {m.group(2)}", f"Test {int(m.group(3)):02d}"


def fill_question_numbers(row: dict) -> None:
    """Bổ sung part / question_numbers (chỉ trong bộ nhớ) từ tên file 'P3_032_034.mp3' hoặc id."""
    if (row.get("question_numbers") or "").strip():
        return
    for col in ("audio_filename", "id", "audio_url", "audio_file"):
        m = FILE_QNUM_RE.search(row.get(col) or "")
        if m:
            a, b = int(m.group(2)), m.group(3)
            row["question_numbers"] = f"{a}-{int(b)}" if b else str(a)
            if not (row.get("part") or "").strip():
                row["part"] = m.group(1)
            return


def guess_image(row: dict, index: "FileIndex") -> str | None:
    """Ảnh do extract_test_images.py tạo: images/part1_q01.* hoặc images/graphic_q62-64.*"""
    nums = question_numbers_list(row.get("question_numbers"))
    if not nums:
        return None
    stems = [f"part1_q{nums[0]:02d}"] if row_part(row) == 1 else [f"graphic_q{nums[0]}-{nums[-1]}", f"graphic_q{nums[0]}"]
    for stem in stems:
        hits = [k for k in index.rel if k.lower().startswith("images/") and k.rsplit("/", 1)[-1].rsplit(".", 1)[0].lower() == stem]
        if len(hits) == 1:
            return hits[0]
    return None


def first_value(rows: list[dict], col: str) -> str:
    for r in rows:
        v = (r.get(col) or "").strip()
        if v:
            return v
    return ""


# ---------------------------------------------------------------- ghép file <-> dòng CSV
class FileIndex:
    def __init__(self, test_dir: Path, files: list[Path]):
        self.rel = {p.relative_to(test_dir).as_posix(): p for p in files}
        self.by_lower = {k.lower(): k for k in self.rel}
        self.by_name: dict[str, list[str]] = {}
        self.by_stem: dict[str, list[str]] = {}
        for k in self.rel:
            name = k.rsplit("/", 1)[-1].lower()
            self.by_name.setdefault(name, []).append(k)
            self.by_stem.setdefault(name.rsplit(".", 1)[0], []).append(k)

    def resolve(self, value: str, public_base: str) -> str | None:
        """Trả về đường dẫn tương đối của file cục bộ khớp với giá trị trong CSV (hoặc None)."""
        v = (value or "").strip().replace("\\", "/")
        if not v:
            return None
        if v.lower().startswith("http"):
            if public_base and v.startswith(public_base.rstrip("/")):
                return None  # đã là link R2
            v = v.split("?", 1)[0]
        v = v.lstrip("./")
        if v.lower() in self.by_lower:
            return self.by_lower[v.lower()]
        name = v.rsplit("/", 1)[-1].lower()
        for table, key in ((self.by_name, name), (self.by_stem, name.rsplit(".", 1)[0])):
            hits = table.get(key, [])
            if len(hits) == 1:
                return hits[0]
        return None


def guess_audio_by_number(row: dict, audio_keys: list[str]) -> str | None:
    nums = question_numbers_list(row.get("question_numbers"))
    if not nums:
        return None
    first, last = nums[0], nums[-1]
    hits = []
    for k in audio_keys:
        stem = k.rsplit("/", 1)[-1].rsplit(".", 1)[0]
        ints = [int(t) for t in re.findall(r"\d+", stem)]
        if len(nums) > 1 and any(ints[i] == first and ints[i + 1] == last for i in range(len(ints) - 1)):
            hits.append(k)
        elif len(nums) == 1 and ints and ints[-1] == first:
            hits.append(k)
    return hits[0] if len(hits) == 1 else None


# ---------------------------------------------------------------- câu hỏi -> jsonb
OPTION_SPLIT = re.compile(r"\(\s*([A-D])\s*\)\s*|(?:^|\s)([A-D])[.)]\s+")


def parse_options_text(text: str) -> tuple[str, dict]:
    """'What ...? (A) one (B) two (C) three (D) four' -> ('What ...?', {'A': 'one', ...})."""
    if not text:
        return "", {}
    marks = list(OPTION_SPLIT.finditer(text))
    letters = [(m.group(1) or m.group(2)) for m in marks]
    if len(marks) < 2 or letters != sorted(letters) or letters[0] != "A":
        return text.strip(), {}
    stem = text[:marks[0].start()].strip()
    opts = {}
    for i, m in enumerate(marks):
        end = marks[i + 1].start() if i + 1 < len(marks) else len(text)
        opts[letters[i]] = text[m.end():end].strip(" \n|;")
    return stem, opts


def options_from_columns(row: dict, k: int) -> dict:
    opts = {}
    for L in "ABCD":
        for col in (f"option_{k}_{L.lower()}", f"option_{k}_{L}", f"option_{k}{L.lower()}", f"q{k}_{L.lower()}", f"q{k}_option_{L.lower()}"):
            if (row.get(col) or "").strip():
                opts[L] = row[col].strip()
                break
    if opts:
        return opts
    for col in (f"options_{k}", f"choices_{k}"):
        raw = (row.get(col) or "").strip()
        if not raw:
            continue
        data = parse_json_maybe(raw)
        if isinstance(data, dict):
            return {str(a).upper()[:1]: str(b) for a, b in data.items() if str(a).upper()[:1] in "ABCD"}
        if isinstance(data, list):
            return {"ABCD"[i]: str(v) for i, v in enumerate(data[:4])}
        _, parsed = parse_options_text(raw.replace("|", " ").replace("\n", " "))
        if parsed:
            return parsed
    return {}


def build_questions(row: dict) -> list[dict]:
    data = parse_json_maybe(row.get("questions") or "")
    if isinstance(data, list):
        return data
    nums = question_numbers_list(row.get("question_numbers"))
    if row_part(row) in (1, 2):
        # Part 1–2: lựa chọn chỉ có trong audio. Không đưa chữ lên màn hình để khỏi lộ transcript.
        answer = (row.get("answer_1") or "").strip().upper()[:1]
        if answer not in ("A", "B", "C", "D"):
            return []
        return [{"number": nums[0] if nums else 1, "question": "", "answer": answer}]
    out = []
    for k in (1, 2, 3):
        answer = (row.get(f"answer_{k}") or "").strip().upper()[:1]
        if answer not in ("A", "B", "C", "D"):
            continue
        text = (row.get(f"question_{k}") or "").strip()
        opts = options_from_columns(row, k)
        if not opts:
            text, opts = parse_options_text(text)
        number = nums[k - 1] if len(nums) >= k else (nums[0] + k - 1 if nums else k)
        q = {"number": number, "question": text, "answer": answer}
        if opts:
            q["options"] = opts
        expl = (row.get(f"explanation_{k}") or "").strip()
        if expl:
            q["explanation"] = expl
        out.append(q)
    return out


def strip_next_lead(text: str, qn: str) -> str:
    """Bỏ lời dẫn câu KẾ TIẾP Whisper ghi dính ở đuôi ("…out of a tunnel number Number 4.", "…stacked, Number")."""
    nums = [int(x) for x in re.findall(r"\d+", qn)]
    if not nums:
        return text
    nxt = nums[-1] + 1
    t = re.sub(rf"[\s,.]*(?:\bnumber\s+)?\b(?:number|questions?)\s+(?:{nxt}|{NUM_WORD.get(nxt, '@@')})\b[^\n]{{0,80}}$", ".",
               text.rstrip(), flags=re.I)
    t = re.sub(r"[\s,]*\bnumber[.,]?$", ".", t, flags=re.I)
    return re.sub(r"\.\.$", ".", t)


NUM_WORD = {i: w for i, w in enumerate("zero one two three four five six seven eight nine ten eleven twelve".split())}


def dictation_for(row: dict, part: int, transcripts: dict, keep_holes: bool, seed: str) -> str | None:
    """transcript.json (nếu có câu này) > cột dictation_text. Ngắt dòng theo Part rồi đục lỗ (trừ --keep-holes)."""
    raw = transcripts.get((row.get("question_numbers") or "").strip())
    raw = raw if isinstance(raw, str) and raw.strip() else (row.get("dictation_text") or "")
    raw = strip_next_lead(raw, row.get("question_numbers") or "")
    text = format_lines(raw, part)
    if not text:
        return None
    return text if keep_holes else (punch_text(text, seed=seed) or None)


def apply_question_fix(q: dict, qfix: dict) -> None:
    """questions_fix.json {"96": {"question": "...", "options": {"A": ...}}}: ghi đè phần có trong file."""
    fx = qfix.get(str(q.get("number")))
    if not isinstance(fx, dict):
        return
    if str(fx.get("question") or "").strip():
        q["question"] = fx["question"].strip()
    o = fx.get("options")
    if isinstance(o, dict) and sorted(o) == ["A", "B", "C", "D"]:
        q["options"] = {k: str(v).strip() for k, v in o.items()}


def load_json_file(path: Path) -> dict:
    if not path.exists():
        return {}
    try:
        data = json.loads(path.read_text(encoding="utf-8-sig"))
        return data if isinstance(data, dict) else {}
    except ValueError:
        print(f"  ! {path.name} không đọc được (JSON lỗi), bỏ qua.")
        return {}


# ---------------------------------------------------------------- R2 + Supabase
def r2_client(env: dict):
    try:
        import boto3
        from botocore.config import Config
    except ImportError:
        sys.exit("Thiếu boto3. Cài bằng: pip install boto3")
    endpoint = env.get("R2_ENDPOINT") or f"https://{env['R2_ACCOUNT_ID']}.r2.cloudflarestorage.com"
    return boto3.client(
        "s3", endpoint_url=endpoint, region_name="auto",
        aws_access_key_id=env["R2_ACCESS_KEY_ID"], aws_secret_access_key=env["R2_SECRET_ACCESS_KEY"],
        config=Config(signature_version="s3v4", retries={"max_attempts": 5, "mode": "standard"}),
    )


def r2_existing(client, bucket: str, prefix: str) -> dict[str, int]:
    found, token = {}, None
    while True:  # 1 lượt list = 1 thao tác Class A cho tối đa 1000 file
        kw = {"Bucket": bucket, "Prefix": prefix, "MaxKeys": 1000}
        if token:
            kw["ContinuationToken"] = token
        res = client.list_objects_v2(**kw)
        for obj in res.get("Contents", []):
            found[obj["Key"]] = obj["Size"]
        if not res.get("IsTruncated"):
            return found
        token = res.get("NextContinuationToken")


def supabase_upsert(env: dict, rows: list[dict]) -> None:
    url = env["SUPABASE_URL"].rstrip("/") + "/rest/v1/listening_segments?on_conflict=program,test_set,test_id,part,segment_index"
    key = env["SUPABASE_SERVICE_ROLE_KEY"]
    # PostgREST cần mọi dòng trong 1 lần gửi có cùng bộ cột -> gom theo bộ cột
    groups: dict[tuple, list[dict]] = {}
    for r in rows:
        groups.setdefault(tuple(sorted(r)), []).append(r)
    chunks = [g[i:i + 200] for g in groups.values() for i in range(0, len(g), 200)]
    for chunk in chunks:
        req = urllib.request.Request(url, data=json.dumps(chunk, ensure_ascii=False).encode("utf-8"), method="POST", headers={
            "apikey": key, "Authorization": f"Bearer {key}", "Content-Type": "application/json",
            "Prefer": "resolution=merge-duplicates,return=minimal",
        })
        try:
            with urllib.request.urlopen(req, timeout=60) as res:
                res.read()
        except urllib.error.HTTPError as e:
            body = e.read().decode("utf-8", "ignore")
            hint = ""
            if "listening_segments" in body and ("does not exist" in body or "schema cache" in body):
                hint = "\n  -> Chưa có bảng listening_segments. Chạy file supabase/migrations/20261206_listening_segments_progress.sql trước."
            sys.exit(f"Lỗi Supabase {e.code}: {body[:500]}{hint}")


# ---------------------------------------------------------------- chính
def main() -> int:
    configure_stdout()
    ap = argparse.ArgumentParser(description="Đẩy MP3 + ảnh lên R2 và nạp data.csv vào Supabase (listening_segments)")
    ap.add_argument("path", help="Thư mục 1 Test (có data.csv) hoặc thư mục bộ đề chứa nhiều Test")
    ap.add_argument("--test-set", help="Tên bộ đề, vd 'ETS 2021' (mặc định: cột test_set trong CSV hoặc tên thư mục cha)")
    ap.add_argument("--test-id", help="Tên Test, vd 'Test 01' (chỉ khi đẩy 1 Test; mặc định: cột test_id hoặc tên thư mục)")
    ap.add_argument("--program", default="toeic", help="Chương trình (mặc định toeic)")
    ap.add_argument("--max-gb", type=float, default=2.0, help="Khóa an toàn: dừng nếu tổng dung lượng vượt N GB (mặc định 2)")
    ap.add_argument("--env", help="Đường dẫn file .env (mặc định: .env ở thư mục hiện tại hoặc gốc repo)")
    ap.add_argument("--skip-upload", action="store_true", help="Không upload R2 (chỉ cập nhật CSV/Supabase)")
    ap.add_argument("--skip-db", action="store_true", help="Không ghi Supabase")
    ap.add_argument("--dry-run", action="store_true", help="Chỉ in kế hoạch, không upload / không ghi CSV / không ghi Supabase")
    ap.add_argument("--keep-holes", action="store_true", help="Giữ nguyên ô trống [..] trong data.csv, không đục lỗ lại 50–65%%")
    args = ap.parse_args()

    root = Path(args.path).resolve()
    tests = find_test_dirs(root)
    if not tests:
        print(f"Không tìm thấy {CSV_NAME} trong {root}")
        return 1
    if args.test_id and len(tests) > 1:
        print("--test-id chỉ dùng khi đẩy 1 Test.")
        return 1

    # 1) Khóa an toàn dung lượng (tính trước khi làm bất cứ điều gì)
    plan = {t: media_files(t) for t in tests}
    total = sum(p.stat().st_size for files in plan.values() for p in files)
    limit = args.max_gb * 1024 ** 3
    print(f"Tìm thấy {len(tests)} Test, {sum(len(f) for f in plan.values())} file media, tổng {fmt_size(total)}.")
    if total > limit:
        print(f"DỪNG: tổng dung lượng {fmt_size(total)} vượt khóa an toàn {args.max_gb:g} GB (bảo vệ gói miễn phí R2).")
        print("Hãy đẩy từng Test một, hoặc tăng --max-gb nếu chắc chắn.")
        return 2

    env = load_env([Path(args.env)] if args.env else [Path.cwd() / ".env", REPO_ROOT / ".env"])
    base_url = env.get("R2_PUBLIC_URL", "").rstrip("/")
    bucket = env.get("R2_BUCKET_NAME", "")
    need = ["R2_PUBLIC_URL"]
    if not args.skip_upload:
        need += ["R2_ACCOUNT_ID", "R2_BUCKET_NAME", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY"]
    if not args.skip_db:
        need += ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"]
    missing = [k for k in need if not env.get(k)]
    if missing and not args.dry_run:
        print("Thiếu cấu hình trong .env: " + ", ".join(missing) + "  (xem .env.example)")
        return 1
    if not base_url:
        base_url = "https://<R2_PUBLIC_URL>"

    client = None if (args.dry_run or args.skip_upload) else r2_client(env)
    all_db_rows: list[dict] = []
    uploaded = skipped = 0

    for test_dir in tests:
        fieldnames, rows, delim = read_csv(test_dir / CSV_NAME)
        for row in rows:
            fill_question_numbers(row)
        from_folder = names_from_folder(test_dir.name)
        test_set = args.test_set or first_value(rows, "test_set") or (from_folder[0] if from_folder else test_dir.parent.name)
        test_id = args.test_id or first_value(rows, "test_id") or (from_folder[1] if from_folder else test_dir.name)
        prefix = f"{test_set}/{test_id}/"
        files = plan[test_dir]
        extra_opts = load_json_file(test_dir / "options.json")   # lựa chọn (A)–(D) Part 3–4 đọc từ đề PDF
        notes = load_json_file(test_dir / "notes.json")           # transcript_vi + vocab_notes
        transcripts = load_json_file(test_dir / "transcript.json")  # transcript sạch thay cho dictation_text của CSV
        answers = {str(k): str(v).strip().upper()[:1] for k, v in load_json_file(test_dir / "answers.json").items()}
        qfix = load_json_file(test_dir / "questions_fix.json")  # câu hỏi/lựa chọn đọc tay từ đề in (ghi đè)
        print(f"\n=== {test_set} / {test_id}  ({test_dir}) ===")
        print(f"  {len(rows)} dòng CSV · {len(files)} file media · khóa R2: {prefix}")

        # 2) Upload R2
        rel_keys = {p.relative_to(test_dir).as_posix(): p for p in files}
        if client:
            existing = r2_existing(client, bucket, prefix)
            for rel, p in rel_keys.items():
                key = prefix + rel
                size = p.stat().st_size
                if existing.get(key) == size:
                    skipped += 1
                    continue
                ctype = mimetypes.guess_type(p.name)[0] or ("audio/mpeg" if p.suffix.lower() == ".mp3" else "application/octet-stream")
                client.upload_file(str(p), bucket, key, ExtraArgs={"ContentType": ctype, "CacheControl": "public, max-age=604800"})
                uploaded += 1
                print(f"  ↑ {key} ({fmt_size(size)})")
        elif args.dry_run and not args.skip_upload:
            print(f"  (dry-run) Sẽ upload tối đa {len(rel_keys)} file (bỏ qua file đã có trên R2).")

        # 3) Gắn link công khai vào CSV
        index = FileIndex(test_dir, files)
        audio_keys = [k for k in index.rel if k.lower().endswith(".mp3")]
        ordered = sort_rows(rows)
        for col in ("audio_url", "image_url"):
            if col not in fieldnames:
                fieldnames.append(col)
        unresolved = []
        for row in ordered:
            rel = next((index.resolve(row.get(c, ""), base_url) for c in AUDIO_COLS if index.resolve(row.get(c, ""), base_url)), None)
            rel = rel or guess_audio_by_number(row, audio_keys)
            if rel:
                row["audio_url"] = public_url(base_url, prefix + rel, index.rel[rel])
            elif not (row.get("audio_url") or "").startswith("http"):
                unresolved.append(row)
            img = next((index.resolve(row.get(c, ""), base_url) for c in IMAGE_COLS if index.resolve(row.get(c, ""), base_url)), None)
            img = img or (guess_image(row, index) if not (row.get("image_url") or "").startswith("http") else None)
            if img:
                row["image_url"] = public_url(base_url, prefix + img, index.rel[img])
        if unresolved and len(audio_keys) == len(ordered):
            print(f"  ! {len(unresolved)} dòng không khớp được tên file mp3 -> ghép theo thứ tự (số file = số dòng).")
            for row, rel in zip(ordered, sorted(audio_keys, key=natural_key)):
                if row in unresolved:
                    row["audio_url"] = public_url(base_url, prefix + rel, index.rel[rel])
            unresolved = []
        if unresolved:
            nums = ", ".join(str(r.get("question_numbers") or r.get("segment_index")) for r in unresolved[:10])
            print(f"  ! {len(unresolved)} dòng chưa có audio (câu {nums}...). Kiểm tra cột audio_url/tên file mp3.")
        sample = ordered[0] if ordered else {}
        print(f"  Ví dụ: câu {sample.get('question_numbers')} -> {sample.get('audio_url') or '(trống)'}")

        if not args.dry_run:
            write_csv(test_dir / CSV_NAME, fieldnames, rows, delim)
            print(f"  Đã cập nhật audio_url / image_url trong {CSV_NAME} (bản gốc: {CSV_NAME}.bak).")

        # 4) Chuẩn bị dòng Supabase
        seg_counter: dict[int, int] = {}
        start = len(all_db_rows)
        for row in ordered:
            part = row_part(row)
            if part not in (1, 2, 3, 4):
                continue
            seg_counter[part] = seg_counter.get(part, 0) + 1
            if answers:  # answers.json (đáp án đọc từ sách) bù cho cột answer_k còn trống
                for k, num in enumerate(question_numbers_list(row.get("question_numbers"))[:3], 1):
                    if not (row.get(f"answer_{k}") or "").strip() and answers.get(str(num)) in ("A", "B", "C", "D"):
                        row[f"answer_{k}"] = answers[str(num)]
            questions = build_questions(row)
            for q in questions:
                o = extra_opts.get(str(q.get("number")))
                if not q.get("options") and isinstance(o, dict) and sorted(o) == ["A", "B", "C", "D"]:
                    q["options"] = o
                apply_question_fix(q, qfix)
            audio = (row.get("audio_url") or "").strip()
            image = (row.get("image_url") or "").strip()
            all_db_rows.append({
                "program": (row.get("program") or args.program or "toeic").strip().lower(),
                "test_set": test_set,
                "test_id": test_id,
                "part": part,
                "segment_index": to_int(row.get("segment_index"), seg_counter[part]),
                "question_numbers": (row.get("question_numbers") or "").strip() or None,
                "audio_url": audio if audio.startswith("http") else None,
                "image_url": image if image.startswith("http") else None,
                "questions": questions,
                "dictation_text": dictation_for(row, part, transcripts, args.keep_holes, f"{test_set}|{test_id}|{row.get('question_numbers')}"),
            })
            # Chỉ gửi cột dịch/giải thích khi đã có, để không ghi đè dữ liệu cũ bằng giá trị rỗng
            note = notes.get((row.get("question_numbers") or "").strip())
            if isinstance(note, dict):
                if note.get("transcript_vi"):
                    all_db_rows[-1]["transcript_vi"] = note["transcript_vi"]
                if isinstance(note.get("vocab_notes"), list):
                    all_db_rows[-1]["vocab_notes"] = note["vocab_notes"]
        no_q = sum(1 for r in all_db_rows[start:] if not r["questions"])
        p34 = [q for r in all_db_rows[start:] if r["part"] > 2 for q in r["questions"]]
        if p34:
            n_opt = sum(1 for q in p34 if q.get("options"))
            print(f"  Part 3–4: {n_opt}/{len(p34)} câu có nội dung lựa chọn (A)–(D).")
        n_notes = sum(1 for r in all_db_rows[start:] if "transcript_vi" in r or "vocab_notes" in r)
        if n_notes:
            print(f"  {n_notes} segment có bản dịch / giải thích từ khóa.")
        imgs = sum(1 for r in all_db_rows[start:] if r["image_url"])
        print(f"  {len(all_db_rows) - start} segment, {imgs} segment có ảnh.")
        if no_q:
            print(f"  ! {no_q} segment chưa có đáp án (answer_1..3 trống).")

    if client:
        print(f"\nR2: đã upload {uploaded} file, bỏ qua {skipped} file đã có.")

    if args.dry_run:
        print(f"\n(dry-run) Sẽ upsert {len(all_db_rows)} segment vào listening_segments. Ví dụ 1 dòng:")
        if all_db_rows:
            print(json.dumps(all_db_rows[0], ensure_ascii=False, indent=2)[:1500])
        return 0
    if args.skip_db:
        print("Bỏ qua bước Supabase (--skip-db).")
        return 0
    supabase_upsert(env, all_db_rows)
    print(f"Supabase: đã upsert {len(all_db_rows)} segment vào listening_segments (đề mới đang ẨN, vào Quản lý đề Nghe để công khai).")
    return 0


if __name__ == "__main__":
    sys.exit(main())
