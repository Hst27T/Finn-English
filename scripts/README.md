# finn-tools: nạp đề Nghe FINN TOEIC

Thư mục `finn-tools` trên máy là bản sao thư mục `scripts/` của repo Finn-English, cộng với `.env` (khóa R2/Supabase, **không bao giờ commit hay gửi cho ai**).

> Quy trình chuẩn từ A–Z (cắt audio, lấy chữ từ PDF, thứ tự lệnh, lỗi thường gặp, mẹo an toàn):
> `docs/QUY_TRINH_NAP_DE.md` trong repo Finn-English.

## Cài một lần

```powershell
cd "D:\1. Toeic audio Split\finn-tools"
py -m pip install -r scripts\requirements-listening.txt
# Cần thêm trên máy: ffmpeg và tesseract-ocr trong PATH (chỉ để đọc PDF scan và soát audio)
```

`.env` (sao từ `.env.example`) cần đủ các khóa `R2_ACCOUNT_ID`, `R2_BUCKET_NAME`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_PUBLIC_URL`, `SUPABASE_URL` và `SUPABASE_SERVICE_ROLE_KEY`.

## MỘT LỆNH để nạp đề mới

```powershell
cd "D:\1. Toeic audio Split\finn-tools"
py scripts\nap_de.py "D:\1. Toeic audio Split\<thư mục>"            # chuẩn bị, kiểm tra rồi đẩy lên web
py scripts\nap_de.py "D:\1. Toeic audio Split\<thư mục>" --dry-run  # chỉ chuẩn bị và kiểm tra, không đẩy gì
```

Lệnh tự nhận ra kiểu thư mục, bước nào đã làm rồi thì bỏ qua. Nếu bước kiểm tra còn lỗi, lệnh dừng trước khi đẩy và ghi lỗi vào `audit_report.txt`. Sửa xong thì chạy lại, hoặc thêm `--force` nếu chấp nhận lỗi.

Đề mới luôn **ẨN**. Muốn mở cho học viên, vào Bảng điều khiển Giảng viên → Quản lý đề Nghe.

## Quy ước đặt tên thư mục

### 1. Bộ đề có MP3 tách sẵn (giống ETS 2026)

```
ETS 2027\                      <- tên thư mục = tên bộ đề trên web (test_set)
  LISTENING ETS 2027.pdf       <- đề in (ảnh Part 1, biểu đồ, câu hỏi + lựa chọn Part 3–4); tên có chữ LISTENING/LC
  TRANSCRIPT.pdf               <- sách đáp án + transcript; tên có chữ TRANSCRIPT
  Test 1\ … Test 10\           <- mỗi thư mục 54 file MP3
     E27-T01-01.mp3 … E27-T01-31.mp3          (Part 1–2: số câu)
     E27-T01-32-34.mp3 … E27-T01-98-100.mp3   (Part 3–4: câu đầu-câu cuối)
```

- Giữ nguyên audio, kể cả lời dẫn mở đầu "Number 7…" / "Questions 32 through 34…". Script chỉ kiểm tra để chắc đuôi file không lấn sang câu sau.
- Transcript, đáp án và câu hỏi lấy từ PDF, không lấy từ Whisper.
- Script sinh ra trong mỗi `Test N\`:
  - `data.csv`
  - `images\` (6 ảnh Part 1 + 5 biểu đồ)
  - `options.json` (lựa chọn A–D Part 3–4 in trên đề) và `questions_print.json` (câu hỏi in trên đề)
  - `review.txt`: các chỗ cần nghe lại hoặc soát tay
- Ngoài ra có thêm `_book\` (ảnh trang, OCR, `book.json`) và `_asr.json` (nhận giọng để soát) ở thư mục bộ đề.
  Có sẵn 2 thứ này thì lần chạy sau bỏ qua bước OCR sách và nhận giọng (nhanh hơn nhiều).
- Thư mục Test đã có `data.csv` thì `nap_de.py` không dựng lại, chỉ kiểm tra rồi đẩy. Muốn dựng lại một Test:
  xóa `data.csv` của Test đó rồi chạy lại lệnh.
- Cách `build_split_test.py` so chéo 3 nguồn (sách TRANSCRIPT, đề LISTENING, nhận giọng):
  - Transcript lấy từ sách. Chỗ OCR hỏng rõ ràng (ký hiệu lạ, số câu in nhỏ, chữ dính "Isee") được sửa theo chữ
    nhận giọng cùng vị trí; mẩu chữ Hàn bị đọc thành Latin ở đuôi lượt lời bị bỏ. Mọi chỗ sửa đều ghi vào `review.txt`.
  - Part 1–2: ghép khối transcript với file MP3 theo độ khớp với audio (không tin số câu OCR).
  - Lựa chọn A–D: mặc định theo đề LISTENING, dùng bản sách khi bản LISTENING dính chữ ("Anew") hoặc dư rác.
    Cả bộ lựa chọn lệch nhau thì câu "Look at the graphic" theo đề LISTENING, và luôn ghi vào `review.txt`.
  - Câu hỏi: sách → đề in (`questions_print.json`) → câu đọc lại trong audio.

### 2. Test đã cắt sẵn có data.csv (giống OUTPUT_SPLIT\ETS_2024_Test_01)

```
OUTPUT_SPLIT\ETS_2024_Test_01\  data.csv, P1_001.mp3 … P4_098_100.mp3, images\
```

Các file phụ tùy chọn trong thư mục Test. Mỗi file được gộp khi đẩy lên và không sửa `data.csv`:

| File | Nội dung |
|---|---|
| `options.json` | Lựa chọn (A)–(D) của Part 3–4 đọc từ đề in |
| `questions_print.json` | Câu hỏi Part 3–4 in trên đề (chỉ `build_split_test.py` dùng) |
| `ocr_print.json` | Mọi khối câu hỏi + (A)–(D) theo thứ tự in (`ocr_part34_options.py` ghi; `merge_print_questions.py` đọc) |
| `transcript.json` | `{"1": "Number 1. …\nA. …"}`: transcript sạch thay cho cột `dictation_text` |
| `answers.json` | `{"1": "B", …}`: bù đáp án còn trống |
| `questions_fix.json` | `{"96": {"question": "...", "options": {"A": …}}}`: câu hỏi/lựa chọn ghi đè lúc upsert. Mục có `"src"` do `merge_print_questions.py` ghi (chạy lại sẽ làm mới); mục không có `"src"` là sửa tay, luôn giữ |
| `notes.json` | `{"62-64": {"transcript_vi": "...", "vocab_notes": [...]}}`: bản dịch và từ vựng |

### 3. Luyện tập theo từng Part

```
LUYEN_TAP_TUNG_PART\
  Part 1\  Part 2\  Part 3\  Part 4\
```

Chép file MP3 của các câu chọn lọc từ bất kỳ đề nào đã nạp vào đúng `Part N` (đổi tên cũng được), rồi chạy:

```powershell
py scripts\nap_de.py "D:\1. Toeic audio Split\LUYEN_TAP_TUNG_PART"
```

- Script nhận ra file thuộc đề nào bằng cách so nội dung file, rồi tự chép câu hỏi, lựa chọn, đáp án, transcript và ảnh sang.
- File lạ (không thuộc đề nào) vẫn được thêm vào, nhưng phải tự điền `question_1..3`, `answer_1..3`, `dictation_text` trong `Part N\data.csv`.
- Trên web, các câu này hiện ở mục **🎯 Luyện tập theo từng Part** (4 thẻ Luyện Part 1–4) ở đầu trang Nghe.

## Định dạng transcript (dictation_text)

| Part | Cách ngắt dòng |
|---|---|
| 1 | Dòng lời dẫn `Number 1. Look at the picture marked number 1 in your test book.`, sau đó mỗi lựa chọn `A.`–`D.` một dòng |
| 2 | `Number 7.`, rồi câu hỏi một dòng, rồi `A.`–`C.` mỗi lựa chọn một dòng |
| 3–4 | Câu lời dẫn `Questions 32 through 34 refer to…`, mỗi lượt lời `Woman:` / `Man:` một dòng (Part 4 mỗi câu một dòng), cuối cùng là các câu hỏi đọc lại `Number 32. …` |

Khi đẩy lên, script tự đục lỗ 50–65% từ khóa. Không đục lỗ dòng lời dẫn, câu hỏi đọc lại, nhãn người nói hay từ đệm (uh, um, oh, hey, okay, yes, no, well…).

## Các lệnh lẻ (khi cần)

| Lệnh | Việc |
|---|---|
| `py scripts\audit_listening.py "<thư mục>"` | Kiểm tra chéo thư mục cục bộ |
| `py scripts\audit_listening.py --db` | Kiểm tra dữ liệu đang có trên web (Supabase) |
| `py scripts\publish_listening_set.py "<thư mục>" --skip-upload` | Chỉ cập nhật Supabase (không upload lại MP3/ảnh) |
| `py scripts\recut_part1.py --audio "<đề nguyên.mp3>" --words "<cache whisper_full.json>" --out "<Test>"` | Cắt lại Part 1 từ file nghe nguyên đề: giữ lời dẫn, cắt đuôi ngay sau (D). Bản cũ được giữ ở `_backup_part1\` |
| `py scripts\fix_tail_bleed.py "<thư mục>"` | Rà đuôi TỪNG clip (đo khoảng lặng riêng mỗi file): clip dính lời dẫn câu sau ("Number 4") hoặc bị cắt giữa câu (phần cuối nằm ở đầu clip sau). Mặc định chỉ xem trước và ghi `tail_report.txt`; `--apply` để cắt (bản gốc ở `_backup_tail\`) |
| `py scripts\merge_print_questions.py "<OUTPUT_SPLIT>"` | Câu hỏi + lựa chọn Part 3–4 lấy chữ IN trên đề (`ocr_print.json`), căn số câu bằng câu hỏi đọc trong audio (`_cache\whisper_full`), ghi `questions_fix.json`. Dùng cho đề có câu hỏi Whisper bị cụt/lệch (ETS 2023/2024). `--dry-run` để xem trước |
| | Thư mục bắt đầu bằng `_` (`_backup_part1`, `_backup_tail`, `_fixed`…) không được upload và không được nhận làm audio |
| `py scripts\delete_r2_prefix.py --test-set "<bộ đề>"` | Xem trước các file của một bộ đề trên R2. Thêm `--yes --confirm "<bộ đề>"` để xóa thật. Không bao giờ xóa được ETS 2023/2024/2026 |

- Khóa an toàn: tổng MP3 và ảnh vượt 2 GB thì script tự dừng; khi đó đẩy từng Test một.
- Link audio và ảnh có `?v=<mã nội dung>`, nên file cắt lại sẽ không bị trình duyệt dùng bản cũ trong cache.
- Link `r2.dev` bị giới hạn tốc độ. Nên gắn Custom Domain cho bucket rồi đổi `R2_PUBLIC_URL`.
