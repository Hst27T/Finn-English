-- Giảng viên xóa hẳn 1 học viên khỏi hệ thống (xóa tài khoản đăng nhập + hồ sơ + toàn bộ lịch sử học).
-- KHÔNG THỂ KHÔI PHỤC. Học viên muốn học lại phải đăng ký mới. Chạy trong Supabase SQL Editor.

begin;

create or replace function public.admin_delete_student(p_user_id uuid)
returns void
language plpgsql security definer set search_path = public, auth
as $$
declare
  target_role text;
begin
  if auth.uid() is null or not public.is_staff() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_user_id = auth.uid() then
    raise exception 'cannot_delete_self' using errcode = '42501';
  end if;

  select role into target_role from public.profiles where id = p_user_id;
  if target_role in ('teacher', 'admin') then
    raise exception 'cannot_delete_staff' using errcode = '42501';
  end if;

  -- Dọn dữ liệu của học viên (các bảng khác có FK on delete cascade sẽ tự xóa theo auth.users)
  delete from public.assignment_submissions where user_id = p_user_id;
  delete from public.listening_progress     where user_id = p_user_id;
  delete from public.study_logs             where user_id = p_user_id;
  delete from public.profiles               where id      = p_user_id;
  delete from auth.users                    where id      = p_user_id;
end;
$$;

revoke all on function public.admin_delete_student(uuid) from public, anon;
grant execute on function public.admin_delete_student(uuid) to authenticated;

commit;
