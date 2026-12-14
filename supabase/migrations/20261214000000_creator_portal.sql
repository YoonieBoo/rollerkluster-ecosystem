-- Creator portal redesign: withdrawals, Contact Brand messages, AI audience
-- insights and the public media kit.
--
-- Additive only: new tables and new nullable columns. Nothing existing is
-- changed, so the RollerKluster ops app keeps working.
--
-- RLS is on with NO policies on the new tables: only the service role
-- (server API routes, which check who is calling) can read or write them.
begin;

-- A creator asks to be paid out; a RollerKluster campaign manager sends the
-- PromptPay transfer by hand and marks the request paid. The app never moves
-- money itself.
create table if not exists public.withdrawals (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid not null references auth.users (id) on delete cascade,
  amount numeric(12, 2) not null check (amount > 0),
  withholding_tax numeric(12, 2) not null default 0 check (withholding_tax >= 0),
  net_amount numeric(12, 2) not null check (net_amount >= 0),
  promptpay_id text not null,
  account_name text not null,
  status text not null default 'requested' check (status in ('requested', 'paid', 'rejected')),
  note text,
  transfer_reference text,
  requested_at timestamptz not null default now(),
  processed_at timestamptz,
  processed_by uuid references auth.users (id) on delete set null
);
create index if not exists withdrawals_creator_idx on public.withdrawals (creator_id, requested_at desc);
create index if not exists withdrawals_status_idx on public.withdrawals (status, requested_at);

alter table public.withdrawals enable row level security;
revoke all on public.withdrawals from anon, authenticated;

-- Contact Brand: one thread per (campaign, creator).
create table if not exists public.campaign_messages (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns (id) on delete cascade,
  creator_id uuid not null references auth.users (id) on delete cascade,
  sender_id uuid references auth.users (id) on delete set null,
  sender_role text not null check (sender_role in ('creator', 'brand')),
  body text not null check (char_length(body) between 1 and 4000),
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index if not exists campaign_messages_thread_idx on public.campaign_messages (campaign_id, creator_id, created_at);
create index if not exists campaign_messages_creator_idx on public.campaign_messages (creator_id, created_at desc);

alter table public.campaign_messages enable row level security;
revoke all on public.campaign_messages from anon, authenticated;

-- AI audience snapshot (persona, locations, keywords), generated on request.
create table if not exists public.creator_ai_insights (
  creator_id uuid primary key references auth.users (id) on delete cascade,
  persona_title text,
  persona_text text,
  locations_title text,
  locations_text text,
  keywords text[] not null default '{}',
  strengths text[] not null default '{}',
  audience_source text,
  model text,
  generated_at timestamptz not null default now()
);

alter table public.creator_ai_insights enable row level security;
revoke all on public.creator_ai_insights from anon, authenticated;

-- Public media kit link (/m/<slug>), shown only when the creator turns it on.
alter table public.creator_profiles
  add column if not exists media_kit_public boolean not null default false,
  add column if not exists media_kit_slug text;
create unique index if not exists creator_profiles_media_kit_slug_key
  on public.creator_profiles (lower(media_kit_slug))
  where media_kit_slug is not null;

commit;
