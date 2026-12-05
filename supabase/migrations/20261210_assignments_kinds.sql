-- Mở rộng giao bài: thêm loại "Lý thuyết + bài tập theo bài" (lesson) và "Từ vựng" (vocab).
-- Chạy sau 20261209_assignments.sql. Bài Từ vựng không có bảng nộp riêng: hoàn thành được tính từ study_logs.

begin;

alter table public.assignments add column if not exists kind         text not null default 'practice';
alter table public.assignments add column if not exists lesson_id    int;
alter table public.assignments add column if not exists vocab_topic  text;
alter table public.assignments add column if not exists min_accuracy int not null default 80;

alter table public.assignments drop constraint if exists assignments_kind_check;
alter table public.assignments add  constraint assignments_kind_check check (kind in ('practice', 'lesson', 'vocab'));
alter table public.assignments drop constraint if exists assignments_min_accuracy_check;
alter table public.assignments add  constraint assignments_min_accuracy_check check (min_accuracy between 1 and 100);

-- Bài Từ vựng không có danh sách câu hỏi
alter table public.assignments alter column question_ids set default '{}';

commit;
