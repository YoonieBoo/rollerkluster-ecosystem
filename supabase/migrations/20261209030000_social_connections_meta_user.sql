-- Instagram now connects through Facebook Login (new Meta apps can't use
-- Instagram Login). Meta's deauthorize / data-deletion callbacks identify the
-- person by their app-scoped Facebook user id, so keep it next to the
-- Instagram account id.
alter table public.social_connections
  add column if not exists meta_user_id text;
