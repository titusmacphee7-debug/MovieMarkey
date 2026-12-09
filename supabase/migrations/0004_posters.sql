-- Movie posters from TMDB, for every movie (built-in and added). Shared by everyone and
-- not tied to any person. Only the movies server function writes here (service role).
-- path is TMDB's poster file, like "/abc123.jpg"; null means TMDB has no poster for it,
-- so it isn't looked up again.
create table public.posters (
  movie_id text primary key check (movie_id ~ '^[a-z0-9][a-z0-9:_-]{0,119}$'),
  path text check (path is null or path ~ '^/[A-Za-z0-9_-]+\.(jpg|jpeg|png|webp)$'),
  checked_at timestamptz not null default now()
);

-- Same pattern as 0001: take away Supabase's default access, give back reading only.
revoke all on public.posters from anon, authenticated;
grant select on public.posters to authenticated;
alter table public.posters enable row level security;
create policy "read" on public.posters for select to authenticated using (true);
