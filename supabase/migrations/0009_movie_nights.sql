-- Movie nights: pick a movie, pick a time, invite friends. Each night has a small chat.
--
-- Three tables:
--   movie_nights          the night itself: who hosts, which movie, when, an optional note
--   movie_night_invites   one row per invited friend, with their answer
--   movie_night_comments  the night's chat: short text only
--
-- The rule: a night is visible only to its host and the people invited to it. Nobody else
-- can read the night, its guest list or its chat, and only your friends can be invited.

create table public.movie_nights (
  id uuid primary key default gen_random_uuid(),
  host_id uuid not null references public.people on delete cascade,
  movie_id text not null check (movie_id ~ '^[a-z0-9][a-z0-9:_-]{0,119}$'),
  starts_at timestamptz not null,
  note text not null default '' check (length(note) <= 280),
  created_at timestamptz not null default now()
);
create index movie_nights_host on public.movie_nights (host_id);

create table public.movie_night_invites (
  night_id uuid not null references public.movie_nights on delete cascade,
  person_id uuid not null references public.people on delete cascade,
  reply text not null default 'invited' check (reply in ('invited', 'going', 'no')),
  primary key (night_id, person_id)
);
create index movie_night_invites_person on public.movie_night_invites (person_id);

create table public.movie_night_comments (
  id uuid primary key default gen_random_uuid(),
  night_id uuid not null references public.movie_nights on delete cascade,
  person_id uuid not null references public.people on delete cascade,
  text text not null check (length(text) between 1 and 280),
  created_at timestamptz not null default now()
);
create index movie_night_comments_night on public.movie_night_comments (night_id, created_at);

-- ---- helpers --------------------------------------------------------------
-- In the private schema, like the others (0001_init.sql), so nobody can call them from
-- the web API to ask "who hosts this?" or "is X invited?".
--
-- If you do this: write the rules below by reading the other table directly
--   (nights rule reads invites, invites rule reads nights)
-- Then this happens: Postgres stops with "infinite recursion detected in policy", because
-- each rule keeps asking the other. These helpers skip the rules, so the loop never starts.
create function private.night_host(night uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select host_id from public.movie_nights where id = night;
$$;

-- Is this person part of the night: its host, or invited to it?
create function private.in_night(night uuid, person uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.movie_nights where id = night and host_id = person)
      or exists (select 1 from public.movie_night_invites where night_id = night and person_id = person);
$$;

revoke all on function private.night_host(uuid), private.in_night(uuid, uuid) from public, anon, authenticated;
grant execute on function private.night_host(uuid), private.in_night(uuid, uuid) to authenticated;

-- ---- who may touch which columns ------------------------------------------
-- Same as 0001: take away Supabase's defaults, give back only what the site uses.
-- A night can't be edited once made (no update at all): cancel it and plan a new one.
-- An invite can only have its answer changed, never who it's for.
revoke all on public.movie_nights, public.movie_night_invites, public.movie_night_comments from anon, authenticated;
grant select on public.movie_nights, public.movie_night_invites, public.movie_night_comments to authenticated;
grant insert (id, host_id, movie_id, starts_at, note), delete on public.movie_nights to authenticated;
grant insert (night_id, person_id), update (reply), delete on public.movie_night_invites to authenticated;
grant insert (night_id, person_id, text), delete on public.movie_night_comments to authenticated;

-- ---- row level security ---------------------------------------------------
alter table public.movie_nights enable row level security;
alter table public.movie_night_invites enable row level security;
alter table public.movie_night_comments enable row level security;

create policy "host and invited read" on public.movie_nights for select to authenticated
  using (host_id = auth.uid() or private.in_night(id, auth.uid()));
-- You can only host your own night, and not one in the past or more than a year away.
create policy "plan my own" on public.movie_nights for insert to authenticated
  with check (host_id = auth.uid() and starts_at > now() - interval '1 day' and starts_at < now() + interval '1 year');
create policy "host cancels" on public.movie_nights for delete to authenticated
  using (host_id = auth.uid());

create policy "host and invited read" on public.movie_night_invites for select to authenticated
  using (private.in_night(night_id, auth.uid()));
-- Only the host invites, only their friends, and an invite always starts unanswered.
create policy "host invites friends" on public.movie_night_invites for insert to authenticated
  with check (private.night_host(night_id) = auth.uid() and private.is_friend(auth.uid(), person_id) and reply = 'invited');
create policy "answer my own" on public.movie_night_invites for update to authenticated
  using (person_id = auth.uid()) with check (person_id = auth.uid());
-- Leaving a night (also used when you delete your data). The host removes everyone by
-- cancelling the night: its invites and chat go with it.
create policy "leave" on public.movie_night_invites for delete to authenticated
  using (person_id = auth.uid());

create policy "host and invited read" on public.movie_night_comments for select to authenticated
  using (private.in_night(night_id, auth.uid()));
create policy "say something" on public.movie_night_comments for insert to authenticated
  with check (person_id = auth.uid() and private.in_night(night_id, auth.uid()));
create policy "delete my own" on public.movie_night_comments for delete to authenticated
  using (person_id = auth.uid());

-- Live updates, so an invite, an answer or a chat line shows up without a reload.
alter publication supabase_realtime add table public.movie_nights, public.movie_night_invites, public.movie_night_comments;
