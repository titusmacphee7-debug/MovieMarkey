-- Trigger warnings from DoesTheDogDie.com, saved for a while so each movie is looked up at
-- most about once a month (the free plan allows 5,000 lookups a month and asks that its data
-- is only kept to make things faster, not copied wholesale). Filled in only when someone asks
-- for a movie's triggers.
--
-- Nobody reads this table directly: only the movies server function (service role) reads and
-- writes it, and it hands the answer to signed-in people. So there are no grants at all.
create table public.triggers (
  movie_id text primary key check (movie_id ~ '^[a-z0-9][a-z0-9:_-]{0,119}$'),
  doc jsonb not null check (pg_column_size(doc) < 32768),
  fetched_at timestamptz not null default now()
);

revoke all on public.triggers from anon, authenticated;
alter table public.triggers enable row level security;
