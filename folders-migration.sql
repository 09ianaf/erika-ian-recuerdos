-- Erika & Ian: carpetas de fotos y vídeos.
-- Ejecuta este archivo en Supabase > SQL Editor después del SQL principal.

create table if not exists public.memory_folders (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 90),
  description text,
  memory_date date not null,
  location_text text,
  latitude double precision,
  longitude double precision,
  cover_image_url text,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

alter table public.memories
  add column if not exists folder_id uuid references public.memory_folders(id) on delete set null;

alter table public.memory_folders enable row level security;
grant select, insert, update, delete on public.memory_folders to authenticated;

drop policy if exists "active members read memory folders" on public.memory_folders;
create policy "active members read memory folders"
on public.memory_folders for select to authenticated
using (public.is_active_member());

drop policy if exists "admins manage memory folders" on public.memory_folders;
create policy "admins manage memory folders"
on public.memory_folders for all to authenticated
using (public.is_site_admin())
with check (public.is_site_admin() and created_by = (select auth.uid()));

create index if not exists memories_folder_id_idx on public.memories(folder_id);
create index if not exists memory_folders_memory_date_idx on public.memory_folders(memory_date desc);
