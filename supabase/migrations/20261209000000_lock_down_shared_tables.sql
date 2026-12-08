-- Security fixes for the database shared by this app and RollerKluster ops.
-- Found in the 2026-12-08 end-to-end test:
--   * anyone (not logged in) could create / edit / delete campaigns, briefs and
--     acceptance criteria, and read / edit / create submissions;
--   * users could make themselves admin (users.role, user_metadata.role and
--     the auth trigger that copied it), verify themselves and set their rank;
--   * creators could read other creators' email, phone and LINE link code;
--   * brands could read every engagement (incl. other brands' fees);
--   * creator sign-up data and reports were readable without logging in.
--
-- Who may do what afterwards:
--   operator = public.users.role in ('brand','admin','campaign_manager')
--              (RollerKluster ops accounts and ecosystem brands are 'brand').
--   manage a campaign = its brand owner; any operator for campaigns with no
--              brand owner (created in RollerKluster); admins/campaign managers.
-- Campaigns, briefs and acceptance criteria stay publicly READABLE: the
-- RollerKluster creator-brief link is opened without logging in.

begin;

-- ---------------------------------------------------------------------------
-- 1. Role helpers: trust public.users only, never user_metadata (self-editable)
-- ---------------------------------------------------------------------------
create or replace function public.current_user_is_brand_or_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.users
    where id::text = auth.uid()::text
      and role in ('brand', 'admin', 'campaign_manager')
  );
$$;

create or replace function public.current_user_is_campaign_manager()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.users
    where id::text = auth.uid()::text
      and role in ('admin', 'campaign_manager', 'operation', 'operations')
  );
$$;

create or replace function public.current_user_can_manage_campaign(campaign_id_input text)
returns boolean language sql stable security definer set search_path = public as $$
  select public.current_user_is_campaign_manager()
    or exists (
      select 1 from public.campaigns c
      where c.id::text = campaign_id_input
        and (
          c.brand_owner_id = auth.uid()
          or (c.brand_owner_id is null and public.current_user_is_brand_or_admin())
        )
    );
$$;

-- Is this change being made by a signed-in user / anonymous request, or by
-- GoTrue's auth trigger acting on a user's own sign-up or profile edit?
-- (Service-role API routes and SQL run by the team are not restricted.)
create or replace function public.change_is_self_service()
returns boolean language sql stable as $$
  select coalesce(auth.role(), '') in ('authenticated', 'anon')
    or session_user = 'supabase_auth_admin';
$$;

-- ---------------------------------------------------------------------------
-- 2. users: nobody can give themselves a role, manager type or rank
-- ---------------------------------------------------------------------------
create or replace function public.protect_user_privileges()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not public.change_is_self_service() then
    return new;
  end if;

  if tg_op = 'INSERT' then
    -- Sign-up may only create creator or brand accounts.
    if coalesce(new.role, '') not in ('creator', 'brand') then
      new.role := 'brand';
    end if;
    return new;
  end if;

  new.role := old.role;
  new.campaign_manager_type := coalesce(old.campaign_manager_type, new.campaign_manager_type);
  -- The starting rank can be set once; after that it is earned (service role).
  new.creator_rank := coalesce(old.creator_rank, new.creator_rank);
  return new;
end;
$$;

drop trigger if exists protect_user_privileges on public.users;
create trigger protect_user_privileges
before insert or update on public.users
for each row execute function public.protect_user_privileges();

-- ---------------------------------------------------------------------------
-- 3. creator_profiles: creators cannot verify themselves, set their rank or
--    point notifications at someone else's LINE account
-- ---------------------------------------------------------------------------
create or replace function public.protect_creator_profile_review_fields()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not public.change_is_self_service() then
    return new;
  end if;

  if tg_op = 'INSERT' then
    -- An upsert of an existing profile arrives here first; the UPDATE branch
    -- below guards it, so only brand-new profiles are reset here.
    if exists (select 1 from public.creator_profiles p where p.user_id = new.user_id) then
      return new;
    end if;
    new.verification_status := 'pending_review';
    new.verified_by := null;
    new.verified_at := null;
    new.verification_notes := null;
    new.line_user_id := null;
    return new;
  end if;

  -- A creator may only move themselves back to pending review (e.g. after
  -- changing their social account), never to verified / rejected.
  if new.verification_status is distinct from old.verification_status
     and new.verification_status is distinct from 'pending_review' then
    new.verification_status := old.verification_status;
  end if;
  new.verified_by := old.verified_by;
  new.verified_at := old.verified_at;
  new.verification_notes := old.verification_notes;
  new.creator_rank := coalesce(old.creator_rank, new.creator_rank);
  -- LINE is linked by the LINE webhook (service role); a creator may only unlink.
  if new.line_user_id is not null then
    new.line_user_id := old.line_user_id;
  end if;
  return new;
end;
$$;

drop trigger if exists protect_creator_profile_review_fields on public.creator_profiles;
create trigger protect_creator_profile_review_fields
before insert or update on public.creator_profiles
for each row execute function public.protect_creator_profile_review_fields();

-- Other creators' contact details: drop "any signed-in user can read every
-- onboarded profile". Creators keep their own row; brands/admins keep the
-- directory policy. Everyone signed in gets this view without contact fields.
drop policy if exists "Authenticated users can view onboarded creator profiles" on public.creator_profiles;

create or replace view public.creator_directory as
select
  user_id, creator_name, display_name, nickname, platform, social_handle,
  social_profile_url, follower_count, engagement_rate, verification_status,
  creator_rank, onboarding_completed, university, faculty, bio,
  content_categories, content_types, creative_focus, experience_level,
  is_scholarship_student, additional_platforms, language, province, country,
  created_at, updated_at
from public.creator_profiles
where onboarding_completed = true;

revoke all on public.creator_directory from public, anon;
grant select on public.creator_directory to authenticated;

-- ---------------------------------------------------------------------------
-- 4. campaigns: no anonymous create / delete; operators manage their campaigns
-- ---------------------------------------------------------------------------
drop policy if exists "Allow public insert access to campaigns" on public.campaigns;
drop policy if exists "Allow public delete access to campaigns" on public.campaigns;

drop policy if exists "brands_insert_own_campaigns" on public.campaigns;
create policy "brands_insert_own_campaigns" on public.campaigns
for insert to authenticated
with check (
  public.current_user_is_brand_or_admin()
  and (brand_owner_id = auth.uid() or brand_owner_id is null)
);

drop policy if exists "operators_update_managed_campaigns" on public.campaigns;
create policy "operators_update_managed_campaigns" on public.campaigns
for update to authenticated
using (public.current_user_can_manage_campaign(id::text))
with check (public.current_user_can_manage_campaign(id::text));

drop policy if exists "operators_delete_managed_campaigns" on public.campaigns;
create policy "operators_delete_managed_campaigns" on public.campaigns
for delete to authenticated
using (public.current_user_can_manage_campaign(id::text));

-- ---------------------------------------------------------------------------
-- 5. briefs + acceptance_criteria: still public to read, managed to change
-- ---------------------------------------------------------------------------
drop policy if exists "Allow public insert access to briefs" on public.briefs;
drop policy if exists "Allow public update access to briefs" on public.briefs;
drop policy if exists "Allow public delete access to briefs" on public.briefs;

drop policy if exists "operators_insert_briefs" on public.briefs;
create policy "operators_insert_briefs" on public.briefs
for insert to authenticated
with check (public.current_user_can_manage_campaign(campaign_id::text));

drop policy if exists "operators_update_briefs" on public.briefs;
create policy "operators_update_briefs" on public.briefs
for update to authenticated
using (public.current_user_can_manage_campaign(campaign_id::text))
with check (public.current_user_can_manage_campaign(campaign_id::text));

drop policy if exists "operators_delete_briefs" on public.briefs;
create policy "operators_delete_briefs" on public.briefs
for delete to authenticated
using (public.current_user_can_manage_campaign(campaign_id::text));

drop policy if exists "Allow public insert access to acceptance_criteria" on public.acceptance_criteria;
drop policy if exists "Allow public update access to acceptance_criteria" on public.acceptance_criteria;
drop policy if exists "Allow public delete access to acceptance_criteria" on public.acceptance_criteria;

drop policy if exists "operators_insert_acceptance_criteria" on public.acceptance_criteria;
create policy "operators_insert_acceptance_criteria" on public.acceptance_criteria
for insert to authenticated
with check (public.current_user_can_manage_campaign(campaign_id::text));

drop policy if exists "operators_update_acceptance_criteria" on public.acceptance_criteria;
create policy "operators_update_acceptance_criteria" on public.acceptance_criteria
for update to authenticated
using (public.current_user_can_manage_campaign(campaign_id::text))
with check (public.current_user_can_manage_campaign(campaign_id::text));

drop policy if exists "operators_delete_acceptance_criteria" on public.acceptance_criteria;
create policy "operators_delete_acceptance_criteria" on public.acceptance_criteria
for delete to authenticated
using (public.current_user_can_manage_campaign(campaign_id::text));

-- ---------------------------------------------------------------------------
-- 6. submissions: signed-in only; creators submit as themselves, for review;
--    only people who manage the campaign can review
-- ---------------------------------------------------------------------------
drop policy if exists "Allow public insert submissions" on public.submissions;
drop policy if exists "Allow public read access to submissions" on public.submissions;
drop policy if exists "Allow public select submissions" on public.submissions;
drop policy if exists "Allow public update submissions" on public.submissions;

-- Kept readable to every signed-in user: the leaderboard and rank progress
-- are calculated from everyone's submissions.
drop policy if exists "authenticated_read_submissions" on public.submissions;
create policy "authenticated_read_submissions" on public.submissions
for select to authenticated
using (true);

drop policy if exists "creators_insert_own_submissions" on public.submissions;
create policy "creators_insert_own_submissions" on public.submissions
for insert to authenticated
with check (
  (
    creator_ref = auth.uid()::text
    and coalesce(status, 'pending_review') in ('pending_review', 'submitted', 'Pending Review')
  )
  or public.current_user_can_manage_campaign(campaign_id::text)
);

drop policy if exists "operators_update_submissions" on public.submissions;
create policy "operators_update_submissions" on public.submissions
for update to authenticated
using (public.current_user_can_manage_campaign(campaign_id::text))
with check (public.current_user_can_manage_campaign(campaign_id::text));

-- ---------------------------------------------------------------------------
-- 7. engagements: brands only see / change campaigns they manage
-- ---------------------------------------------------------------------------
drop policy if exists "Admin users can read all engagements" on public.engagements;
drop policy if exists "operators_read_managed_engagements" on public.engagements;
create policy "operators_read_managed_engagements" on public.engagements
for select to authenticated
using (public.current_user_can_manage_campaign(campaign_id));

drop policy if exists "brands_insert_engagements" on public.engagements;
create policy "brands_insert_engagements" on public.engagements
for insert to authenticated
with check (public.current_user_can_manage_campaign(campaign_id));

drop policy if exists "operators_update_managed_engagements" on public.engagements;
create policy "operators_update_managed_engagements" on public.engagements
for update to authenticated
using (public.current_user_can_manage_campaign(campaign_id))
with check (public.current_user_can_manage_campaign(campaign_id));

-- ---------------------------------------------------------------------------
-- 8. Sign-up form data, reports, reviews: not public
-- ---------------------------------------------------------------------------
drop policy if exists "Allow public read creator signups" on public.creator_signups;
drop policy if exists "Authenticated users can view creator signups" on public.creator_signups;
drop policy if exists "operators_read_creator_signups" on public.creator_signups;
create policy "operators_read_creator_signups" on public.creator_signups
for select to authenticated
using (public.current_user_is_brand_or_admin());
-- (The public sign-up form still inserts: "Allow public insert creator signups".)

drop policy if exists "Allow public read access to reports" on public.reports;
drop policy if exists "operators_read_reports" on public.reports;
create policy "operators_read_reports" on public.reports
for select to authenticated
using (public.current_user_is_brand_or_admin());

-- RollerKluster saves the campaign report from the browser; there was no
-- insert/update policy, so those saves failed.
drop policy if exists "operators_insert_reports" on public.reports;
create policy "operators_insert_reports" on public.reports
for insert to authenticated
with check (public.current_user_is_brand_or_admin());
drop policy if exists "operators_update_reports" on public.reports;
create policy "operators_update_reports" on public.reports
for update to authenticated
using (public.current_user_is_brand_or_admin())
with check (public.current_user_is_brand_or_admin());

drop policy if exists "Allow public read access to reviews" on public.reviews;
drop policy if exists "Allow authenticated insert reviews" on public.reviews;
drop policy if exists "Allow authenticated update reviews" on public.reviews;
drop policy if exists "operators_insert_reviews" on public.reviews;
create policy "operators_insert_reviews" on public.reviews
for insert to authenticated
with check (public.current_user_is_brand_or_admin());
drop policy if exists "operators_update_reviews" on public.reviews;
create policy "operators_update_reviews" on public.reviews
for update to authenticated
using (public.current_user_is_brand_or_admin())
with check (public.current_user_is_brand_or_admin());

commit;
