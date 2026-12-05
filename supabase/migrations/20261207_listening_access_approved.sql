-- FINN TOEIC — Khóa đề Nghe: chỉ học viên đã duyệt (status = 'approved') và giảng viên/admin được đọc.
-- Chạy SAU 20261206_listening_segments_progress.sql. Có thể chạy lại nhiều lần.
-- Thay chính sách "khách + học viên đọc đề đã công khai" bằng "học viên đã duyệt đọc đề đã công khai".

begin;

create or replace function public.is_approved_student()
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.profiles p
     where p.id = auth.uid() and p.status = 'approved'
  );
$$;

grant execute on function public.is_approved_student() to authenticated;

drop policy if exists "read published listening_segments" on public.listening_segments;
drop policy if exists "approved read published listening_segments" on public.listening_segments;
create policy "approved read published listening_segments" on public.listening_segments
  for select to authenticated using (is_published = true and public.is_approved_student());

revoke select on public.listening_segments from anon;
revoke select on public.listening_test_catalog from anon;

-- Học viên chưa duyệt / đã hủy tư cách không ghi được tiến độ nghe
drop policy if exists "approved write listening_progress" on public.listening_progress;
create policy "approved write listening_progress" on public.listening_progress
  as restrictive for insert to authenticated with check (public.is_approved_student() or public.is_staff());

commit;
