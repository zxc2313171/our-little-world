begin;

create extension if not exists pgcrypto;

create table if not exists public.pair_rooms (
  id uuid primary key default gen_random_uuid(),
  invite_code text not null unique check (invite_code ~ '^[0-9]{6}$'),
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  is_active boolean not null default true,
  invite_expires_at timestamptz not null default (now() + interval '7 days')
);

create table if not exists public.pair_room_members (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.pair_rooms(id) on delete cascade,
  user_id uuid not null unique references auth.users(id) on delete cascade,
  display_name text not null check (char_length(trim(display_name)) between 1 and 40),
  joined_at timestamptz not null default now(),
  unique (room_id, user_id)
);

create index if not exists pair_room_members_room_idx
  on public.pair_room_members(room_id);

create table if not exists public.pair_join_attempts (
  user_id uuid not null references auth.users(id) on delete cascade,
  attempted_at timestamptz not null default now()
);

create index if not exists pair_join_attempts_user_time_idx
  on public.pair_join_attempts(user_id, attempted_at desc);

create table if not exists public.pair_moods (
  room_id uuid not null references public.pair_rooms(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  emoji text not null default '😊' check (char_length(emoji) between 1 and 16),
  status text not null default 'Хорошо' check (char_length(status) between 1 and 48),
  updated_at timestamptz not null default now(),
  primary key (room_id, user_id)
);

create table if not exists public.pair_notes (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.pair_rooms(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete cascade,
  content text not null check (char_length(content) between 1 and 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists pair_notes_room_created_idx
  on public.pair_notes(room_id, created_at desc);

create table if not exists public.pair_doodles (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.pair_rooms(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete cascade,
  drawing jsonb not null check (jsonb_typeof(drawing) = 'array'),
  created_at timestamptz not null default now()
);

create index if not exists pair_doodles_room_created_idx
  on public.pair_doodles(room_id, created_at desc);

create table if not exists public.pair_pets (
  room_id uuid primary key references public.pair_rooms(id) on delete cascade,
  name text not null default 'Пончик' check (char_length(name) between 1 and 32),
  species text not null default 'cat' check (species in ('cat', 'dog', 'bunny', 'bear')),
  hunger integer not null default 80 check (hunger between 0 and 100),
  happiness integer not null default 80 check (happiness between 0 and 100),
  level integer not null default 1 check (level between 1 and 100),
  experience integer not null default 0 check (experience >= 0),
  updated_at timestamptz not null default now()
);

create table if not exists public.pair_pet_events (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.pair_rooms(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  action text not null check (action in ('feed', 'pet', 'play')),
  created_at timestamptz not null default now()
);

create index if not exists pair_pet_events_room_created_idx
  on public.pair_pet_events(room_id, created_at desc);

create table if not exists public.pair_distance (
  room_id uuid primary key references public.pair_rooms(id) on delete cascade,
  distance_meters integer not null check (distance_meters between 0 and 50000000),
  updated_by uuid not null references auth.users(id) on delete cascade,
  updated_at timestamptz not null default now()
);

create or replace function public.is_pair_member(target_room_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.pair_room_members m
    where m.room_id = target_room_id
      and m.user_id = (select auth.uid())
  );
$$;

revoke all on function public.is_pair_member(uuid) from public;
grant execute on function public.is_pair_member(uuid) to authenticated;

create or replace function public.create_pair_room(display_name text)
returns table (room_id uuid, invite_code text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_uid uuid := auth.uid();
  new_room_id uuid;
  new_code text;
begin
  if current_uid is null then
    raise exception 'Authentication required';
  end if;

  if char_length(trim(coalesce(display_name, ''))) not between 1 and 40 then
    raise exception 'Display name must contain 1-40 characters';
  end if;

  if exists (
    select 1 from public.pair_room_members m where m.user_id = current_uid
  ) then
    raise exception 'User already belongs to a room';
  end if;

  loop
    new_code := lpad((floor(random() * 1000000))::bigint::text, 6, '0');
    exit when not exists (
      select 1 from public.pair_rooms r
      where r.invite_code = new_code and r.is_active
    );
  end loop;

  insert into public.pair_rooms(invite_code, created_by)
  values (new_code, current_uid)
  returning id into new_room_id;

  insert into public.pair_room_members(room_id, user_id, display_name)
  values (new_room_id, current_uid, trim(display_name));

  insert into public.pair_pets(room_id) values (new_room_id);

  return query select new_room_id, new_code;
end;
$$;

create or replace function public.join_pair_room(entered_code text, display_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_uid uuid := auth.uid();
  target_room public.pair_rooms%rowtype;
  recent_attempts integer;
  member_count integer;
begin
  if current_uid is null then
    raise exception 'Authentication required';
  end if;

  if entered_code is null or entered_code !~ '^[0-9]{6}$' then
    raise exception 'Invitation code must contain six digits';
  end if;

  if char_length(trim(coalesce(display_name, ''))) not between 1 and 40 then
    raise exception 'Display name must contain 1-40 characters';
  end if;

  if exists (
    select 1 from public.pair_room_members m where m.user_id = current_uid
  ) then
    raise exception 'User already belongs to a room';
  end if;

  delete from public.pair_join_attempts
  where attempted_at < now() - interval '1 day';

  select count(*) into recent_attempts
  from public.pair_join_attempts
  where user_id = current_uid
    and attempted_at > now() - interval '10 minutes';

  if recent_attempts >= 5 then
    raise exception 'Too many attempts. Try again in 10 minutes';
  end if;

  insert into public.pair_join_attempts(user_id) values (current_uid);

  select * into target_room
  from public.pair_rooms r
  where r.invite_code = entered_code
    and r.is_active
    and r.invite_expires_at > now()
  for update;

  if target_room.id is null then
    raise exception 'Invitation code is invalid or expired';
  end if;

  select count(*) into member_count
  from public.pair_room_members m
  where m.room_id = target_room.id;

  if member_count >= 2 then
    raise exception 'This room already has two members';
  end if;

  insert into public.pair_room_members(room_id, user_id, display_name)
  values (target_room.id, current_uid, trim(display_name));

  return target_room.id;
end;
$$;

create or replace function public.perform_pair_pet_action(target_room_id uuid, pet_action text)
returns public.pair_pets
language plpgsql
security definer
set search_path = ''
as $$
declare
  updated_pet public.pair_pets%rowtype;
begin
  if auth.uid() is null or not public.is_pair_member(target_room_id) then
    raise exception 'Access denied';
  end if;

  if pet_action is null or pet_action not in ('feed', 'pet', 'play') then
    raise exception 'Unsupported pet action';
  end if;

  if pet_action = 'feed' then
    update public.pair_pets
    set hunger = least(hunger + 20, 100),
        experience = experience + 5,
        updated_at = now()
    where room_id = target_room_id
    returning * into updated_pet;
  elsif pet_action = 'pet' then
    update public.pair_pets
    set happiness = least(happiness + 15, 100),
        experience = experience + 3,
        updated_at = now()
    where room_id = target_room_id
    returning * into updated_pet;
  else
    update public.pair_pets
    set happiness = least(happiness + 20, 100),
        hunger = greatest(hunger - 5, 0),
        experience = experience + 7,
        updated_at = now()
    where room_id = target_room_id
    returning * into updated_pet;
  end if;

  if updated_pet.room_id is null then
    raise exception 'Pet not found';
  end if;

  update public.pair_pets
  set level = least(100, 1 + (updated_pet.experience / 100))
  where room_id = target_room_id
  returning * into updated_pet;

  insert into public.pair_pet_events(room_id, user_id, action)
  values (target_room_id, auth.uid(), pet_action);

  return updated_pet;
end;
$$;

alter table public.pair_rooms enable row level security;
alter table public.pair_room_members enable row level security;
alter table public.pair_join_attempts enable row level security;
alter table public.pair_moods enable row level security;
alter table public.pair_notes enable row level security;
alter table public.pair_doodles enable row level security;
alter table public.pair_pets enable row level security;
alter table public.pair_pet_events enable row level security;
alter table public.pair_distance enable row level security;

create policy "Pair members can read their room"
on public.pair_rooms for select to authenticated
using (public.is_pair_member(id));

create policy "Pair members can read membership"
on public.pair_room_members for select to authenticated
using (public.is_pair_member(room_id));

create policy "Pair members can read moods"
on public.pair_moods for select to authenticated
using (public.is_pair_member(room_id));

create policy "Users manage their own mood"
on public.pair_moods for all to authenticated
using (user_id = (select auth.uid()) and public.is_pair_member(room_id))
with check (user_id = (select auth.uid()) and public.is_pair_member(room_id));

create policy "Pair members can read notes"
on public.pair_notes for select to authenticated
using (public.is_pair_member(room_id));

create policy "Pair members can create notes"
on public.pair_notes for insert to authenticated
with check (author_id = (select auth.uid()) and public.is_pair_member(room_id));

create policy "Authors can edit their notes"
on public.pair_notes for update to authenticated
using (author_id = (select auth.uid()) and public.is_pair_member(room_id))
with check (author_id = (select auth.uid()) and public.is_pair_member(room_id));

create policy "Authors can delete their notes"
on public.pair_notes for delete to authenticated
using (author_id = (select auth.uid()) and public.is_pair_member(room_id));

create policy "Pair members can read doodles"
on public.pair_doodles for select to authenticated
using (public.is_pair_member(room_id));

create policy "Pair members can create doodles"
on public.pair_doodles for insert to authenticated
with check (author_id = (select auth.uid()) and public.is_pair_member(room_id));

create policy "Authors can delete doodles"
on public.pair_doodles for delete to authenticated
using (author_id = (select auth.uid()) and public.is_pair_member(room_id));

create policy "Pair members can read pet"
on public.pair_pets for select to authenticated
using (public.is_pair_member(room_id));

create policy "Pair members can read pet events"
on public.pair_pet_events for select to authenticated
using (public.is_pair_member(room_id));

create policy "Pair members can read distance"
on public.pair_distance for select to authenticated
using (public.is_pair_member(room_id));

create policy "Pair members can update distance"
on public.pair_distance for all to authenticated
using (public.is_pair_member(room_id))
with check (
  public.is_pair_member(room_id)
  and updated_by = (select auth.uid())
);

grant usage on schema public to authenticated;
grant select on public.pair_rooms, public.pair_room_members,
  public.pair_moods, public.pair_notes, public.pair_doodles,
  public.pair_pets, public.pair_pet_events, public.pair_distance
to authenticated;

grant insert, update, delete on public.pair_moods to authenticated;
grant insert, update, delete on public.pair_notes to authenticated;
grant insert, delete on public.pair_doodles to authenticated;
grant select, insert, update on public.pair_distance to authenticated;

revoke all on public.pair_join_attempts from anon, authenticated;
revoke all on function public.create_pair_room(text) from public;
revoke all on function public.join_pair_room(text, text) from public;
revoke all on function public.perform_pair_pet_action(uuid, text) from public;

grant execute on function public.create_pair_room(text) to authenticated;
grant execute on function public.join_pair_room(text, text) to authenticated;
grant execute on function public.perform_pair_pet_action(uuid, text) to authenticated;

do $$
declare table_to_add text;
begin
  foreach table_to_add in array array[
    'pair_moods',
    'pair_notes',
    'pair_doodles',
    'pair_pets',
    'pair_pet_events',
    'pair_distance'
  ]
  loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = table_to_add
    ) then
      execute format(
        'alter publication supabase_realtime add table public.%I',
        table_to_add
      );
    end if;
  end loop;
end;
$$;

commit;
