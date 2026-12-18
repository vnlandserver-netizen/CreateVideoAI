-- STICKFORGE AI Cloud Sync schema.
-- Run this in Supabase SQL Editor after creating a Supabase project.

create table if not exists public.stickforge_projects (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  name text not null check (char_length(name) between 1 and 120),
  payload jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists stickforge_projects_user_updated_idx
  on public.stickforge_projects (user_id, updated_at desc);

alter table public.stickforge_projects enable row level security;

drop policy if exists "Users can read their own Stickforge projects" on public.stickforge_projects;
create policy "Users can read their own Stickforge projects"
  on public.stickforge_projects for select
  using (auth.uid() = user_id);

drop policy if exists "Users can insert their own Stickforge projects" on public.stickforge_projects;
create policy "Users can insert their own Stickforge projects"
  on public.stickforge_projects for insert
  with check (auth.uid() = user_id);

drop policy if exists "Users can update their own Stickforge projects" on public.stickforge_projects;
create policy "Users can update their own Stickforge projects"
  on public.stickforge_projects for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete their own Stickforge projects" on public.stickforge_projects;
create policy "Users can delete their own Stickforge projects"
  on public.stickforge_projects for delete
  using (auth.uid() = user_id);
