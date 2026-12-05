#!/usr/bin/env python3
"""Xóa toàn bộ file của 1 bộ đề trên Cloudflare R2, CHỈ trong đúng thư mục "<test_set>/".

Mặc định chỉ xem trước (liệt kê số file, dung lượng, vài file mẫu). Muốn xóa thật phải thêm
--yes --confirm "<test_set>" (gõ lại đúng tên bộ đề). Không khôi phục được.

  py scripts/delete_r2_prefix.py --test-set "ETS 2021"                                # xem trước
  py scripts/delete_r2_prefix.py --test-set "ETS 2021" --yes --confirm "ETS 2021"     # xóa thật

Khóa an toàn: từ chối nếu tên bộ đề rỗng / có "/" / thuộc danh sách --protect (mặc định ETS 2023, ETS 2024,
ETS 2026); mọi khóa sẽ xóa đều được kiểm tra bắt đầu bằng đúng "<test_set>/".
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from listening_common import configure_stdout, load_env  # noqa: E402
from publish_listening_set import REPO_ROOT, fmt_size, r2_client, r2_existing  # noqa: E402

DEFAULT_PROTECT = ["ETS 2023", "ETS 2024", "ETS 2026", "Luyện tập theo Part"]


def main() -> int:
    configure_stdout()
    ap = argparse.ArgumentParser(description="Xóa thư mục <test_set>/ trên R2 (mặc định chỉ xem trước)")
    ap.add_argument("--test-set", required=True, help='Tên bộ đề = thư mục gốc trên R2, vd "ETS 2021"')
    ap.add_argument("--yes", action="store_true", help="Xóa thật (thiếu cờ này thì chỉ xem trước)")
    ap.add_argument("--confirm", default="", help="Gõ lại đúng tên bộ đề để xác nhận khi xóa thật")
    ap.add_argument("--protect", nargs="*", default=DEFAULT_PROTECT, help="Các bộ đề không bao giờ được xóa")
    ap.add_argument("--env", help="Đường dẫn file .env")
    args = ap.parse_args()

    name = args.test_set.strip()
    if not name or "/" in name or "\\" in name or name in (".", ".."):
        print("Tên bộ đề không hợp lệ.")
        return 1
    if any(name.lower() == p.lower() or name.lower().startswith(p.lower()) for p in args.protect):
        print(f'TỪ CHỐI: "{name}" nằm trong danh sách bảo vệ ({", ".join(args.protect)}).')
        return 1
    prefix = name + "/"
    env = load_env([Path(args.env)] if args.env else [Path.cwd() / ".env", REPO_ROOT / ".env"])
    missing = [k for k in ("R2_ACCOUNT_ID", "R2_BUCKET_NAME", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY") if not env.get(k)]
    if missing:
        print("Thiếu cấu hình trong .env: " + ", ".join(missing))
        return 1
    client, bucket = r2_client(env), env["R2_BUCKET_NAME"]
    found = r2_existing(client, bucket, prefix)
    keys = sorted(k for k in found if k.startswith(prefix))
    assert len(keys) == len(found), "Có khóa nằm ngoài prefix, dừng."
    tests = sorted({k[len(prefix):].split("/", 1)[0] for k in keys})
    print(f'Bucket "{bucket}", prefix "{prefix}": {len(keys)} file, {fmt_size(sum(found.values()))}')
    print("  Thư mục con: " + (", ".join(tests) or "(không có)"))
    for k in keys[:5]:
        print("  ví dụ: " + k)
    if not keys:
        print("Không có gì để xóa.")
        return 0
    if not args.yes:
        print(f'\n(Xem trước) Chưa xóa gì. Xóa thật: thêm  --yes --confirm "{name}"')
        return 0
    if args.confirm != name:
        print(f'Cần --confirm "{name}" (gõ lại đúng tên bộ đề) để xóa thật.')
        return 1
    deleted = 0
    for i in range(0, len(keys), 1000):
        batch = keys[i:i + 1000]
        assert all(k.startswith(prefix) for k in batch)
        res = client.delete_objects(Bucket=bucket, Delete={"Objects": [{"Key": k} for k in batch], "Quiet": True})
        errs = res.get("Errors") or []
        for e in errs[:5]:
            print(f"  ! {e.get('Key')}: {e.get('Message')}")
        deleted += len(batch) - len(errs)
    left = r2_existing(client, bucket, prefix)
    print(f"Đã xóa {deleted}/{len(keys)} file. Còn lại trong {prefix}: {len(left)} file.")
    return 0 if not left else 3


if __name__ == "__main__":
    sys.exit(main())
