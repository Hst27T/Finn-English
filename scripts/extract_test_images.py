#!/usr/bin/env python3
"""Tách HÌNH ẢNH từ file đề gốc (.pdf / .docx) ra thư mục images/ của từng Test và gán vào data.csv.

CHỈ LẤY ẢNH. Không chạy Whisper, không trích lại text/câu hỏi (đã có sẵn trong data.csv).

Quy tắc gán:
  * 6 ảnh đầu tiên (theo thứ tự xuất hiện trong đề) -> Part 1, câu 1–6  -> images/part1_q01.png ...
  * Các ảnh tiếp theo -> lần lượt cho các đoạn Part 3/4 có câu hỏi chứa "Look at the graphic"
    -> images/graphic_q62-64.png ...
  * Cột image_url được ghi đường dẫn tương đối (images/...). Script publish_listening_set.py sẽ
    đổi thành link công khai R2 khi đẩy lên.

Cách dùng:
  python scripts/extract_test_images.py "D:/ETS/ETS 2021/Test 01"            # 1 Test
  python scripts/extract_test_images.py "D:/ETS/ETS 2021"                    # cả bộ đề (mọi thư mục con có data.csv)
  python scripts/extract_test_images.py "D:/ETS/ETS 2021/Test 01" --source "D:/goc/Test1.pdf"
  Thêm --dry-run để chỉ xem kết quả, không ghi file.

Cần: pip install PyMuPDF   (đọc PDF và đo kích thước ảnh)
"""
from __future__ import annotations

import argparse
import re
import sys
import zipfile
from pathlib import Path
from xml.etree import ElementTree as ET

sys.path.insert(0, str(Path(__file__).resolve().parent))
from listening_common import (  # noqa: E402
    CSV_NAME, configure_stdout, find_test_dirs, needs_graphic, question_numbers_list,
    read_csv, row_part, sort_rows, write_csv,
)

WEB_EXTS = {"png", "jpg", "jpeg", "gif", "webp"}
SKIP_NAME = re.compile(r"(answer|key|transcript|script|dap[\s_-]*an|đáp\s*án|giai|giải)", re.I)

try:
    import pymupdf as fitz  # PyMuPDF >= 1.24
except ImportError:
    try:
        import fitz  # PyMuPDF bản cũ
    except ImportError:
        fitz = None


def pick_source(test_dir: Path) -> Path | None:
    cands = [p for p in test_dir.iterdir()
             if p.is_file() and p.suffix.lower() in (".pdf", ".docx") and not p.name.startswith("~$")]
    preferred = [p for p in cands if not SKIP_NAME.search(p.stem)] or cands
    if not preferred:
        return None
    # Ưu tiên file lớn nhất (thường là đề đầy đủ có ảnh)
    return max(preferred, key=lambda p: p.stat().st_size)


def image_size(data: bytes) -> tuple[int, int]:
    if fitz is None:
        return (0, 0)
    try:
        pix = fitz.Pixmap(data)
        return (pix.width, pix.height)
    except Exception:  # noqa: BLE001
        return (0, 0)


def to_web_image(data: bytes, ext: str) -> tuple[bytes, str]:
    ext = (ext or "png").lower().replace("jpeg", "jpg")
    if ext in WEB_EXTS:
        return data, ext
    if fitz is None:
        return data, ext
    pix = fitz.Pixmap(data)
    if pix.alpha or pix.n > 3:
        pix = fitz.Pixmap(fitz.csRGB, pix)
    return pix.tobytes("png"), "png"


def images_from_pdf(path: Path) -> list[dict]:
    if fitz is None:
        sys.exit("Thiếu PyMuPDF. Cài bằng: pip install PyMuPDF")
    doc = fitz.open(path)
    out, seen = [], set()
    for page_no, page in enumerate(doc):
        items = []
        for img in page.get_images(full=True):
            xref = img[0]
            if xref in seen:
                continue
            rects = page.get_image_rects(xref) or [fitz.Rect(0, 0, 0, 0)]
            items.append((rects[0].y0, rects[0].x0, xref))
        for _, _, xref in sorted(items):
            seen.add(xref)
            info = doc.extract_image(xref)
            if not info or not info.get("image"):
                continue
            out.append({"data": info["image"], "ext": info.get("ext", "png"),
                        "w": info.get("width", 0), "h": info.get("height", 0), "where": f"trang {page_no + 1}"})
    return out


def images_from_docx(path: Path) -> list[dict]:
    ns_rel = "{http://schemas.openxmlformats.org/package/2006/relationships}"
    with zipfile.ZipFile(path) as z:
        rels = {}
        if "word/_rels/document.xml.rels" in z.namelist():
            root = ET.fromstring(z.read("word/_rels/document.xml.rels"))
            for r in root.iter(f"{ns_rel}Relationship"):
                if r.get("Type", "").endswith("/image"):
                    rels[r.get("Id")] = r.get("Target")
        xml = z.read("word/document.xml").decode("utf-8", "ignore")
        order = re.findall(r'r:(?:embed|id)="(rId\d+)"', xml)
        out, seen = [], set()
        for rid in order:
            target = rels.get(rid)
            if not target or target in seen:
                continue
            seen.add(target)
            name = target.lstrip("/")
            name = name if name.startswith("word/") else f"word/{name}"
            if name not in z.namelist():
                continue
            data = z.read(name)
            w, h = image_size(data)
            out.append({"data": data, "ext": Path(name).suffix.lstrip(".") or "png", "w": w, "h": h, "where": name})
        return out


def main() -> int:
    configure_stdout()
    ap = argparse.ArgumentParser(description="Tách ảnh từ đề gốc (.pdf/.docx) vào images/ và gán image_url trong data.csv")
    ap.add_argument("path", help="Thư mục 1 Test (có data.csv) hoặc thư mục bộ đề chứa nhiều Test")
    ap.add_argument("--source", help="File đề gốc .pdf/.docx (chỉ dùng khi xử lý 1 Test)")
    ap.add_argument("--min-px", type=int, default=120, help="Bỏ ảnh nhỏ hơn N pixel mỗi chiều (logo, icon). Mặc định 120")
    ap.add_argument("--min-bytes", type=int, default=3000, help="Bỏ ảnh nhỏ hơn N byte. Mặc định 3000")
    ap.add_argument("--force", action="store_true", help="Ghi đè image_url đã có sẵn trong data.csv")
    ap.add_argument("--dry-run", action="store_true", help="Chỉ in kết quả, không ghi ảnh / data.csv")
    args = ap.parse_args()

    tests = find_test_dirs(Path(args.path))
    if not tests:
        print(f"Không tìm thấy {CSV_NAME} trong {args.path}")
        return 1
    if args.source and len(tests) > 1:
        print("--source chỉ dùng được khi xử lý 1 Test.")
        return 1

    for test_dir in tests:
        print(f"\n=== {test_dir} ===")
        src = Path(args.source) if args.source else pick_source(test_dir)
        if not src or not src.is_file():
            print("  ! Không tìm thấy file đề gốc .pdf/.docx trong thư mục. Dùng --source để chỉ định. Bỏ qua.")
            continue
        print(f"  Đề gốc: {src.name}")
        raw = images_from_pdf(src) if src.suffix.lower() == ".pdf" else images_from_docx(src)
        imgs = [im for im in raw
                if len(im["data"]) >= args.min_bytes and (im["w"] == 0 or (im["w"] >= args.min_px and im["h"] >= args.min_px))]
        print(f"  Tìm thấy {len(raw)} ảnh, giữ {len(imgs)} ảnh sau khi lọc logo/icon nhỏ.")

        fieldnames, rows, delim = read_csv(test_dir / CSV_NAME)
        if "image_url" not in fieldnames:
            fieldnames.append("image_url")
        ordered = sort_rows(rows)
        part1 = [r for r in ordered if row_part(r) == 1][:6]
        graphics = [r for r in ordered if needs_graphic(r)]
        need = len(part1) + len(graphics)
        print(f"  Cần {need} ảnh: {len(part1)} ảnh Part 1 + {len(graphics)} đoạn 'Look at the graphic'.")
        if len(imgs) < need:
            print(f"  ! Thiếu ảnh ({len(imgs)}/{need}). Các đoạn cuối sẽ chưa có ảnh — kiểm tra lại đề gốc.")
        elif len(imgs) > need:
            print(f"  ! Dư {len(imgs) - need} ảnh (có thể là ảnh trang bìa/hướng dẫn). Chỉ dùng {need} ảnh đầu tiên.")
        if raw and len(raw) >= 10 and all(im["w"] > 1200 and im["h"] > 1500 for im in raw[:5]):
            print("  ! Có vẻ đề là bản scan (mỗi trang là 1 ảnh lớn). Hãy kiểm tra kết quả bằng mắt trước khi đẩy lên.")

        targets = [(r, "part1_q{:02d}".format((question_numbers_list(r.get("question_numbers")) or [i + 1])[0]))
                   for i, r in enumerate(part1)]
        targets += [(r, "graphic_q" + re.sub(r"[^0-9-]+", "", str(r.get("question_numbers") or r.get("segment_index") or "x")))
                    for r in graphics]

        out_dir = test_dir / "images"
        assigned = 0
        for (row, stem), im in zip(targets, imgs):
            if row.get("image_url") and not args.force:
                print(f"  - Giữ nguyên image_url có sẵn cho câu {row.get('question_numbers')}")
                continue
            data, ext = to_web_image(im["data"], im["ext"])
            rel = f"images/{stem}.{ext}"
            print(f"  + {rel}  <- {im['where']} ({im['w']}x{im['h']})")
            if not args.dry_run:
                out_dir.mkdir(exist_ok=True)
                (test_dir / rel).write_bytes(data)
            row["image_url"] = rel
            assigned += 1

        if args.dry_run:
            print(f"  (dry-run) Sẽ gán {assigned} ảnh. Chưa ghi gì.")
        elif assigned:
            write_csv(test_dir / CSV_NAME, fieldnames, rows, delim)
            print(f"  Đã lưu {assigned} ảnh vào images/ và cập nhật {CSV_NAME} (bản gốc: {CSV_NAME}.bak).")
        else:
            print("  Không có thay đổi.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
