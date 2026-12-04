ALTER TABLE public.black_settings ALTER COLUMN audience_mode SET DEFAULT 'black_tag';
UPDATE public.black_settings SET audience_mode = 'black_tag', updated_at = now() WHERE id = 1;
