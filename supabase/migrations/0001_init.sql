-- MovieMarkey v2 database (Supabase / Postgres). NOT used by v1.
-- Run with the Supabase CLI: supabase db push   (see docs/v2-setup.md)
--
-- The rule everywhere: you can only change your own rows (Row Level Security).
-- Unlike v1, privacy here is enforced by the database, not just the page:
--   - a friend's movies are readable only by accepted friends (or everyone, if they chose that)
--   - a review is readable only by friends who've watched that movie too

-- Display name and photo, copied from the sign-in provider. Everyone signed in can
-- read these, so friend requests can show who's who.
create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  display_name text not null default '' check (length(display_name) <= 60),
  avatar_url text check (avatar_url is null or avatar_url ~ '^https://'),
  profile_visibility text not null default 'friends' check (profile_visibility in ('friends', 'everyone')),
  created_at timestamptz not null default now()
);

-- Same shape as v1's people/<id> record (validated by src/logic/validate.js).
create table public.people (
  id uuid primary key references public.profiles on delete cascade,
  doc jsonb not null default '{}'::jsonb check (pg_column_size(doc) < 262144),
  updated_at timestamptz not null default now()
);

create table public.friendships (
  requester uuid not null references public.profiles on delete cascade,
  addressee uuid not null references public.profiles on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now(),
  primary key (requester, addressee),
  check (requester <> addressee)
);

create table public.reviews (
  person_id uuid not null references public.people on delete cascade,
  movie_id text not null check (movie_id ~ '^[a-z0-9][a-z0-9:_-]{0,119}$'),
  text text not null check (length(text) between 1 and 4000),
  at bigint not null,
  primary key (person_id, movie_id)
);

create table public.recs (
  id uuid primary key default gen_random_uuid(),
  from_id uuid not null references public.people on delete cascade,
  to_id uuid not null references public.people on delete cascade,
  movie_id text not null check (movie_id ~ '^[a-z0-9][a-z0-9:_-]{0,119}$'),
  note text not null default '' check (length(note) <= 280),
  at bigint not null
);

create table public.movies (
  id text primary key check (id ~ '^[a-z0-9][a-z0-9:_-]{0,119}$'),
  doc jsonb not null,
  added_by uuid references public.profiles on delete set null
);

create table public.details (
  movie_id text primary key,
  doc jsonb not null,
  created_at timestamptz not null default now()
);

-- Markey usage, counted on the SERVER so nobody can reset their own limit.
-- Only the markey function (service role) writes here.
create table public.markey_usage (
  user_id uuid primary key references auth.users on delete cascade,
  day date not null default current_date,
  used int not null default 0,
  picks_day date,
  summary_at timestamptz
);

-- ---- helpers --------------------------------------------------------------
create or replace function public.is_friend(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from friendships
    where status = 'accepted'
      and ((requester = a and addressee = b) or (requester = b and addressee = a))
  );
$$;

create or replace function public.can_see_person(viewer uuid, owner uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select viewer = owner
      or is_friend(viewer, owner)
      or exists (select 1 from profiles where id = owner and profile_visibility = 'everyone');
$$;

create or replace function public.has_watched(viewer uuid, movie text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select doc -> 'entries' -> movie ->> 's' from people where id = viewer) = 'watched', false);
$$;

-- New sign-ups get a profile and an empty record.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, display_name, avatar_url)
  values (
    new.id,
    left(coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', ''), 60),
    case when new.raw_user_meta_data ->> 'avatar_url' like 'https://%' then new.raw_user_meta_data ->> 'avatar_url' end
  );
  insert into people (id) values (new.id);
  return new;
end;
$$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---- row level security ---------------------------------------------------
alter table public.profiles enable row level security;
alter table public.people enable row level security;
alter table public.friendships enable row level security;
alter table public.reviews enable row level security;
alter table public.recs enable row level security;
alter table public.movies enable row level security;
alter table public.details enable row level security;
alter table public.markey_usage enable row level security;

create policy "read names" on public.profiles for select to authenticated using (true);
create policy "edit own" on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

create policy "friends read" on public.people for select to authenticated using (public.can_see_person(auth.uid(), id));
create policy "edit own" on public.people for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

create policy "see mine" on public.friendships for select to authenticated
  using (requester = auth.uid() or addressee = auth.uid());
create policy "send request" on public.friendships for insert to authenticated
  with check (requester = auth.uid() and status = 'pending');
create policy "accept request" on public.friendships for update to authenticated
  using (addressee = auth.uid()) with check (addressee = auth.uid() and status = 'accepted');
create policy "remove" on public.friendships for delete to authenticated
  using (requester = auth.uid() or addressee = auth.uid());

-- The privacy gate as a database rule.
create policy "read if watched too" on public.reviews for select to authenticated using (
  person_id = auth.uid()
  or (public.can_see_person(auth.uid(), person_id) and public.has_watched(auth.uid(), movie_id))
);
create policy "write own" on public.reviews for all to authenticated
  using (person_id = auth.uid()) with check (person_id = auth.uid());

create policy "sender or receiver" on public.recs for select to authenticated
  using (from_id = auth.uid() or to_id = auth.uid());
create policy "send to a friend" on public.recs for insert to authenticated
  with check (from_id = auth.uid() and public.is_friend(from_id, to_id));
create policy "sender deletes" on public.recs for delete to authenticated using (from_id = auth.uid());

create policy "read" on public.movies for select to authenticated using (true);
create policy "add" on public.movies for insert to authenticated with check (added_by = auth.uid());

create policy "read" on public.details for select to authenticated using (true);
-- No insert policy for people: details are written by the movies function (service role) only.

create policy "read own usage" on public.markey_usage for select to authenticated using (user_id = auth.uid());

-- Live updates for the tables the app watches.
alter publication supabase_realtime add table public.people, public.reviews, public.recs, public.movies, public.friendships;
