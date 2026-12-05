#!/usr/bin/env python3
"""MỘT LỆNH DUY NHẤT để nạp đề Nghe mới / bộ Luyện tập theo Part lên web.

  py scripts/nap_de.py "<thư mục>"            # chuẩn bị + kiểm tra + đẩy (dừng lại nếu kiểm tra còn lỗi)
  py scripts/nap_de.py "<thư mục>" --dry-run  # chỉ chuẩn bị + kiểm tra, không upload / không ghi Supabase
  Thêm --force để vẫn đẩy khi kiểm tra còn lỗi (lỗi được liệt kê trong audit_report.txt).

Tự nhận 3 kiểu thư mục:
  1. LUYEN_TAP_TUNG_PART (có Part 1..4): dựng data.csv từ MP3 chọn lọc -> kiểm tra -> đẩy.
  2. Bộ đề có MP3 TÁCH SẴN + PDF gốc (vd "ETS 2026": Test 1..Test 10 chứa E26-T01-07.mp3, kèm *TRANSCRIPT*.pdf và
     LISTENING*.pdf): đọc sách đáp án/transcript (import_answer_book), cắt ảnh (crop_scanned_test_images), đọc lựa chọn
     Part 3–4 từ đề (ocr_part34_options), nhận giọng để soát (asr_segments, nếu có faster-whisper), dựng data.csv
     (build_split_test) -> kiểm tra -> đẩy. Bước nào đã có kết quả thì bỏ qua (chạy lại rất nhanh).
  3. Test/bộ đề đã có data.csv (kiểu OUTPUT_SPLIT\\ETS_2024_Test_01): kiểm tra -> đẩy.
Đề mới luôn ở trạng thái ẨN; vào Bảng điều khiển Giảng viên -> Quản lý đề Nghe để công khai.
"""
from __future__ import annotations

import argparse
import re
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from listening_common import CSV_NAME, configure_stdout, find_test_dirs, natural_key  # noqa: E402


def run(args: list[str], allow_fail: bool = False) -> int:
    print("\n$ py " + " ".join(f'"{a}"' if " " in a else a for a in args))
    code = subprocess.call([sys.executable] + args)
    if code and not allow_fail:
        sys.exit(f"Dừng: bước trên lỗi (mã {code}).")
    return code


def test_number(name: str) -> int | None:
    m = re.search(r"test\s*_?(\d+)", name, re.I)
    return int(m.group(1)) if m else None


def prepare_split_set(root: Path) -> None:
    tests = sorted([d for d in root.iterdir() if d.is_dir() and test_number(d.name) and list(d.glob("*.mp3"))],
                   key=lambda d: natural_key(d.name))
    pdfs = list(root.glob("*.pdf"))
    book_pdf = next((p for p in pdfs if re.search(r"transcript|answer|해설|giai", p.name, re.I)), None)
    test_pdf = next((p for p in pdfs if p is not book_pdf and re.search(r"listening|lis|lc|đề|de", p.name, re.I)), None)
    test_set = root.name
    print(f"Bộ đề MP3 tách sẵn: {test_set} – {len(tests)} Test; sách: {book_pdf and book_pdf.name}; đề: {test_pdf and test_pdf.name}")
    if not book_pdf:
        sys.exit("Không thấy file TRANSCRIPT/đáp án .pdf trong thư mục bộ đề.")
    book = root / "_book" / "book.json"
    if not book.exists():
        run([str(HERE / "import_answer_book.py"), "--pdf", str(book_pdf), "--out", str(root / "_book")])
    pattern = str(root / re.sub(r"\d+", "{n}", tests[0].name))
    if test_pdf and any(len(list((d / "images").glob("*.jpg"))) < 11 for d in tests):
        run([str(HERE / "crop_scanned_test_images.py"), "--pdf", str(test_pdf), "--tests", pattern, "--count", str(len(tests))],
            allow_fail=True)
    if test_pdf and any(not (d / "options.json").exists() or not (d / "questions_print.json").exists() for d in tests):
        run([str(HERE / "ocr_part34_options.py"), "--pdf", str(test_pdf), "--tests", pattern, "--count", str(len(tests))],
            allow_fail=True)
    asr = root / "_asr.json"
    if not asr.exists():
        try:
            import faster_whisper  # noqa: F401
            run([str(HERE / "asr_segments.py"), str(root), "--out", str(asr)], allow_fail=True)
        except ImportError:
            print("(Bỏ qua nhận giọng soát chéo: chưa cài faster-whisper)")
    for d in tests:
        cmd = [str(HERE / "build_split_test.py"), "--folder", str(d), "--book", str(book), "--test", str(test_number(d.name)),
               "--test-set", test_set]
        if asr.exists():
            cmd += ["--asr", str(asr)]
        run(cmd)


def main() -> int:
    configure_stdout()
    ap = argparse.ArgumentParser(description="Một lệnh nạp đề Nghe")
    ap.add_argument("path")
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--force", action="store_true", help="Vẫn đẩy khi kiểm tra còn lỗi")
    ap.add_argument("--env", help="Đường dẫn .env")
    args = ap.parse_args()
    root = Path(args.path).resolve()
    if not root.is_dir():
        sys.exit(f"Không thấy thư mục {root}")

    if all((root / f"Part {n}").is_dir() for n in range(1, 5)) or root.name.upper().startswith("LUYEN_TAP"):
        print("Kiểu: Luyện tập theo Part")
        run([str(HERE / "build_practice_part.py"), str(root)])
    elif list(root.glob("*.pdf")) and any(d.is_dir() and list(d.glob("*.mp3")) and not (d / CSV_NAME).exists()
                                           for d in root.iterdir()):
        print("Kiểu: bộ đề MP3 tách sẵn + PDF gốc")
        prepare_split_set(root)
    else:
        print("Kiểu: Test/bộ đề đã có data.csv")
    if not find_test_dirs(root):
        print("Chưa có data.csv nào để nạp.")
        return 0

    code = run([str(HERE / "audit_listening.py"), str(root)], allow_fail=True)
    if code and not args.force:
        print("\nKiểm tra còn LỖI (xem audit_report.txt). Sửa rồi chạy lại, hoặc thêm --force để vẫn đẩy.")
        return 1
    pub = [str(HERE / "publish_listening_set.py"), str(root)] + (["--env", args.env] if args.env else [])
    run(pub + ["--dry-run"] if args.dry_run else pub)
    if not args.dry_run:
        print("\nXong. Đề mới đang ẨN: vào Bảng điều khiển Giảng viên -> Quản lý đề Nghe để công khai.")
        print("Kiểm tra lại dữ liệu trên web: py scripts/audit_listening.py --db")
    return 0


if __name__ == "__main__":
    sys.exit(main())
