-- Giao bài tập theo lớp: bảng assignments (bài được giao) + assignment_submissions (bài nộp).
-- Chạy trong Supabase SQL Editor. Cần đã chạy 20261205 (is_staff) và 20261207 (is_approved_student).

begin;

create table if not exists public.assignments (
  id              uuid primary key default gen_random_uuid(),
  title           text not null,
  source_label    text,                              -- VD: "Bài 9: Khung thì hiện tại" / "Bộ hỗn hợp MIX-03"
  question_ids    text[] not null,                   -- id câu hỏi (pq-123) đã bốc sẵn, cả lớp làm cùng 1 đề
  target_classes  text[] not null,                   -- VD: {'T16'} hoặc {'T12','T15'}
  due_at          timestamptz,
  is_active       boolean not null default true,
  created_by      uuid references auth.users(id) on delete set null,
  created_at      timestamptz not null default now()
);

create table if not exists public.assignment_submissions (
  assignment_id uuid not null references public.assignments(id) on delete cascade,
  user_id       uuid not null references auth.users(id) on delete cascade,
  correct       int  not null check (correct >= 0),
  total         int  not null check (total > 0),
  submitted_at  timestamptz not null default now(),
  primary key (assignment_id, user_id)
);

create index if not exists assignment_submissions_user_idx on public.assignment_submissions(user_id);

alter table public.assignments            enable row level security;
alter table public.assignment_submissions enable row level security;

-- Lớp của người đang đăng nhập (so khớp không phân biệt hoa thường)
create or replace function public.my_class_code()
returns text
language sql stable security definer set search_path = public
as $$
  select upper(btrim(coalesce(p.class_code, ''))) from public.profiles p where p.id = auth.uid();
$$;
grant execute on function public.my_class_code() to authenticated;

-- Giảng viên: toàn quyền
drop policy if exists "staff all assignments" on public.assignments;
create policy "staff all assignments" on public.assignments
  for all to authenticated using (public.is_staff()) with check (public.is_staff());

-- Học viên đã duyệt: chỉ thấy bài đang mở của lớp mình
drop policy if exists "student read own class assignments" on public.assignments;
create policy "student read own class assignments" on public.assignments
  for select to authenticated
  using (is_active and public.is_approved_student() and public.my_class_code() = any (
    select upper(btrim(c)) from unnest(target_classes) c));

drop policy if exists "staff select submissions" on public.assignment_submissions;
create policy "staff select submissions" on public.assignment_submissions
  for select to authenticated using (public.is_staff());

drop policy if exists "student read own submissions" on public.assignment_submissions;
create policy "student read own submissions" on public.assignment_submissions
  for select to authenticated using (user_id = auth.uid());

-- Học viên chỉ nộp được cho bài của lớp mình, đúng tên mình; nộp 1 lần (lần đầu tính)
drop policy if exists "student submit own" on public.assignment_submissions;
create policy "student submit own" on public.assignment_submissions
  for insert to authenticated
  with check (
    user_id = auth.uid() and public.is_approved_student()
    and exists (
      select 1 from public.assignments a
       where a.id = assignment_id and a.is_active
         and public.my_class_code() = any (select upper(btrim(c)) from unnest(a.target_classes) c))
  );

grant select, insert, update, delete on public.assignments to authenticated;
grant select, insert on public.assignment_submissions to authenticated;
grant delete on public.assignment_submissions to authenticated;  -- chỉ giảng viên xóa được (RLS bên dưới)

drop policy if exists "staff delete submissions" on public.assignment_submissions;
create policy "staff delete submissions" on public.assignment_submissions
  for delete to authenticated using (public.is_staff());

commit;
