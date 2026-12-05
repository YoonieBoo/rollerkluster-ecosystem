-- Which training modules each creator has completed. Module content lives
-- in the app (lib/mock-data.ts trainingModules); only progress is stored.
create table if not exists public.creator_training_completions (
  creator_id uuid not null references auth.users (id) on delete cascade,
  module_id text not null,
  completed_at timestamptz not null default now(),
  primary key (creator_id, module_id)
);

alter table public.creator_training_completions enable row level security;

drop policy if exists "creators_read_own_training" on public.creator_training_completions;
create policy "creators_read_own_training"
on public.creator_training_completions
for select
to authenticated
using (creator_id = auth.uid());

drop policy if exists "creators_insert_own_training" on public.creator_training_completions;
create policy "creators_insert_own_training"
on public.creator_training_completions
for insert
to authenticated
with check (creator_id = auth.uid());

-- Brands / campaign managers can see training progress for readiness.
drop policy if exists "brands_read_training" on public.creator_training_completions;
create policy "brands_read_training"
on public.creator_training_completions
for select
to authenticated
using (
  exists (
    select 1 from public.users
    where users.id = auth.uid() and users.role in ('brand', 'admin')
  )
);
