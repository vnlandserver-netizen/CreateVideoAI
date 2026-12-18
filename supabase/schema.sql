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

-- Ensure signed-in Data API requests can resolve the public schema even when
-- a project has tightened default schema privileges. Table grants and RLS
-- below still control actual access.
grant usage on schema public to authenticated;

-- Explicit Data API permissions are required on newer Supabase projects.
-- Keep the table inaccessible to anonymous clients; authenticated CRUD is
-- still constrained by the per-user RLS policies below.
revoke all on table public.stickforge_projects from anon;
grant select, insert, update, delete on table public.stickforge_projects to authenticated;

drop policy if exists "Users can read their own Stickforge projects" on public.stickforge_projects;
create policy "Users can read their own Stickforge projects"
  on public.stickforge_projects for select to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can insert their own Stickforge projects" on public.stickforge_projects;
create policy "Users can insert their own Stickforge projects"
  on public.stickforge_projects for insert to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users can update their own Stickforge projects" on public.stickforge_projects;
create policy "Users can update their own Stickforge projects"
  on public.stickforge_projects for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete their own Stickforge projects" on public.stickforge_projects;
create policy "Users can delete their own Stickforge projects"
  on public.stickforge_projects for delete to authenticated
  using (auth.uid() = user_id);
