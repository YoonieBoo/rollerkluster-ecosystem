-- Creator feedback round (Dec 2026):
--   1. Creators can list more than one social platform.
--   2. Each engagement can carry the fee the creator earns (Revenue tab).
--   3. Creators can see open campaigns so they can request to join them
--      (a request is an engagement with status = 'requested', inserted by
--      the /api/engagements/request route with the service role).

-- 1. Extra social platforms beyond the primary one. The primary platform
--    stays in platform / social_handle / follower_count because
--    RollerKluster and the matching engine read those columns.
--    Shape: [{ "platform": "TikTok", "handle": "@me", "url": "https://...", "followers": 1200 }]
alter table public.creator_profiles
  add column if not exists additional_platforms jsonb not null default '[]'::jsonb;

-- 2. Fee (THB) the creator is paid for this engagement. Null = not set yet.
alter table public.engagements
  add column if not exists fee numeric(12, 2);

-- 3. Creators may read campaigns that are open for participation, not only
--    the ones they were invited to. Brands still only see their own.
create or replace function public.current_user_is_creator()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.users
    where users.id = auth.uid()
      and users.role = 'creator'
  );
$$;

drop policy if exists "creators_select_open_campaigns" on public.campaigns;
create policy "creators_select_open_campaigns"
on public.campaigns
for select
to authenticated
using (
  status in ('pending', 'active', 'open')
  and public.current_user_is_creator()
);
