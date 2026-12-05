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

## Luồng Nghe chỉ cần gọi một hàm
```js
await recordListeningSession({ mode: "part",      part: 3, testId: "ETS-2024-T1", correct: 7, total: 10 }); // +28 XP
await recordListeningSession({ mode: "dictation",           testId: "ETS-2024-T1", correct: 4, total: 5  }); // +20 XP
```
Hàm tự giới hạn `correct ≤ total`, bỏ qua lượt `total = 0`, ghi `topic` dạng `ETS-2024-T1 • Part 3`.

## Bảng giảng viên
- Lọc **kỹ năng** (Từ vựng / Ngữ pháp / Nghe) và trạng thái **💤 Lâu chưa học (≥ 7 ngày)**.
- Cột *Số lượt* hiện thêm 📖 · ✍️ · 🎧; ngày học gần nhất gắn cờ ⚠ khi quá 7 ngày (đổi ngưỡng: `TEACHER_INACTIVE_DAYS` trong `js/teacher.js`).
- CSV thêm cột: log → `Ky_nang`; học viên → `Luot_Tu_vung, Luot_Ngu_phap, Luot_Nghe, So_ngay_chua_hoc` (các cột cũ giữ nguyên thứ tự).
