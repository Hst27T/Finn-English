# Loại hoạt động, XP và lịch sử học

**Nguồn duy nhất:** `ACTIVITY_META` + `XP_RULES` trong `js/config.js`. Lịch sử học viên, bảng giảng viên, CSV, XP đợt/rank đều đọc từ đây — thêm loại bài mới chỉ sửa 2 chỗ này.

| activity_type | Kỹ năng | XP / đơn vị | `score` nghĩa là |
|---|---|---|---|
| flashcard | Từ vựng | 1 | thẻ đã xem |
| quiz_en-vi / quiz_vi-en / quiz_listen / typing | Từ vựng | 1 / 2 / 3 / 2 | câu đúng |
| practice_easy / medium / hard | Ngữ pháp | 3 / 5 / 8 | câu đúng |
| **listening_part** | Nghe | **4** | câu đúng trong lượt làm theo Part |
| **listening_dictation** | Nghe | **5** | câu/đoạn HOÀN THÀNH (chọn đáp án + điền từ khóa) |

XP đợt 2 tuần (rank) = Σ `score × XP_RULES[activity_type]` trên `study_logs`. Tổng XP, XP hôm nay và chuỗi ngày được cộng qua `awardXPAndLog` (RPC `award_xp`, không giới hạn loại hoạt động → **không cần migration**).

## Nghe (js/listening.js)
- **Luyện nghe theo Part** (`listening_part`): cộng `số câu đúng × 4` XP khi nộp bài Part; ghi lịch sử với `score = đúng`, `total = số câu`.
- **Nghe chép từng câu/đoạn** (`listening_dictation`): +5 XP cố định khi hoàn thành cả Bước 1 + Bước 2 của câu/đoạn (mỗi câu/đoạn chỉ cộng một lần); ghi `score = số câu đúng ở Bước 1`, `total = số câu của đoạn`.
- ⚠ Lưu ý Part 3–4: một đoạn có 3 câu nên XP đợt (rank) = `score × 5` có thể tới 15 trong khi tổng XP chỉ +5. Part 1–2 (1 câu/đoạn) khớp nhau.

## Bảng giảng viên
- Lọc **kỹ năng** (Từ vựng / Ngữ pháp / Nghe) và trạng thái **💤 Lâu chưa học (≥ 7 ngày)**.
- Cột *Số lượt* hiện thêm 📖 · ✍️ · 🎧; ngày học gần nhất gắn cờ ⚠ khi quá 7 ngày (đổi ngưỡng: `TEACHER_INACTIVE_DAYS` trong `js/teacher.js`).
- CSV thêm cột: log → `Ky_nang`; học viên → `Luot_Tu_vung, Luot_Ngu_phap, Luot_Nghe, So_ngay_chua_hoc` (các cột cũ giữ nguyên thứ tự).
