-- Our Little World: таблицы для общей комнаты пары.
-- ВАЖНО: этот простой вариант использует общий код комнаты как ключ доступа.
-- Не храните здесь личные/чувствительные данные. Для приватного production-приложения
-- добавьте Supabase Auth и политики, привязанные к user_id.

create table if not exists public.notes (
  id uuid primary key default gen_random_uuid(),
  room_code text not null,
  text text not null check (char_length(text) <= 2000),
  author text not null,
  created_at timestamptz not null default now()
);
create table if not exists public.memories (
  id uuid primary key default gen_random_uuid(),
  room_code text not null,
  text text not null check (char_length(text) <= 2000),
  author text not null,
  created_at timestamptz not null default now()
);
create table if not exists public.moods (
  id uuid primary key default gen_random_uuid(),
  room_code text not null,
  mood text not null,
  author text not null,
  created_at timestamptz not null default now()
);

alter table public.notes enable row level security;
alter table public.memories enable row level security;
alter table public.moods enable row level security;

-- Для первого теста: доступ только через anon key и код комнаты в запросе.
-- ВНИМАНИЕ: политики ниже открывают таблицы публичному anon-доступу.
-- Код комнаты НЕ является надёжной аутентификацией. Не публикуйте личные данные.
create policy "notes demo read" on public.notes for select to anon using (true);
create policy "notes demo insert" on public.notes for insert to anon with check (true);
create policy "memories demo read" on public.memories for select to anon using (true);
create policy "memories demo insert" on public.memories for insert to anon with check (true);
create policy "moods demo read" on public.moods for select to anon using (true);
create policy "moods demo insert" on public.moods for insert to anon with check (true);

alter publication supabase_realtime add table public.notes;
alter publication supabase_realtime add table public.memories;
alter publication supabase_realtime add table public.moods;