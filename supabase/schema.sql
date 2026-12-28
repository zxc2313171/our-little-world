-- Secure Our Little World MVP schema.
-- Run once in Supabase SQL Editor. Enable Authentication -> Sign In / Providers -> Anonymous first.
create extension if not exists pgcrypto;

create table if not exists public.rooms (
  id uuid primary key default gen_random_uuid(),
  room_code text not null unique check (room_code ~ '^[A-Z0-9-]{4,24}$'),
  title text not null default 'Our Little World',
  created_at timestamptz not null default now()
);
create table if not exists public.room_members (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  display_name text not null,
  user_id uuid references auth.users(id) on delete cascade,
  joined_at timestamptz not null default now(),
  unique(room_id, display_name)
);
alter table public.room_members add column if not exists user_id uuid references auth.users(id) on delete cascade;
create unique index if not exists room_members_room_user_uidx on public.room_members(room_id,user_id) where user_id is not null;

create table if not exists public.widget_state (
  room_code text primary key,
  state jsonb not null default '{}'::jsonb,
  updated_by text not null default '',
  updated_at timestamptz not null default now()
);
create table if not exists public.notes (
  id uuid primary key default gen_random_uuid(),
  room_code text not null,
  text text not null check (char_length(text) between 1 and 2000),
  author text not null default '',
  created_at timestamptz not null default now()
);
create table if not exists public.memories (
  id uuid primary key default gen_random_uuid(),
  room_code text not null,
  text text not null check (char_length(text) between 1 and 3000),
  author text not null default '',
  created_at timestamptz not null default now()
);
create table if not exists public.moods (
  id uuid primary key default gen_random_uuid(),
  room_code text not null,
  mood text not null,
  author text not null default '',
  created_at timestamptz not null default now()
);
create table if not exists public.pets (
  id uuid primary key default gen_random_uuid(),
  room_code text not null unique,
  name text not null default 'Плюшик',
  level integer not null default 1 check(level between 1 and 100),
  hunger integer not null default 0 check(hunger between 0 and 100),
  mood text not null default 'Счастлив',
  updated_at timestamptz not null default now()
);
create table if not exists public.wishlist_items (
  id uuid primary key default gen_random_uuid(),
  room_code text not null,
  text text not null check(char_length(text) between 1 and 300),
  completed boolean not null default false,
  created_by text not null default '',
  created_at timestamptz not null default now()
);
create table if not exists public.canvas_items (
  id uuid primary key default gen_random_uuid(),
  room_code text not null,
  kind text not null check(kind in ('text','drawing','image','sticker')),
  content text not null,
  created_by text not null default '',
  created_at timestamptz not null default now()
);
create table if not exists public.presence_status (
  room_code text not null,
  display_name text not null,
  status text not null,
  activity text not null,
  city text,
  music text,
  shared_distance text,
  updated_at timestamptz not null default now(),
  primary key(room_code, display_name)
);

create index if not exists notes_room_created_idx on public.notes(room_code, created_at desc);
create index if not exists memories_room_created_idx on public.memories(room_code, created_at desc);
create index if not exists moods_room_created_idx on public.moods(room_code, created_at desc);
create index if not exists wishlist_room_created_idx on public.wishlist_items(room_code, created_at desc);

create or replace function public.is_room_member(p_room_code text)
returns boolean language sql stable security definer set search_path=public
as $$
  select exists (
    select 1 from public.room_members m
    join public.rooms r on r.id=m.room_id
    where r.room_code=p_room_code and m.user_id=auth.uid()
  );
$$;

create or replace function public.join_room(p_room_code text, p_display_name text)
returns jsonb language plpgsql security definer set search_path=public
as $$
declare v_room public.rooms%rowtype; v_count integer; v_uid uuid;
begin
  v_uid := auth.uid();
  if v_uid is null then raise exception 'Sign in is required'; end if;
  if p_room_code is null or p_room_code !~ '^[A-Z0-9-]{4,24}$' then
    raise exception 'Room code must contain 4-24 letters, digits or hyphens';
  end if;
  if p_display_name is null or length(trim(p_display_name)) not between 1 and 40 then
    raise exception 'Display name must contain 1-40 characters';
  end if;
  insert into public.rooms(room_code) values (p_room_code)
    on conflict(room_code) do nothing;
  select * into v_room from public.rooms where room_code=p_room_code for update;
  if not exists(select 1 from public.room_members where room_id=v_room.id and user_id=v_uid) then
    select count(*) into v_count from public.room_members where room_id=v_room.id;
    if v_count >= 4 then raise exception 'This room already has four members'; end if;
    insert into public.room_members(room_id,display_name,user_id)
      values(v_room.id,trim(p_display_name),v_uid)
      on conflict(room_id,user_id) where user_id is not null
      do update set display_name=excluded.display_name;
  else
    update public.room_members set display_name=trim(p_display_name)
      where room_id=v_room.id and user_id=v_uid;
  end if;
  return jsonb_build_object('room_id',v_room.id,'room_code',v_room.room_code);
end;
$$;

alter table public.rooms enable row level security;
alter table public.room_members enable row level security;
alter table public.widget_state enable row level security;
alter table public.notes enable row level security;
alter table public.memories enable row level security;
alter table public.moods enable row level security;
alter table public.pets enable row level security;
alter table public.wishlist_items enable row level security;
alter table public.canvas_items enable row level security;
alter table public.presence_status enable row level security;

drop policy if exists "MVP room access" on public.rooms;
drop policy if exists "MVP room access" on public.room_members;
drop policy if exists "MVP room access" on public.widget_state;
drop policy if exists "MVP room access" on public.notes;
drop policy if exists "MVP room access" on public.memories;
drop policy if exists "MVP room access" on public.moods;
drop policy if exists "MVP room access" on public.pets;
drop policy if exists "MVP room access" on public.wishlist_items;
drop policy if exists "MVP room access" on public.canvas_items;
drop policy if exists "MVP room access" on public.presence_status;

drop policy if exists "Members can read their rooms" on public.rooms;
drop policy if exists "Members can read room membership" on public.room_members;
create policy "Members can read their rooms" on public.rooms for select to authenticated
using (exists(select 1 from public.room_members m where m.room_id=rooms.id and m.user_id=auth.uid()));
create policy "Members can read room membership" on public.room_members for select to authenticated
using (public.is_room_member((select r.room_code from public.rooms r where r.id=room_members.room_id)));

do $$
declare t text;
begin
  foreach t in array array['widget_state','notes','memories','moods','pets','wishlist_items','canvas_items','presence_status'] loop
    execute format('drop policy if exists "Room members can access data" on public.%I',t);
    execute format('create policy "Room members can access data" on public.%I for all to authenticated using (public.is_room_member(room_code)) with check (public.is_room_member(room_code))',t);
  end loop;
end $$;

grant usage on schema public to authenticated;
grant select on public.rooms, public.room_members to authenticated;
grant select, insert, update, delete on public.widget_state, public.notes, public.memories, public.moods, public.pets, public.wishlist_items, public.canvas_items, public.presence_status to authenticated;

revoke all on function public.is_room_member(text) from public;
grant execute on function public.is_room_member(text) to authenticated;
revoke all on function public.join_room(text,text) from public;
grant execute on function public.join_room(text,text) to authenticated;

do $$
declare t text;
begin
  foreach t in array array['widget_state','notes','memories','moods','wishlist_items','canvas_items','presence_status'] loop
    begin execute format('alter publication supabase_realtime add table public.%I',t);
    exception when duplicate_object then null; when undefined_object then null; end;
  end loop;
end $$;
