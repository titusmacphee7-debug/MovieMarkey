-- Movie challenges (NOD-442): a goal with a deadline, like "10 Horror movies in October",
-- taken on alone or with friends, with a leaderboard of who's ahead.
--
-- Two tables:
--   challenges          the goal itself: who made it, what counts, how many, first and last day
--   challenge_members   everyone in it (the host too), their answer, and their count so far
--
-- The rule: a challenge is visible only to its host and the people in it. Only your
-- friends can be invited. Each person's count is written by their own app, from the
-- movies they marked Watched; nobody can write anyone else's.
--
-- Only movie-related data: what counts (a genre, a decade or a series), a number and two
-- days. The optional name is up to 60 characters.

create table public.challenges (
  id uuid primary key default gen_random_uuid(),
  host_id uuid not null references public.people on delete cascade,
  name text not null default '' check (length(name) <= 60),
  kind text not null check (kind in ('any', 'genre', 'decade', 'series')),
  -- "" for any movie, "Horror", "1980s" or a series id like "the-matrix".
  target text not null default '' check (target ~ '^[A-Za-z0-9 _-]{0,60}$'),
  goal int not null check (goal between 1 and 100),
  starts_on date not null,
  ends_on date not null,
  created_at timestamptz not null default now(),
  check (ends_on >= starts_on and ends_on - starts_on < 366),
  check ((kind = 'any') = (target = ''))
);
create index challenges_host on public.challenges (host_id);

create table public.challenge_members (
  challenge_id uuid not null references public.challenges on delete cascade,
  person_id uuid not null references public.people on delete cascade,
  status text not null default 'invited' check (status in ('invited', 'joined')),
  progress int not null default 0 check (progress between 0 and 100),
  finished_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (challenge_id, person_id)
);
create index challenge_members_person on public.challenge_members (person_id);

-- ---- helpers --------------------------------------------------------------
-- In the private schema, like 0009's, so nobody can call them from the web API.
--
-- If you do this: write the rules below by reading the other table directly
--   (challenges rule reads members, members rule reads challenges)
-- Then this happens: Postgres stops with "infinite recursion detected in policy".
-- These helpers skip the rules, so the loop never starts.
create function private.challenge_host(ch uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select host_id from public.challenges where id = ch;
$$;

create function private.in_challenge(ch uuid, person uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.challenges where id = ch and host_id = person)
      or exists (select 1 from public.challenge_members where challenge_id = ch and person_id = person);
$$;

-- How many challenges someone hosts, so one person can't fill the table.
create function private.challenges_hosted(person uuid) returns bigint
language sql stable security definer set search_path = '' as $$
  select count(*) from public.challenges where host_id = person;
$$;

revoke all on function private.challenge_host(uuid), private.in_challenge(uuid, uuid), private.challenges_hosted(uuid) from public, anon, authenticated;
grant execute on function private.challenge_host(uuid), private.in_challenge(uuid, uuid), private.challenges_hosted(uuid) to authenticated;

-- ---- who may touch which columns ------------------------------------------
-- Same as 0001: take away Supabase's defaults, give back only what the site uses.
-- A challenge can't be edited once made (no update): delete it and start a new one.
-- In a member row you can change your answer and your count, never who it's for.
revoke all on public.challenges, public.challenge_members from anon, authenticated;
grant select on public.challenges, public.challenge_members to authenticated;
grant insert (id, host_id, name, kind, target, goal, starts_on, ends_on), delete on public.challenges to authenticated;
grant insert (challenge_id, person_id, status), update (status, progress, finished_at, updated_at), delete on public.challenge_members to authenticated;

-- ---- row level security ---------------------------------------------------
alter table public.challenges enable row level security;
alter table public.challenge_members enable row level security;

create policy "host and members read" on public.challenges for select to authenticated
  using (host_id = auth.uid() or private.in_challenge(id, auth.uid()));
-- Only as yourself, not already over, not starting more than a month ago or a year away,
-- and no more than 50 at once.
create policy "start my own" on public.challenges for insert to authenticated
  with check (
    host_id = auth.uid()
    and ends_on >= current_date - 1
    and starts_on >= current_date - 32
    and starts_on <= current_date + 366
    and private.challenges_hosted(auth.uid()) < 50
  );
create policy "host deletes" on public.challenges for delete to authenticated
  using (host_id = auth.uid());

create policy "members read" on public.challenge_members for select to authenticated
  using (private.in_challenge(challenge_id, auth.uid()));
-- The host joins their own challenge, and invites only their friends. Everyone starts on 0.
-- (progress and finished_at can't be sent on insert at all: see the grants above.)
create policy "host adds" on public.challenge_members for insert to authenticated
  with check (
    private.challenge_host(challenge_id) = auth.uid()
    and (
      (person_id = auth.uid() and status = 'joined')
      or (person_id <> auth.uid() and status = 'invited' and private.is_friend(auth.uid(), person_id))
    )
  );
-- Join, and report your own count. Never anyone else's row.
create policy "my own row" on public.challenge_members for update to authenticated
  using (person_id = auth.uid()) with check (person_id = auth.uid());
-- Say no to an invite, or leave (also used when you delete your data). The host removes
-- everyone by deleting the challenge.
create policy "leave" on public.challenge_members for delete to authenticated
  using (person_id = auth.uid());

-- Live updates, so a friend joining or climbing the leaderboard shows without a reload.
alter publication supabase_realtime add table public.challenges, public.challenge_members;
