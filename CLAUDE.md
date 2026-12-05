# FINN TOEIC — ghi chú cho Claude

Web tĩnh JS thuần (không build, không package.json). `index.html` + `js/*.js` nạp bằng `<script>` theo thứ tự
config → state → utils → … → programs → listening → app. Tailwind qua CDN, màu navy/gold/cream trỏ vào CSS var
trong `css/theme.css` (Sáng = Warm Alabaster, Tối = Deep Navy). Deploy Vercel (`vercel.json` chỉ đóng dấu `?v=`).

- Không viết lại từ đầu, giữ nguyên tính năng cũ. File `js/*.js`, `css/theme.css` gốc dùng CRLF: giữ nguyên khi sửa.
- Supabase: SQL nằm trong `supabase/migrations/`, người dùng tự chạy trong SQL Editor. Không tự chạy SQL trên DB thật.
- Giao diện không dùng chữ "Pha 1/Pha 2"; dùng "Bước 1 · Nghe & chọn đáp án", "Bước 2 · Nghe chép từ khóa".

## Dữ liệu seed & dung lượng

- `data/seed-bundle.js` (từ vựng + thư mục, nạp chặn ở đầu trang) và `data/seed-practice.js` (câu hỏi, lý thuyết, bộ hỗn hợp,
  `ensurePracticeSeed()` trong `js/practice.js` nạp ngầm lúc rảnh) đều do `scripts/sync-sheets-seed.mjs` sinh — không sửa tay.
  Mọi lối vào phần Bài tập phải đi qua `whenPracticeReady()`/`loadPracticeQuestions()` vì câu hỏi không còn có sẵn lúc trang vừa mở.
- Logo: `logo.png` 512 px (OG/PWA), `logo-192.png`, `logo-64.png` (favicon) — đã nén; không đưa lại ảnh gốc vài MB vào repo.

## Module Nghe chép thực chiến

- Frontend: `js/listening.js` + `css/listening.css` (tab Nghe, Quản lý đề Nghe trong Bảng điều khiển Giảng viên).
- DB: `supabase/migrations/20261206_listening_segments_progress.sql` → bảng `listening_segments`, view
  `listening_test_catalog`, bảng `listening_progress`. Đề mới mặc định `is_published = false`.
- Thử giao diện không cần DB: gán `window.FINN_LISTENING_MOCK = [segment, …]` trước khi mở tab Nghe.
- Khu "🎯 Luyện tập theo từng Part": các segment có `test_set = 'Luyện tập theo Part'`, `test_id = 'Part N'`
  (hằng `LS_PRACTICE_SET`), hiện thành 4 thẻ ở đầu trang Nghe, không nằm trong danh sách đề/chip lọc.
- dictation_text nhiều dòng: dòng lời dẫn (`Number 7.`, `Questions 32 through 34…`, câu hỏi đọc lại) không đục lỗ,
  hiện mờ nghiêng (`.ls-lead`); nhãn `Woman:`/`Man:` và `A.`–`D.` in đậm (`lsTextPartHtml`).

## MỘT LỆNH nạp đề (xem `scripts/README.md`, bản trên máy là `finn-tools\README.md`)

`py scripts/nap_de.py "<thư mục>" [--dry-run] [--force]` tự nhận: LUYEN_TAP_TUNG_PART (build_practice_part),
bộ MP3 tách sẵn + PDF (import_answer_book → crop_scanned_test_images → ocr_part34_options → asr_segments →
build_split_test), hoặc Test đã có data.csv; rồi audit_listening (dừng nếu còn lỗi) → publish_listening_set.
- ETS 2026: giữ nguyên MP3 tách sẵn (có lời dẫn), transcript/đáp án/câu hỏi từ TRANSCRIPT.pdf + LISTENING.pdf.
- ETS 2023 Part 1 cắt lại bằng `recut_part1.py` (giữ lời dẫn "Number X", dừng ~0,45 s sau (D)); text Part 1 trong
  `transcript.json`. Test 02 có `answers.json` (đáp án đọc từ sách). `questions_fix.json` = câu hỏi/lựa chọn sửa tay.
- Rà đuôi mọi clip: `scripts/fix_tail_bleed.py` (dính "Number N" câu sau / cắt giữa câu; mặc định xem trước, `--apply` cắt,
  bản gốc `_backup_tail/`). Thư mục `_…` trong Test không được upload. `strip_next_lead` bỏ lời dẫn câu sau dính đuôi transcript.
- Câu hỏi/lựa chọn Part 3–4 ETS 2023/2024: `merge_print_questions.py` (chữ in từ `ocr_print.json`, căn số bằng
  `_cache/whisper_full`) → `questions_fix.json`; mục không có `"src"` là sửa tay, được giữ khi chạy lại.
- Xóa bộ đề: `supabase/manual/delete_ets_2021.sql` + `scripts/delete_r2_prefix.py` (mặc định chỉ xem trước).
- Kiểm tra dữ liệu trên web: `py scripts/audit_listening.py --db` (54 đoạn/đề, đáp án, lựa chọn, ảnh, đuôi transcript).

## Quy trình "Đẩy bộ đề [Tên thư mục] lên web"

Dữ liệu đề (MP3 đã cắt, `data.csv` đã có transcript + câu hỏi từ Whisper, file đề gốc .pdf/.docx) nằm trên máy
Windows của người dùng, không có trong repo. Khi nhận lệnh này, chạy trọn gói trên máy người dùng (Remote Control,
thư mục repo đã clone; nếu chưa có thì hỏi đường dẫn):

**Tuyệt đối không chạy lại Whisper và không trích lại text/câu hỏi.** Chỉ tách ảnh và đẩy dữ liệu.

```powershell
# 0) Một lần đầu: cài thư viện, tạo .env từ .env.example (người dùng tự điền khóa, Claude không xin khóa)
py -m pip install -r scripts/requirements-listening.txt

# 1) Tách ảnh Part 1 + "Look at the graphic" từ đề gốc vào images/ và ghi image_url (tương đối) vào data.csv
#    Bỏ qua bước này nếu thư mục Test đã có images/ đủ ảnh.
py scripts/extract_test_images.py "D:\ETS\ETS 2021\Test 01" --dry-run
py scripts/extract_test_images.py "D:\ETS\ETS 2021\Test 01"
#    Đề PDF bản scan (mỗi trang là 1 ảnh, như bộ ETS 2021/2023/2024): dùng script cắt theo vùng ảnh, cần tesseract.
#    PDF gộp nhiều Test: --tests là mẫu có {n}, --count là số Test (tách theo trang "LISTENING TEST / PART 1").
py scripts/crop_scanned_test_images.py --pdf "D:\...\2024 ETS Lis full.pdf" --tests "D:\...\OUTPUT_SPLIT\ETS_2024_Test_{n:02d}" --count 10
#    Mỗi Test phải có 11 ảnh (part1_q01..06 + graphic_q62-64/65-67/68-70/95-97/98-100). Soát bằng mắt; ảnh thiếu/sai thì cắt tay.
#    data.csv không có nội dung lựa chọn (A)–(D) Part 3–4 (in trên giấy, audio không đọc): đọc riêng từ PDF -> options.json.
py scripts/ocr_part34_options.py --pdf "D:\...\2024 ETS Lis full.pdf" --tests "D:\...\OUTPUT_SPLIT\ETS_2024_Test_{n:02d}" --count 10

# 2) Xem trước (không upload, không ghi gì): kiểm tra test_set/test_id, link audio/ảnh, số segment
py scripts/publish_listening_set.py "D:\ETS\ETS 2021\Test 01" --dry-run

# 3) Đẩy thật: upload R2 (bỏ qua file đã có), gắn link vào data.csv, upsert Supabase
py scripts/publish_listening_set.py "D:\ETS\ETS 2021\Test 01"
```

- Đường dẫn có thể là 1 Test (có `data.csv`) hoặc cả bộ đề (mọi thư mục con có `data.csv`).
- `test_set` lấy từ cột CSV, hoặc `--test-set`, hoặc tên thư mục cha; `test_id` từ cột CSV, `--test-id`, hoặc tên thư mục.
- Khóa an toàn: tổng MP3 + ảnh > 2 GB thì script tự dừng (exit 2). Khi đó đẩy từng Test, không tự tăng `--max-gb`.
- Khóa R2: `<test_set>/<test_id>/<đường dẫn trong thư mục>`; link công khai `R2_PUBLIC_URL/...`.
- Script không đổi `is_published`. Sau khi đẩy, nhắc người dùng vào Bảng điều khiển Giảng viên → Quản lý đề Nghe để công khai.
- Báo lại: số file đã upload/bỏ qua, số segment đã upsert, các cảnh báo (thiếu ảnh, dòng chưa có audio/đáp án).
- `dictation_text` gửi lên DB được tự đục lỗ ~50–65% mỗi câu (`scripts/dictation_holes.py`, cố định theo seed đề/câu);
  `data.csv` giữ nguyên transcript gốc. `--keep-holes` để dùng nguyên lỗ có sẵn trong CSV.
- Ảnh tự nhận theo tên `images/part1_qNN.jpg`, `images/graphic_qA-B.jpg` nếu cột `image_url` trống.
- `options.json` (lựa chọn Part 3–4) và `notes.json` (`{"62-64": {"transcript_vi": "...", "vocab_notes": [...]}}`) trong thư mục
  Test được gộp vào lúc upsert; cột dịch/giải thích chỉ gửi khi có, không ghi đè bằng rỗng. Nạp lại không upload: `--skip-upload`.
- `20261208_listening_vocab_translation.sql`: cột `vocab_notes` (jsonb) + `transcript_vi`. Giao diện chỉ hiện transcript đầy đủ,
  bản dịch, giải thích từ khóa sau khi xong cả 2 bước; thanh "Nghe lại & Luyện nhại" mở sau khi kiểm tra Bước 1.
- Link `r2.dev` bị giới hạn tốc độ (429 khi gọi dồn): nên gắn Custom Domain cho bucket rồi đổi `R2_PUBLIC_URL`.
- Quyền xem đề: chỉ học viên `status='approved'` + giảng viên (`20261207_listening_access_approved.sql`).
- `data.csv.bak` là bản gốc trước lần sửa đầu tiên; không commit dữ liệu đề hay `.env` vào repo.
