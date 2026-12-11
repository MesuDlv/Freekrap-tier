-- =====================================================================
-- Freekrap Tier · esquema de Supabase (Paso 5)
-- Pégalo completo en Supabase → SQL Editor → New query → Run.
-- Es seguro volver a ejecutarlo: no borra datos.
--
-- Seguridad: las tablas están cerradas (nadie las lee ni escribe directo).
--  · Escribir  → solo mediante funciones que verifican nombre + código secreto.
--  · Leer      → solo mediante vistas públicas que NO exponen el código.
-- El código secreto nunca se guarda: solo su hash (sha256).
-- =====================================================================

-- ---------- Tablas ----------
create table if not exists public.profiles (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  name_key    text generated always as (lower(name)) stored,
  token_hash  text not null,
  created_at  timestamptz not null default now(),
  constraint profiles_name_format check (name ~ '^[A-Za-z0-9_.-]{3,20}$')
);
create unique index if not exists profiles_name_key_uidx on public.profiles (name_key);

create table if not exists public.tierlists (
  id          uuid primary key default gen_random_uuid(),
  profile_id  uuid not null references public.profiles(id) on delete cascade,
  category    text not null,
  description text not null default '',
  data        jsonb not null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint tierlists_category_format check (category ~ '^(a|g):[a-z0-9_-]{1,30}$'),
  constraint tierlists_description_len check (char_length(description) <= 500),
  constraint tierlists_data_size check (octet_length(data::text) <= 20000),
  unique (profile_id, category)
);

create table if not exists public.tierlist_versions (
  id          bigint generated always as identity primary key,
  tierlist_id uuid not null references public.tierlists(id) on delete cascade,
  version     int  not null,
  description text not null default '',
  data        jsonb not null,
  created_at  timestamptz not null default now(),
  unique (tierlist_id, version)
);

-- ---------- Cerrar las tablas ----------
alter table public.profiles          enable row level security;
alter table public.tierlists         enable row level security;
alter table public.tierlist_versions enable row level security;
revoke all on public.profiles, public.tierlists, public.tierlist_versions from anon, authenticated;

-- ---------- Utilidades ----------
create or replace function public.hash_token(p text)
returns text language sql immutable
as $$ select encode(sha256(convert_to(p, 'utf8')), 'hex') $$;

-- ---------- Funciones públicas (RPC) ----------
-- Reservar un nombre nuevo con su código secreto.
create or replace function public.claim_name(p_name text, p_token text)
returns text
language plpgsql security definer set search_path = public
as $$
begin
  if p_name is null or p_name !~ '^[A-Za-z0-9_.-]{3,20}$' then raise exception 'invalid_name'; end if;
  if p_token is null or p_token !~ '^[a-f0-9]{32}$' then raise exception 'invalid_token'; end if;
  begin
    insert into profiles (name, token_hash) values (p_name, hash_token(p_token));
  exception when unique_violation then
    raise exception 'name_taken';
  end;
  return p_name;
end $$;

-- Comprobar nombre + código (para entrar desde otro dispositivo). Devuelve el nombre tal como se reservó.
create or replace function public.login_check(p_name text, p_token text)
returns text
language plpgsql security definer set search_path = public
as $$
declare v_name text;
begin
  select name into v_name from profiles
   where name_key = lower(coalesce(p_name, '')) and token_hash = hash_token(coalesce(p_token, ''));
  if v_name is null then raise exception 'bad_credentials'; end if;
  return v_name;
end $$;

-- Publicar o actualizar la tier list de una categoría. Guarda además una versión.
create or replace function public.save_tierlist(
  p_name text, p_token text, p_category text, p_description text, p_data jsonb
) returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_pid uuid; v_tid uuid; v_ver int; v_last record; v_desc text; v_now timestamptz := now();
begin
  select id into v_pid from profiles
   where name_key = lower(coalesce(p_name, '')) and token_hash = hash_token(coalesce(p_token, ''));
  if v_pid is null then raise exception 'bad_credentials'; end if;

  if p_category is null or p_category !~ '^(a|g):[a-z0-9_-]{1,30}$' then raise exception 'invalid_category'; end if;
  v_desc := left(coalesce(p_description, ''), 500);
  if p_data is null or jsonb_typeof(p_data) <> 'object' or not (p_data ? 'rows') or not (p_data ? 'names')
     or octet_length(p_data::text) > 20000 then
    raise exception 'invalid_data';
  end if;

  insert into tierlists (profile_id, category, description, data, updated_at)
  values (v_pid, p_category, v_desc, p_data, v_now)
  on conflict (profile_id, category) do nothing
  returning id into v_tid;

  if v_tid is null then
    select id into v_tid from tierlists where profile_id = v_pid and category = p_category;
    select version, data, description into v_last from tierlist_versions
     where tierlist_id = v_tid order by version desc limit 1;
    if v_last.data is not distinct from p_data and v_last.description = v_desc then
      return jsonb_build_object('version', v_last.version, 'updated_at', v_now, 'changed', false);
    end if;
    update tierlists set description = v_desc, data = p_data, updated_at = v_now where id = v_tid;
  end if;

  select coalesce(max(version), 0) + 1 into v_ver from tierlist_versions where tierlist_id = v_tid;
  insert into tierlist_versions (tierlist_id, version, description, data, created_at)
  values (v_tid, v_ver, v_desc, p_data, v_now);

  return jsonb_build_object('version', v_ver, 'updated_at', v_now, 'changed', true);
end $$;

revoke all on function public.hash_token(text) from public, anon, authenticated;
grant execute on function public.claim_name(text, text)                          to anon, authenticated;
grant execute on function public.login_check(text, text)                         to anon, authenticated;
grant execute on function public.save_tierlist(text, text, text, text, jsonb)    to anon, authenticated;

-- ---------- Vistas de solo lectura ----------
create or replace view public.tierlists_public as
  select t.id, p.name, p.name_key, t.category, t.description, t.data, t.created_at, t.updated_at
    from public.tierlists t join public.profiles p on p.id = t.profile_id;

create or replace view public.tierlist_versions_public as
  select v.id, v.tierlist_id, p.name, p.name_key, t.category, v.version, v.description, v.data, v.created_at
    from public.tierlist_versions v
    join public.tierlists t on t.id = v.tierlist_id
    join public.profiles  p on p.id = t.profile_id;

grant select on public.tierlists_public, public.tierlist_versions_public to anon, authenticated;
