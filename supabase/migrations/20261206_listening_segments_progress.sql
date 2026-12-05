-- FINN TOEIC — Kho đề Nghe chép thực chiến (listening_segments) + tiến độ học viên (listening_progress).
-- Chạy thủ công trong Supabase SQL Editor, SAU file 20261205_profiles_role_status_award_xp.sql
-- (cần hàm public.is_staff() và public.award_xp()). Có thể chạy lại nhiều lần (idempotent).
-- Web vẫn chạy bình thường khi CHƯA chạy file này: tab Nghe chỉ hiện thông báo "kho đề đang cập nhật".

begin;

do $$
begin
  if to_regprocedure('public.is_staff()') is null then
    raise exception 'Chưa có hàm public.is_staff(). Hãy chạy file 20261205_profiles_role_status_award_xp.sql trước.';
  end if;
end $$;

create extension if not exists pgcrypto;

-- 1) Bảng đề Nghe: mỗi dòng = 1 segment (1 câu Part 1–2 hoặc 1 đoạn 3 câu Part 3–4) ----------
create table if not exists public.listening_segments (
  id               uuid primary key default gen_random_uuid(),
  program          text    not null default 'toeic',
  test_set         text    not null,                 -- 'ETS 2021' | 'ETS 2023' | 'ETS 2024' ...
  test_id          text    not null,                 -- 'Test 01'
  part             int     not null,
  segment_index    int     not null,                 -- thứ tự câu/đoạn trong Part (bắt đầu từ 1)
  question_numbers text,                             -- '1' (Part 1–2) hoặc '32-34' (Part 3–4)
  audio_url        text,
  image_url        text,
  questions        jsonb   not null default '[]'::jsonb,
  -- [{ "number": 32, "question": "...", "options": {"A":"...","B":"...","C":"...","D":"..."},
  --    "answer": "B", "explanation": "..." }]
  dictation_text   text,                             -- transcript, từ khóa đục lỗ dạng [từ khóa]
  is_published     boolean not null default false,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint listening_segments_part_check    check (part between 1 and 4),
  constraint listening_segments_program_check check (program = lower(program)),
  constraint listening_segments_questions_arr check (jsonb_typeof(questions) = 'array'),
  constraint listening_segments_unique_seg    unique (program, test_set, test_id, part, segment_index)
);

create index if not exists listening_segments_lookup_idx
  on public.listening_segments (program, is_published, test_set, test_id, part, segment_index);

create or replace function public.listening_touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists listening_segments_touch on public.listening_segments;
create trigger listening_segments_touch
  before update on public.listening_segments
  for each row execute function public.listening_touch_updated_at();

alter table public.listening_segments enable row level security;

-- Học viên (kể cả khách chưa đăng nhập) chỉ đọc được đề đã duyệt
drop policy if exists "read published listening_segments" on public.listening_segments;
create policy "read published listening_segments" on public.listening_segments
  for select to anon, authenticated using (is_published = true);

-- Giảng viên / admin: xem và sửa tất cả (bật/tắt công khai, sửa nội dung)
drop policy if exists "staff select listening_segments" on public.listening_segments;
create policy "staff select listening_segments" on public.listening_segments
  for select to authenticated using (public.is_staff());

drop policy if exists "staff insert listening_segments" on public.listening_segments;
create policy "staff insert listening_segments" on public.listening_segments
  for insert to authenticated with check (public.is_staff());

drop policy if exists "staff update listening_segments" on public.listening_segments;
create policy "staff update listening_segments" on public.listening_segments
  for update to authenticated using (public.is_staff()) with check (public.is_staff());

drop policy if exists "staff delete listening_segments" on public.listening_segments;
create policy "staff delete listening_segments" on public.listening_segments
  for delete to authenticated using (public.is_staff());

grant select on public.listening_segments to anon, authenticated;
grant insert, update, delete on public.listening_segments to authenticated;

-- 2) Danh mục đề (nhẹ, để tải danh sách Test/Part mà không kéo cả nội dung) -------------------
--    security_invoker = true: view áp dụng đúng RLS của người đang xem
--    (học viên chỉ thấy đề đã duyệt, giảng viên thấy tất cả).
create or replace view public.listening_test_catalog
with (security_invoker = true) as
select program,
       test_set,
       test_id,
       part,
       count(*)::int                                    as segment_count,
       count(*) filter (where is_published)::int        as published_count,
       coalesce(sum(jsonb_array_length(questions)), 0)::int as question_count,
       max(updated_at)                                  as updated_at
  from public.listening_segments
 group by program, test_set, test_id, part;

grant select on public.listening_test_catalog to anon, authenticated;

-- 3) Tiến độ nghe của học viên: 1 dòng / học viên / segment ----------------------------------
create table if not exists public.listening_progress (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid not null default auth.uid() references auth.users (id) on delete cascade,
  segment_id         uuid not null references public.listening_segments (id) on delete cascade,
  step1_correct      int  not null default 0,        -- số câu đúng ở bước chọn đáp án
  step1_total        int  not null default 0,
  dictation_done     boolean not null default false, -- đã điền đúng hết từ khóa
  completed_at       timestamptz,                    -- hoàn thành cả 2 bước (đã cộng +5 XP)
  updated_at         timestamptz not null default now(),
  constraint listening_progress_unique unique (user_id, segment_id)
);

create index if not exists listening_progress_user_idx on public.listening_progress (user_id);

drop trigger if exists listening_progress_touch on public.listening_progress;
create trigger listening_progress_touch
  before update on public.listening_progress
  for each row execute function public.listening_touch_updated_at();

alter table public.listening_progress enable row level security;

-- Chỉ chủ sở hữu được đọc / ghi tiến độ của mình
drop policy if exists "own select listening_progress" on public.listening_progress;
create policy "own select listening_progress" on public.listening_progress
  for select to authenticated using (user_id = auth.uid());

drop policy if exists "own insert listening_progress" on public.listening_progress;
create policy "own insert listening_progress" on public.listening_progress
  for insert to authenticated with check (user_id = auth.uid());

drop policy if exists "own update listening_progress" on public.listening_progress;
create policy "own update listening_progress" on public.listening_progress
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "own delete listening_progress" on public.listening_progress;
create policy "own delete listening_progress" on public.listening_progress
  for delete to authenticated using (user_id = auth.uid());

grant select, insert, update, delete on public.listening_progress to authenticated;

commit;
