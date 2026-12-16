-- Nationality, asked in creator onboarding (replaces the old "Language" question).
-- Additive, optional column.
alter table public.creator_profiles
  add column if not exists nationality text;
