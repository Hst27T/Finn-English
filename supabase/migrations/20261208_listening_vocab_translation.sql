-- FINN TOEIC — Giải thích từ khóa + bản dịch tiếng Việt cho từng câu/đoạn Nghe.
-- Chạy SAU 20261206_listening_segments_progress.sql (và 20261207). Có thể chạy lại nhiều lần.
-- Giao diện chỉ hiện hai phần này sau khi học viên làm xong cả Bước 1 (chọn đáp án) và Bước 2 (nghe chép).

begin;

alter table public.listening_segments
  add column if not exists vocab_notes   jsonb not null default '[]'::jsonb,  -- [{term, ipa, pos, meaning_vi, tip}]
  add column if not exists transcript_vi text;                               -- dịch transcript + câu hỏi + 4 lựa chọn

alter table public.listening_segments drop constraint if exists listening_segments_vocab_notes_array;
alter table public.listening_segments
  add constraint listening_segments_vocab_notes_array check (jsonb_typeof(vocab_notes) = 'array');

comment on column public.listening_segments.vocab_notes is
  'Giải thích từ/cụm bị đục lỗ: [{"term":"push back","ipa":"/pʊʃ bæk/","pos":"phr. v.","meaning_vi":"lùi lịch, hoãn","tip":"nối âm push‿back"}]';
comment on column public.listening_segments.transcript_vi is
  'Bản dịch tiếng Việt toàn bài (transcript, câu hỏi, lựa chọn). Chỉ hiện sau khi học viên xong cả 2 bước.';

commit;

-- Báo PostgREST nạp lại schema để web đọc được cột mới ngay
notify pgrst, 'reload schema';
