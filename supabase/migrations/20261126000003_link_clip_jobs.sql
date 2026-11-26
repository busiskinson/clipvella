-- Paste a link, get clips: a quick metadata check and the full link-to-clips pipeline (both run on the worker).
alter type public.job_type add value if not exists 'check_link';
alter type public.job_type add value if not exists 'clip_link';
