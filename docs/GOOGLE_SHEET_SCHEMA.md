# Chuẩn tab & cột Google Sheet `Finn Vocabulary Topic`

Luồng dữ liệu: **Google Sheet → Apps Script (`/exec`) → `scripts/sync-sheets-seed.mjs` (GitHub Action mỗi 6 giờ) → `data/seed-bundle.js` (từ vựng, nạp ngay đầu trang) + `data/seed-practice.js` (câu hỏi, lý thuyết, bộ hỗn hợp, nạp ngầm) → web**. Web cũng gọi trực tiếp Apps Script ngầm để cập nhật nóng. Không dùng Supabase cho câu hỏi/lý thuyết.

## 1. `_Practice_Questions` (đã có — Bài 1–20)
12 cột, hàng 1 là tiêu đề, đúng thứ tự:

| A | B | C | D | E–H | I | J | K | L |
|---|---|---|---|---|---|---|---|---|
| `lesson_id` | `difficulty` | `level_label` | `question` | `option_a` `option_b` `option_c` `option_d` | `answer` | `translation` | `explanation` | `grammar_tag` |

- `lesson_id`: số nguyên **1–20** (Bài 7–20 chỉ cần nạp thêm dòng, không phải sửa code).
- `difficulty`: `easy` / `medium` / `hard` (mỗi bài 200 câu; nhãn `level_label` 200+ … 800+).
- `answer`: `A`/`B`/`C`/`D`. Chỗ trống trong câu: `-------`.
- `explanation`: HTML theo mẫu Bài 1–6: `<b>1. Cấu trúc & Vị trí:</b> …<br><b>2. Phân tích 4 đáp án:</b> (A) … • (B) … → Đúng • …<br><b>3. Mẹo TOEIC:</b> …`

## 2. `_Lesson_Theory` (mới, tuỳ chọn — ghi đè lý thuyết trong code)
Lý thuyết Bài 1–22 hiện nằm sẵn trong `js/practice.js` (`LESSON_THEORY`). Tab này cho phép Gemini/giảng viên thay thế mà không cần sửa code; bài nào không có dòng ở đây sẽ dùng bản trong code.

| A | B | C | D | E |
|---|---|---|---|---|
| `lesson_id` | `badge` | `title` | `summary` | `content_html` |

- `lesson_id` 1–20; `badge` ví dụ `CHẶNG 2 • TRANG 18–20`; `content_html` là HTML (h3, p, ul/li, table…). Thẻ `<script>`, `<iframe>`, thuộc tính `on*` và `javascript:` bị lọc.
- Dòng thiếu `content_html` bị bỏ qua.

## 3. `_Mixed_Practice` (mới — Luyện tập hỗn hợp)
**Cùng 12 cột như `_Practice_Questions`**; cột A `lesson_id` chứa **mã bộ** `MIX-01`, `MIX-02`, … (mỗi bộ đúng 20 dòng). `grammar_tag` nên ghi chủ điểm (ngữ pháp/từ vựng) để học viên biết câu thuộc dạng nào.

## 4. Triển khai Apps Script (làm 1 lần)
Source Apps Script không nằm trong repo. Dán `apps-script/extension.gs` vào project, thêm 3 dòng route vào `doGet` (xem hướng dẫn đầu file), Deploy → New version (giữ URL cũ). Khi chưa triển khai: web và sync vẫn chạy bình thường, chỉ chưa có lý thuyết-từ-Sheet và bộ hỗn hợp.

## 5. Kiểm tra sau khi nạp
Chạy Actions → *Sync Google Sheets Seed Data* (hoặc `node scripts/sync-sheets-seed.mjs`): log in số câu từng bài (✓ = 200), số bộ hỗn hợp, và cảnh báo dòng lỗi (answer sai, thiếu option, lesson_id ngoài 1–20, câu trùng, bộ ≠ 20 câu).

## 6. Công cụ kiểm tra (đã thêm vào Sheet)
- Tab **`_Data_Check`**: đếm số câu từng Bài 1–20 (và easy/medium/hard), cột `kiem_tra_200` báo `OK` / `LECH n` / `CHUA CO`. *Lưu ý: Sheet dùng locale Việt Nam nên công thức phải dùng dấu `;` thay cho `,`.*
- **Data validation (cảnh báo, không chặn dán dữ liệu)** trên `_Practice_Questions` và `_Mixed_Practice`: `lesson_id` 1–20 (chỉ `_Practice_Questions`), `difficulty` ∈ {easy, medium, hard}, `answer` ∈ {A, B, C, D}. Ô sai hiện dấu cảnh báo.

## 7. Chốt chặn khi sync
Script **không ghi đè** `data/seed-bundle.js` (và workflow báo đỏ) nếu: một bài đang có ≥ 20 câu bỗng giảm > 20%, tổng câu giảm > 10%, từ vựng giảm > 10%, hoặc > 5% dòng câu hỏi bị lỗi. Chủ ý thay đổi lớn → chạy workflow thủ công với `force_sync = true`. Báo cáo chi tiết hiện ở trang kết quả của lần chạy (Actions → Summary).
