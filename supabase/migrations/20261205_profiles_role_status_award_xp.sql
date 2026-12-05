-- FINN TOEIC — phân quyền (role), trạng thái học viên (status) và cộng XP an toàn.
-- Chạy thủ công trong Supabase SQL Editor. Có thể chạy lại nhiều lần (idempotent).
-- Code web chạy được cả KHI CHƯA chạy file này (tự fallback), nên có thể chạy sau khi preview đã deploy.

begin;

-- 1) Cột mới ----------------------------------------------------------------
alter table public.profiles add column if not exists role   text not null default 'student';
alter table public.profiles add column if not exists status text not null default 'pending';

alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add  constraint profiles_role_check   check (role   in ('student', 'teacher', 'admin'));
alter table public.profiles drop constraint if exists profiles_status_check;
alter table public.profiles add  constraint profiles_status_check check (status in ('pending', 'approved', 'revoked'));

-- Giữ nguyên dữ liệu cũ: học viên đã duyệt (is_approved = true) -> 'approved'
update public.profiles set status = 'approved' where is_approved is true and status = 'pending';

-- Tài khoản giảng viên chính
update public.profiles
   set role = 'admin', status = 'approved', is_approved = true
 where lower(email) = 'thinhho004@gmail.com';

-- 2) Hàm kiểm tra quyền (security definer để không bị RLS đệ quy) -------------
create or replace function public.is_staff()
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.profiles p
     where p.id = auth.uid() and p.role in ('teacher', 'admin')
  );
$$;

create or replace function public.is_revoked()
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.profiles p
     where p.id = auth.uid() and p.status = 'revoked'
  );
$$;

grant execute on function public.is_staff()   to authenticated;
grant execute on function public.is_revoked() to authenticated;

-- 3) Chặn học viên tự nâng quyền / tự duyệt / tự cộng XP khi đã bị hủy ---------
create or replace function public.profiles_protect_columns()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  -- SQL Editor / service role (không có auth.uid()) và giảng viên: cho phép mọi thay đổi
  if auth.uid() is null or public.is_staff() then
    return new;
  end if;

  if tg_op = 'INSERT' then
    new.role := 'student';
    new.status := 'pending';
    new.is_approved := false;
    return new;
  end if;

  new.role := old.role;
  new.status := old.status;
  new.is_approved := old.is_approved;
  if old.status = 'revoked' then
    new.total_xp := old.total_xp;
    new.streak_days := old.streak_days;
    new.last_study_date := old.last_study_date;
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_protect_columns on public.profiles;
create trigger profiles_protect_columns
  before insert or update on public.profiles
  for each row execute function public.profiles_protect_columns();

-- 4) RLS: giảng viên xem/sửa toàn bộ, học viên bị hủy không ghi được nhật ký ----
-- (Chỉ THÊM policy; không xóa policy hiện có.)
alter table public.profiles   enable row level security;
alter table public.study_logs enable row level security;

drop policy if exists "staff select all profiles" on public.profiles;
create policy "staff select all profiles" on public.profiles
  for select to authenticated using (public.is_staff());

drop policy if exists "staff update all profiles" on public.profiles;
create policy "staff update all profiles" on public.profiles
  for update to authenticated using (public.is_staff()) with check (public.is_staff());

drop policy if exists "staff select all study_logs" on public.study_logs;
create policy "staff select all study_logs" on public.study_logs
  for select to authenticated using (public.is_staff());

drop policy if exists "revoked cannot insert study_logs" on public.study_logs;
create policy "revoked cannot insert study_logs" on public.study_logs
  as restrictive for insert to authenticated with check (not public.is_revoked());

-- 5) Cộng XP nguyên tử (tránh ghi đè khi thao tác nhanh / nhiều tab) ------------
create or replace function public.award_xp(
  p_delta int,
  p_activity_type text,
  p_topic text,
  p_score int,
  p_total_questions int,
  p_today date default current_date
)
returns table (total_xp int, streak_days int, last_study_date text)
language plpgsql security definer set search_path = public
as $$
declare
  uid uuid := auth.uid();
  prof public.profiles%rowtype;
  new_streak int;
  last_day date;
begin
  if uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  insert into public.profiles (id, email)
    select uid, (select email from auth.users where id = uid)
    on conflict (id) do nothing;

  select * into prof from public.profiles where id = uid for update;

  if prof.status = 'revoked' then
    raise exception 'account_revoked' using errcode = '42501';
  end if;

  p_delta := greatest(0, least(coalesce(p_delta, 0), 100));  -- chặn giá trị bất thường

  last_day := nullif(prof.last_study_date::text, '')::date;  -- chạy được dù cột là date hay text

  if last_day = p_today then
    new_streak := coalesce(prof.streak_days, 0);
  elsif last_day = p_today - 1 then
    new_streak := coalesce(prof.streak_days, 0) + 1;
  else
    new_streak := 1;
  end if;

  update public.profiles p
     set total_xp = coalesce(p.total_xp, 0) + p_delta,
         streak_days = new_streak,
         last_study_date = p_today,
         updated_at = now()
   where p.id = uid;

  insert into public.study_logs (user_id, activity_type, topic, score, total_questions)
  values (uid, p_activity_type, coalesce(p_topic, 'Tất cả chủ đề'), p_score, p_total_questions);

  return query
    select p.total_xp, p.streak_days, p.last_study_date::text from public.profiles p where p.id = uid;
end;
$$;

revoke all on function public.award_xp(int, text, text, int, int, date) from public;
grant execute on function public.award_xp(int, text, text, int, int, date) to authenticated;

commit;
