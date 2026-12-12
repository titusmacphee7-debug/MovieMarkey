-- Custom lists (NOD-393): your own named lists of movies, like "Best heists" or
-- "Halloween night". Friends can look at them; nobody else can.
--
-- Two tables:
--   lists         the list itself: whose it is and its name
--   list_movies   one row per movie on a list, with when it was added (that's the order)
--
-- The rule: you see your own lists and your friends' lists. Only the owner can make,
-- rename or delete a list, or add and take away its movies. Friends can only look.
--
-- If you do this: let a list's rule ask "is the viewer a friend?" by reading friendships
-- itself
-- Then this happens: friendships' own rules hide most rows from the viewer, and the answer
-- comes out wrong. private.is_friend (0001_init.sql) skips those rules on purpose.

create table public.lists (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.people on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60 and name = btrim(name)),
  created_at timestamptz not null default now()
);
create index lists_owner on public.lists (owner_id);
-- Two of your own lists can't share a name ("Heists" and "heists" count as the same).
create unique index lists_owner_name on public.lists (owner_id, lower(name));

create table public.list_movies (
  list_id uuid not null references public.lists on delete cascade,
  movie_id text not null check (movie_id ~ '^[a-z0-9][a-z0-9:_-]{0,119}$'),
  added_at timestamptz not null default now(),
  primary key (list_id, movie_id)
);

-- ---- helpers --------------------------------------------------------------
-- In the private schema, like the others, so nobody can call them from the web API.
--
-- If you do this: write the list_movies rules by reading public.lists directly
-- Then this happens: it still works, but only because the lists rule happens to hide the
-- right rows. This helper says exactly what it means: "whose list is this?"
create function private.list_owner(list uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select owner_id from public.lists where id = list;
$$;

revoke all on function private.list_owner(uuid) from public, anon, authenticated;
grant execute on function private.list_owner(uuid) to authenticated;

-- Size limits, checked by the database so a page can't skip them:
-- up to 100 lists each, and up to 500 movies on one list.
create function private.lists_limit() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'lists' then
    if (select count(*) from public.lists where owner_id = new.owner_id) >= 100 then
      raise exception 'You can have up to 100 lists' using errcode = 'check_violation';
    end if;
  elsif (select count(*) from public.list_movies where list_id = new.list_id) >= 500 then
    raise exception 'A list can hold up to 500 movies' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
revoke all on function private.lists_limit() from public, anon, authenticated;
create trigger lists_limit before insert on public.lists for each row execute function private.lists_limit();
create trigger list_movies_limit before insert on public.list_movies for each row execute function private.lists_limit();

-- ---- who may touch which columns ------------------------------------------
-- Same as 0001: take away Supabase's defaults, give back only what the site uses.
-- A list can only have its name changed (never who owns it). A movie on a list is added
-- or taken off, never edited.
revoke all on public.lists, public.list_movies from anon, authenticated;
grant select on public.lists, public.list_movies to authenticated;
grant insert (id, owner_id, name), update (name), delete on public.lists to authenticated;
grant insert (list_id, movie_id), delete on public.list_movies to authenticated;

-- ---- row level security ---------------------------------------------------
alter table public.lists enable row level security;
alter table public.list_movies enable row level security;

create policy "mine and friends' read" on public.lists for select to authenticated
  using (owner_id = auth.uid() or private.is_friend(auth.uid(), owner_id));
create policy "make my own" on public.lists for insert to authenticated
  with check (owner_id = auth.uid());
create policy "rename my own" on public.lists for update to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy "delete my own" on public.lists for delete to authenticated
  using (owner_id = auth.uid());

create policy "mine and friends' read" on public.list_movies for select to authenticated
  using (private.list_owner(list_id) = auth.uid() or private.is_friend(auth.uid(), private.list_owner(list_id)));
create policy "add to my own" on public.list_movies for insert to authenticated
  with check (private.list_owner(list_id) = auth.uid());
create policy "take off my own" on public.list_movies for delete to authenticated
  using (private.list_owner(list_id) = auth.uid());

-- Live updates, so a friend's new list (or a movie you add on another device) shows up
-- without a reload.
alter publication supabase_realtime add table public.lists, public.list_movies;
