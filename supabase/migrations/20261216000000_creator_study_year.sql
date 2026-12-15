-- Year of study, asked in the combined creator sign-up (was only on the
-- rollerkluster.com form). Additive, optional column.
alter table public.creator_profiles
  add column if not exists study_year text;
