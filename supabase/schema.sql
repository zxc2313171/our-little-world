-- Our Little World: shared widget state and relational foundation
-- Run in Supabase SQL Editor. Room-code access is suitable for a private MVP only;
-- before public launch, add Supabase Auth and membership-based RLS policies.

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
  user_id uuid,
  joined_at timestamptz not null default now(),
  unique(room_id, display_name)
);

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

alter table public.widget_state enable row level security;
alter table public.notes enable row level security;
alter table public.memories enable row level security;
alter table public.moods enable row level security;
alter table public.rooms enable row level security;
alter table public.room_members enable row level security;
alter table public.pets enable row level security;
alter table public.wishlist_items enable row level security;
alter table public.canvas_items enable row level security;
alter table public.presence_status enable row level security;

-- Anonymous room-code policies for MVP. Anyone who knows a room code can access that room.
-- Replace these with authenticated room-membership policies before inviting the public.
do $$
declare t text;
begin
  foreach t in array array['widget_state','notes','memories','moods','rooms','room_members','pets','wishlist_items','canvas_items','presence_status'] loop
    execute format('drop policy if exists "MVP room access" on public.%I',t);
    execute format('create policy "MVP room access" on public.%I for all to anon, authenticated using (true) with check (true)',t);
  end loop;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.widget_state;
exception when duplicate_object then null;
end $$;
