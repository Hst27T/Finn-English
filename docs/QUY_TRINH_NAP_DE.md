# Quy trình chuẩn nạp một bộ đề Nghe (FINN TOEIC)

Tài liệu này tổng hợp cách đã làm với ETS 2023, 2024 và 2026 (tháng 12/2026), kèm các lỗi đã gặp, để các bộ
đề sau làm nhanh và không lặp lại sai sót. Chi tiết từng lệnh nằm ở [`scripts/README.md`](../scripts/README.md)
(trên máy là `finn-tools\README.md`).

> Nguyên tắc: **giữ nguyên MP3 gốc khi có thể**, chữ (transcript, câu hỏi, đáp án) lấy từ **PDF**, audio chỉ dùng
> để **so chéo**. Mọi bước sửa file đều có bản sao lưu. Đề mới luôn **ẨN** cho tới khi kiểm tra sạch.

---

## 1. Chuẩn bị trên máy (một lần)

```powershell
cd "D:\1. Toeic audio Split\finn-tools"
py -m pip install -r scripts\requirements-listening.txt
```

- Cần thêm `ffmpeg` và `tesseract-ocr` trong PATH.
- `finn-tools\` là bản sao thư mục `scripts\` của repo, cộng với file `.env` chứa khóa R2 và Supabase.
- `.env` do chủ đề tự điền. **Không gửi, không dán vào chat, không commit.** Lỡ để lộ khóa thì xoay khóa ngay:
  - R2: Cloudflare → R2 → Manage API Tokens.
  - Supabase: Settings → API.
- Mỗi cửa sổ PowerShell mới phải chạy `$env:PYTHONUTF8=1` trước. Nếu quên, Windows đọc output ffmpeg/tesseract
  bằng cp1258 và báo `UnicodeDecodeError`.

## 2. Cấu trúc thư mục đầu vào và cách đặt tên

```
D:\1. Toeic audio Split\
  ETS 2027\                         <- tên thư mục = tên bộ đề trên web (test_set)
    LISTENING ETS 2027.pdf          <- đề in: ảnh Part 1, biểu đồ, câu hỏi + (A)–(D) Part 3–4
    TRANSCRIPT.pdf                  <- sách transcript + đáp án
    Test 1\ … Test 10\              <- mỗi Test đúng 54 MP3
       E27-T01-01.mp3 … E27-T01-31.mp3          Part 1–2: một câu một file
       E27-T01-32-34.mp3 … E27-T01-98-100.mp3   Part 3–4: một cụm 3 câu một file
  ETS 2023\Test 01.mp3 …            <- MP3 nguyên đề (nếu có): nguồn để cắt lại khi clip hỏng
  OUTPUT_SPLIT\ETS_2023_Test_01\    <- Test đã cắt sẵn, có data.csv (kiểu bộ cũ)
  OUTPUT_SPLIT\_cache\whisper_full\ <- Whisper cả đề (từng từ có mốc giờ), dùng để so chéo
  LUYEN_TAP_TUNG_PART\Part 1..4\    <- câu chọn lọc cho khu "Luyện tập theo từng Part"
```

- Mỗi Test phải có **54 đoạn**: Part 1 có 6, Part 2 có 25, Part 3 có 13 cụm, Part 4 có 10 cụm.
- Mỗi Test cần **11 ảnh**: `part1_q01..06.jpg` và `graphic_q62-64 / 65-67 / 68-70 / 95-97 / 98-100.jpg`.
- Thư mục bắt đầu bằng `_` (`_backup_*`, `_fixed`, `_book`, `_cache`) **không bao giờ được upload**.

## 3. Quy tắc cắt audio

**Giữ:**
- Lời dẫn mở đầu: `Number 7.`, `Look at the picture marked number 1…`, `Questions 32 through 34 refer to…`.
- Câu hỏi đọc lại ở cuối Part 3–4.

**Đuôi:** cắt dứt khoát, khoảng **0,45 giây sau tiếng nói cuối** (fade 80 ms).

**Không cắt theo mốc giờ cố định.** Mỗi đề lệch vài giây khác nhau, nên điểm cắt phải đo riêng theo khoảng lặng
của từng file. Ngưỡng dùng: −35 dB, lặng ≥ 0,25 s, gộp các khúc cách nhau dưới 0,8 s.

### Các lỗi đã gặp và cách phát hiện

| Lỗi | Dấu hiệu | Cách sửa |
|---|---|---|
| Đuôi dính lời dẫn câu sau | Khúc cuối ngắn (≤ 2,2 s), đứng sau ≥ 2 s im lặng, sát cuối file ("Number 4", "Questions 9…") | `fix_tail_bleed.py` cắt tại cuối khúc trước + 0,45 s |
| Câu bị cắt giữa chừng | File A có tiếng nói chạm tận cuối file; file B mở đầu bằng một mẩu ≤ 2,5 s (ví dụ "offer.", "days") rồi mới im lặng | `fix_tail_bleed.py` ghép A+B, trả mẩu đó về A, B bắt đầu lại từ lời dẫn |
| Clip cụt, mất cả câu hỏi | Tiếng nói chạm cuối file, nhưng file sau không có mẩu thừa (báo **SOÁT**) | Nghe lại, rồi cắt lại từ MP3 nguyên đề (ví dụ 2023 T06 câu 95-97) |
| Hai cụm gộp làm một | File 92-94 chứa luôn bài nói 95-97; file 95-97 chỉ còn câu 97 | Tìm mốc "Questions 95 through 97" trong `whisper_full`, rồi cắt lại cả hai file |
| Part 1 bộ cũ dư/thiếu | Đuôi kéo sang "Number N" của câu sau | `recut_part1.py` cắt lại từ MP3 nguyên đề (dừng sau (D)) |

Mẹo kiểm tra nhanh: nghe 4 giây cuối file A cùng 1 giây đầu file B. Nếu ghép lại thành một câu trọn vẹn thì đúng
là bị cắt giữa chừng.

## 4. Lấy chữ từ PDF

| Dữ liệu | Nguồn chuẩn | Script |
|---|---|---|
| Transcript | Sách TRANSCRIPT.pdf, sửa chỗ OCR hỏng theo chữ nhận giọng cùng vị trí | `import_answer_book.py` → `build_split_test.py` |
| Đáp án | Sách đáp án (`answers.json` nếu cần bù) | `import_answer_book.py` |
| Câu hỏi + (A)–(D) Part 3–4 | Đề in LISTENING.pdf (audio không đọc lựa chọn) | `ocr_part34_options.py` |
| Ảnh Part 1 + biểu đồ | Đề in, cắt theo vùng ảnh | `crop_scanned_test_images.py` (PDF scan) / `extract_test_images.py` |

**Căn số câu: không tin tuyệt đối số in trên OCR.** OCR hay đọc mất số ("44." thành "."), lẫn chữ của biểu đồ
vào câu hỏi, hoặc lệch cả cụm. Ngược lại, câu hỏi do Whisper nghe thì hay cụt ("is the speaker calling?") hoặc
dính số ("93 what is…").

Cách đã làm với ETS 2023/2024: lấy **chữ in**, rồi căn số câu bằng **câu hỏi đọc trong audio**.

```powershell
py scripts\ocr_part34_options.py --pdf "<đề in.pdf>" --tests "<OUTPUT_SPLIT>\ETS_2024_Test_{n:02d}" --count 10
py scripts\merge_print_questions.py "D:\1. Toeic audio Split\OUTPUT_SPLIT" --dry-run
py scripts\merge_print_questions.py "D:\1. Toeic audio Split\OUTPUT_SPLIT"
```

Kết quả được ghi vào `questions_fix.json` của từng Test:
- Mục có `"src"` là do script ghi; chạy lại sẽ làm mới.
- Mục không có `"src"` là sửa tay; script luôn giữ nguyên.

Với ETS 2023/2024, cả 1380/1380 câu đã có chữ in và đủ 4 lựa chọn.

## 5. Định dạng transcript và đục lỗ

**Ngắt dòng theo Part:**
- Part 1: dòng lời dẫn, sau đó mỗi lựa chọn `A.`–`D.` một dòng.
- Part 2: `Number 7.`, câu hỏi, rồi `A.`–`C.`, mỗi thứ một dòng.
- Part 3: mỗi lượt lời `Woman:` / `Man:` một dòng.
- Part 4: mỗi câu một dòng.

**Đục lỗ** (`dictation_holes.py`, tự chạy lúc đẩy lên):
- Ẩn 50–65% số từ trong mỗi câu.
- Ưu tiên ẩn: danh/động/tính từ, từ vựng TOEIC, số/giờ/giá, cụm động từ, cụm dễ nối âm (going to, a lot of…).
- Các từ ẩn liền nhau gộp thành một ô, tối đa 4 từ.
- Kết quả cố định theo seed `bộ đề|Test|câu`, nên chạy lại không làm đổi đề.

**Không đục lỗ:** lời dẫn, câu hỏi đọc lại, nhãn người nói, nhãn A–D, từ đệm (uh, um, oh, okay, yes, no…).

Cần transcript sạch cho một câu thì ghi vào `transcript.json` của Test, theo mẫu
`{"95-97": "…"}` hoặc `{"7": "Number 7. …"}`. File này ưu tiên hơn cột `dictation_text` trong CSV.

## 6. Thứ tự lệnh chuẩn

```powershell
cd "D:\1. Toeic audio Split\finn-tools"
$env:PYTHONUTF8=1

# 1) Rà đuôi từng clip: xem trước, đọc tail_report.txt, nghe các dòng SOÁT
py scripts\fix_tail_bleed.py "D:\1. Toeic audio Split\<thư mục>"
# 2) Cắt thật (bản gốc vào _backup_tail\)
py scripts\fix_tail_bleed.py "D:\1. Toeic audio Split\<thư mục>" --apply
# 3) Dựng dữ liệu + kiểm tra, chưa đẩy
py scripts\nap_de.py "D:\1. Toeic audio Split\<thư mục>" --dry-run
# 4) Đẩy thật: upload R2 (bỏ qua file trùng dung lượng) + upsert Supabase
py scripts\nap_de.py "D:\1. Toeic audio Split\<thư mục>"
# 5) Kiểm tra dữ liệu đang có trên web
py scripts\audit_listening.py --db
```

- Chỉ đẩy lại một Test: `py scripts\publish_listening_set.py "<thư mục Test>"`.
- Chỉ cập nhật chữ, không upload lại: thêm `--skip-upload`.
- Thay một clip bằng bản cắt lại:
  1. Chép bản mới vào thư mục Test, đè lên file cũ (bản cũ để trong `_backup_split\`).
  2. Đẩy lại Test đó.
  3. Kiểm tra dòng "Tìm thấy … **65 file media**" (54 MP3 + 11 ảnh) và "đã upload 1 file".

  Nếu chỉ thấy 64 file media là bản mới chưa được chép vào.

## 7. Lỗi thường gặp trên Windows

| Hiện tượng | Nguyên nhân | Cách xử lý |
|---|---|---|
| `UnicodeDecodeError … cp1258` | Quên bật UTF-8 | `$env:PYTHONUTF8=1` (mỗi cửa sổ mới) |
| `can't open file … scripts\…` | Đang đứng sai thư mục | `cd "D:\1. Toeic audio Split\finn-tools"` trước |
| Lệnh "đứng im" | Lệnh đã gõ nhưng chưa nhấn Enter | Nhấn Enter |
| Không thấy file trong gói zip | Chưa tải gói về đúng chỗ hoặc chưa giải nén | Tải về `D:\1. Toeic audio Split`, rồi `Expand-Archive -Force <gói>.zip .` |
| Đường dẫn có dấu cách | Thiếu ngoặc kép | Luôn đặt đường dẫn trong `"…"` |
| `upload 0 file`, web vẫn phát bản cũ | File mới chưa nằm trong thư mục Test | Kiểm tra số file media, rồi chép lại |

## 8. Mẹo an toàn

- **Không dùng `--force`** để bỏ qua lỗi kiểm tra. Sửa cho `audit` sạch rồi mới đẩy.
- Mọi bước sửa đều giữ bản gốc:
  - `data.csv.bak` cho CSV;
  - `_backup_tail\`, `_backup_split\`, `_backup_part1\` cho MP3.
- Đề mới luôn ẨN. Chỉ bật công khai (Bảng điều khiển Giảng viên → Quản lý đề Nghe) sau khi `audit --db` sạch
  và đã nghe thử vài đoạn trên web.
- Ghi đè trên R2 dùng cùng tên khóa. Link có thêm `?v=<md5>` nên trình duyệt không dùng bản cũ trong cache.
- Khóa an toàn: tổng dung lượng > 2 GB thì script tự dừng. Khi đó đẩy từng Test, không tăng `--max-gb`.
- Xóa cả một bộ đề: `delete_r2_prefix.py` (mặc định chỉ xem trước) cùng file SQL trong `supabase/manual/`.
  Chạy SQL trong Supabase SQL Editor.
- Link `r2.dev` bị giới hạn tốc độ. Nên gắn Custom Domain cho bucket rồi đổi `R2_PUBLIC_URL`.
