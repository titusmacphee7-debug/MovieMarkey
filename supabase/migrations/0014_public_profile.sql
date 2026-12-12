-- Public profile link (NOD-443): a page anyone can open, even without an account, at
-- moviemarkey.com/u.html#<handle>. It shows off your taste and nothing else.
--
-- OFF by default. Turning it on in Settings makes one row here; turning it off deletes it.
-- No row = no public page. Deleting your account deletes the row too (cascade).
--
-- What a stranger can see is exactly what this table holds, plus your FIRST name:
--   your favourite four (id, title, year), your top genres (up to 3), your equipped
--   badges (up to 3), your accent colour and how many movies you've watched.
-- There is no column for ratings, reviews, lists, friends, photo or email, so there is
-- nothing here that could break the "a review only shows to people who've watched that
-- movie too" rule. The page writes this copy from your record when something changes.
--
-- Who can read it:
--   - you: your own row (to show it in Settings)
--   - everyone else, signed in or not: ONLY through public.public_profile(handle), one
--     handle at a time. Nobody can list the table, so nobody can collect every public
--     profile or find one without being given its link.
--
-- If you do this: give anon a select rule on public_profiles
-- Then this happens: anyone can download every public profile in one request, handles
-- included, instead of only the one whose link they were sent.

create table public.public_profiles (
  owner_id uuid primary key references public.people on delete cascade,
  -- The end of your link. 3 to 30 lower-case letters, numbers or dashes; no dash at either
  -- end. Two people can't have the same one.
  handle text not null unique check (handle ~ '^[a-z0-9][a-z0-9-]{1,28}[a-z0-9]$'),
  favs jsonb not null default '[]'::jsonb,
  genres text[] not null default '{}' check (cardinality(genres) <= 3),
  badges text[] not null default '{}' check (cardinality(badges) <= 3),
  accent text not null default 'red' check (accent in ('red', 'gold', 'orange', 'green', 'teal', 'blue', 'purple', 'pink')),
  watched integer not null default 0 check (watched between 0 and 1000000),
  updated_at timestamptz not null default now()
);

-- ---- checks on what may be shown ------------------------------------------
-- In the private schema like the others, so nobody can call them from the web API.
--
-- favs: up to 4 movies, each exactly { id, title, year } and nothing else.
-- If you do this: accept any keys in a favourite
-- Then this happens: someone's page could slip extra text (a review, say) into it.
create function private.public_favs_ok(favs jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select jsonb_typeof(favs) = 'array'
    and jsonb_array_length(favs) <= 4
    and not exists (
      select 1 from jsonb_array_elements(favs) f
      where jsonb_typeof(f) <> 'object'
         or (select array_agg(k order by k) from jsonb_object_keys(f) k) is distinct from array['id', 'title', 'year']
         or jsonb_typeof(f -> 'id') <> 'string'
         or not ((f ->> 'id') ~ '^[a-z0-9][a-z0-9:_-]{0,119}$')
         or jsonb_typeof(f -> 'title') <> 'string'
         or char_length(f ->> 'title') not between 1 and 200
         or jsonb_typeof(f -> 'year') not in ('number', 'null')
         or (jsonb_typeof(f -> 'year') = 'number' and (f ->> 'year')::numeric not between 1870 and 2100)
    );
$$;

-- genres: names from MovieMarkey's genre list (src/data/genres.js). badges: badge ids.
create function private.public_words_ok(genres text[], badges text[]) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(genres <@ array['Action', 'Adventure', 'Animation', 'Biography', 'Comedy', 'Crime', 'Documentary',
      'Drama', 'Family', 'Fantasy', 'History', 'Horror', 'Musical', 'Mystery', 'Romance',
      'Sci-Fi', 'Sport', 'Thriller', 'War', 'Western'], false)
    and not exists (select 1 from unnest(badges) b where b is null or not (b ~ '^[a-z0-9][a-z0-9-]{0,59}$'));
$$;

alter table public.public_profiles
  add constraint public_profiles_favs check (private.public_favs_ok(favs)),
  add constraint public_profiles_words check (private.public_words_ok(genres, badges));

revoke all on function private.public_favs_ok(jsonb), private.public_words_ok(text[], text[]) from public, anon, authenticated;
grant execute on function private.public_favs_ok(jsonb), private.public_words_ok(text[], text[]) to authenticated;

-- ---- who may touch which columns ------------------------------------------
-- Same as 0001: take away Supabase's defaults, give back only what the site uses.
-- Signed-out visitors (anon) get nothing on the table itself.
revoke all on public.public_profiles from anon, authenticated;
grant select, delete on public.public_profiles to authenticated;
grant insert (owner_id, handle, favs, genres, badges, accent, watched),
  update (handle, favs, genres, badges, accent, watched, updated_at) on public.public_profiles to authenticated;

-- ---- row level security ---------------------------------------------------
alter table public.public_profiles enable row level security;

create policy "see my own" on public.public_profiles for select to authenticated
  using (owner_id = (select auth.uid()));
create policy "turn mine on" on public.public_profiles for insert to authenticated
  with check (owner_id = (select auth.uid()));
create policy "change mine" on public.public_profiles for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy "turn mine off" on public.public_profiles for delete to authenticated
  using (owner_id = (select auth.uid()));

-- ---- the one way in for everyone else ---------------------------------------
-- One profile by its handle, or null when there's no such public profile (turned off and
-- never existed look the same, so a link can't tell you whether someone has an account).
-- The name is the first word of your display name only: never your full name, photo or
-- email. Posters come from the shared posters table (TMDB pictures, not tied to anyone).
--
-- security definer: it reads the table for the visitor, but only the columns named here.
-- If you do this: add a column to this answer
-- Then this happens: strangers see it. Update the privacy policy, "What we store" and
-- the Settings list of what strangers see in the same change.
create function public.public_profile(handle text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'handle', p.handle,
    'name', left(split_part(btrim(pr.display_name), ' ', 1), 30),
    'favs', coalesce((
      select jsonb_agg(jsonb_build_object('id', f ->> 'id', 'title', f ->> 'title', 'year', f -> 'year', 'poster', po.path) order by n)
      from jsonb_array_elements(p.favs) with ordinality as x(f, n)
      left join public.posters po on po.movie_id = f ->> 'id'
    ), '[]'::jsonb),
    'genres', to_jsonb(p.genres),
    'badges', to_jsonb(p.badges),
    'accent', p.accent,
    'watched', p.watched
  )
  from public.public_profiles p
  join public.profiles pr on pr.id = p.owner_id
  where p.handle = lower(btrim(public_profile.handle));
$$;

revoke all on function public.public_profile(text) from public, anon, authenticated;
grant execute on function public.public_profile(text) to anon, authenticated;
