ALTER TABLE public.student_quiz_attempts
  ADD COLUMN IF NOT EXISTS quiz_id text,
  ADD COLUMN IF NOT EXISTS quiz_title text;
