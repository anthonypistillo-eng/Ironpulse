-- ============================================================================
-- IronPulse Cloud Sync — Supabase Setup Script (Run once in Supabase SQL Editor)
-- ============================================================================

create table if not exists public.ironpulse_clubs (
  club_code text primary key,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

-- Enable Row Level Security
alter table public.ironpulse_clubs enable row level security;

-- Allow IronPulse app clients (using your project's anon key) to read/write clubs
drop policy if exists "Allow IronPulse club sync" on public.ironpulse_clubs;
create policy "Allow IronPulse club sync"
  on public.ironpulse_clubs
  for all
  to anon, authenticated
  using (true)
  with check (true);
