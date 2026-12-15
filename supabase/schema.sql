-- ============================================================
-- BMR Auto Repair — esquema de base de datos (Supabase / PostgreSQL)
-- Cómo usarlo: Supabase → SQL Editor → New query → pega todo → Run.
-- Se puede correr más de una vez sin romper nada.
-- ============================================================

-- ---------- Citas ----------
create table if not exists public.appointments (
  id                  uuid primary key default gen_random_uuid(),
  created_at          timestamptz not null default now(),
  status              text not null default 'new'
                      check (status in ('new', 'contacted', 'confirmed', 'in_shop', 'done', 'cancelled', 'no_show')),
  source              text not null default 'website' check (source in ('website', 'phone', 'walk_in')),
  language            text not null default 'es' check (language in ('es', 'en')),

  name                text not null check (char_length(name) between 2 and 80),
  phone               text not null check (phone ~ '^\+1[0-9]{10}$'),
  email               text check (email is null or char_length(email) <= 120),
  contact_preference  text not null check (contact_preference in ('call', 'text', 'whatsapp')),

  vehicle_year        smallint not null check (vehicle_year between 1980 and 2100),
  vehicle_make        text not null check (char_length(vehicle_make) between 1 and 40),
  vehicle_model       text not null check (char_length(vehicle_model) between 1 and 40),

  service             text not null check (service in ('emissions', 'diagnostic', 'brakes', 'suspension', 'tuneup',
                                                       'rebuild', 'electrical', 'programming', 'other')),
  description         text check (description is null or char_length(description) <= 600),

  preferred_date      date not null,
  preferred_time      time not null,
  confirmed_at        timestamptz,          -- se llena desde el panel cuando el taller confirma
  shop_notes          text,                 -- notas internas del taller

  ip_hash             text                  -- huella anónima para limitar envíos (no es la IP real)
);

create index if not exists appointments_created_idx on public.appointments (created_at desc);
create index if not exists appointments_date_idx    on public.appointments (preferred_date, preferred_time);
create index if not exists appointments_status_idx  on public.appointments (status);
create index if not exists appointments_ip_idx      on public.appointments (ip_hash, created_at desc);

-- ---------- Solicitudes de empleo (mecánicos) ----------
create table if not exists public.mechanic_applications (
  id                  uuid primary key default gen_random_uuid(),
  created_at          timestamptz not null default now(),
  status              text not null default 'new'
                      check (status in ('new', 'reviewing', 'interview', 'hired', 'rejected')),
  language            text not null default 'es' check (language in ('es', 'en')),

  name                text not null check (char_length(name) between 2 and 80),
  phone               text not null check (phone ~ '^\+1[0-9]{10}$'),
  email               text check (email is null or char_length(email) <= 120),
  city                text not null check (char_length(city) between 1 and 60),

  years_experience    text not null check (years_experience in ('0-1', '1-3', '3-5', '5-10', '10+')),
  availability        text not null check (availability in ('full_time', 'part_time', 'flexible')),
  own_tools           text not null check (own_tools in ('complete', 'partial', 'none')),
  specialties         text[] not null check (cardinality(specialties) between 1 and 10),
  languages           text not null check (languages in ('es', 'en', 'es_en')),
  certifications      text check (certifications is null or char_length(certifications) <= 120),
  message             text check (message is null or char_length(message) <= 600),
  shop_notes          text,

  ip_hash             text
);

create index if not exists mechanic_created_idx on public.mechanic_applications (created_at desc);
create index if not exists mechanic_status_idx  on public.mechanic_applications (status);
create index if not exists mechanic_ip_idx      on public.mechanic_applications (ip_hash, created_at desc);

-- ---------- Seguridad ----------
-- RLS activado y SIN políticas: nadie con la llave pública (anon) ni usuarios normales
-- puede leer ni escribir. Solo la función de Netlify, con la service_role key, entra.
alter table public.appointments          enable row level security;
alter table public.mechanic_applications enable row level security;

revoke all on public.appointments          from anon, authenticated;
revoke all on public.mechanic_applications from anon, authenticated;

-- Supabase pide permisos explícitos para exponer tablas por la Data API (proyectos nuevos).
grant select, insert, update on public.appointments          to service_role;
grant select, insert, update on public.mechanic_applications to service_role;

-- Más adelante, el panel del taller tendrá políticas para los usuarios de David y Alex.
