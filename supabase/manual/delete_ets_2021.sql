-- XÓA BỘ ĐỀ "ETS 2021" khỏi listening_segments (KHÔNG khôi phục được).
-- Chỉ nhắm đúng test_set = 'ETS 2021'. ETS 2023 / 2024 / 2026 không bị đụng tới.
-- Tiến độ học viên của các segment này (listening_progress) tự xóa theo (on delete cascade).
--
-- Cách chạy trong Supabase SQL Editor:
--   1) Chạy riêng KHỐI 1 để xem số dòng sẽ xóa (dự kiến 270 segment = 5 Test x 54).
--   2) Nếu đúng, chạy KHỐI 2.

-- KHỐI 1: xem trước (không xóa gì)
select test_set, test_id, count(*) as segments,
       (select count(*) from public.listening_progress p
          join public.listening_segments s2 on s2.id = p.segment_id
         where s2.test_set = s.test_set and s2.test_id = s.test_id) as progress_rows
from public.listening_segments s
where test_set = 'ETS 2021'
group by test_set, test_id
order by test_id;

-- KHỐI 2: xóa (trong 1 giao dịch; nếu số dòng khác 270 thì tự hủy)
begin;
do $$
declare n int;
begin
  delete from public.listening_segments where test_set = 'ETS 2021';
  get diagnostics n = row_count;
  raise notice 'Đã xóa % segment ETS 2021', n;
  if n > 270 then
    raise exception 'Số dòng xóa (%) lớn hơn dự kiến 270, hủy toàn bộ.', n;
  end if;
end $$;
commit;

-- Kiểm tra lại: phải còn đúng các bộ khác
select test_set, count(*) from public.listening_segments group by test_set order by test_set;
