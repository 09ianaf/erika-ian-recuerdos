-- Erika & Ian — sección compartida "Planes juntos".
-- Ejecuta este archivo en Supabase > SQL Editor > Run.
-- Los dos usuarios activos pueden añadir, editar, completar y eliminar
-- lugares y planes sin activar el modo administrador.

create table if not exists public.couple_places (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 100),
  location_text text,
  note text,
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.couple_plans (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 100),
  description text,
  completed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.couple_places enable row level security;
alter table public.couple_plans enable row level security;

-- Concede acceso a través de la Data API; RLS limita el acceso
-- únicamente a usuarios autenticados que tengan un perfil activo.
grant usage on schema public to authenticated;
grant select, insert, update, delete on public.couple_places to authenticated;
grant select, insert, update, delete on public.couple_plans to authenticated;

drop policy if exists "active members manage couple places" on public.couple_places;
create policy "active members manage couple places"
on public.couple_places
for all to authenticated
using (public.is_active_member())
with check (public.is_active_member());

drop policy if exists "active members manage couple plans" on public.couple_plans;
create policy "active members manage couple plans"
on public.couple_plans
for all to authenticated
using (public.is_active_member())
with check (public.is_active_member());

create index if not exists couple_places_created_at_idx
on public.couple_places(created_at desc);

create index if not exists couple_plans_completed_created_idx
on public.couple_plans(completed, created_at desc);
