-- Creators connect their Instagram (Business/Creator) and TikTok accounts so
-- follower counts and per-post metrics are fetched automatically instead of
-- typed in by hand.
--
-- Access tokens live here, encrypted by the app (AES-GCM) before they are
-- stored. RLS is on with NO policies: only the service role (server routes)
-- can read or write this table — never a browser.
begin;

create table if not exists public.social_connections (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid not null references auth.users (id) on delete cascade,
  platform text not null check (platform in ('instagram', 'tiktok')),
  external_user_id text not null,
  username text,
  access_token_enc text not null,
  refresh_token_enc text,
  token_expires_at timestamptz,
  refresh_expires_at timestamptz,
  scopes text,
  follower_count integer,
  connected_at timestamptz not null default now(),
  last_synced_at timestamptz,
  last_error text,
  unique (creator_id, platform)
);

alter table public.social_connections enable row level security;
revoke all on public.social_connections from anon, authenticated;

-- Where a submission's numbers came from, so screens can say
-- "from Instagram, updated …" and the sync knows which post it matched.
alter table public.submissions
  add column if not exists external_media_id text,
  add column if not exists metrics_source text,
  add column if not exists metrics_synced_at timestamptz;

commit;
