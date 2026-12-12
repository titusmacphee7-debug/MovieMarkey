-- Reactions (NOD-399): tap 🍿, 😂 or 😱 on a friend's movie news.
--
-- A reaction hangs off one friend's update about one movie. There are two kinds of update:
--   mark     their Watched (with or without stars) or Marked on that movie
--   review   their written review of that movie
-- Each person has at most one reaction per update: tapping another emoji swaps it,
-- tapping the same one again takes it away.
--
-- Who can do what:
--   react   a friend, as themselves, on an update that exists right now
--           and, on a review, only once they've marked that movie Watched too
--   read    the person who reacted and the person whose update it is. Nobody else.
--   change  the person who reacted (swap the emoji)
--   delete  either of those two (you can clear reactions on your own updates)
--
-- If you do this: drop the has_watched check on reviews
-- Then this happens: someone could react to a review they're not allowed to read, which
-- tells them it exists and breaks the no-spoilers rule. The database must refuse it.
--
-- If you do this: let people react without the is_friend check
-- Then this happens: someone you removed as a friend can keep poking your updates.

create table public.reactions (
  from_id uuid not null references public.people on delete cascade,
  to_id uuid not null references public.people on delete cascade,
  movie_id text not null check (movie_id ~ '^[a-z0-9][a-z0-9:_-]{0,119}$'),
  target text not null check (target in ('mark', 'review')),
  kind text not null check (kind in ('popcorn', 'laugh', 'scream')),
  at bigint not null check (at > 0),
  primary key (from_id, to_id, movie_id, target),
  check (from_id <> to_id)
);
create index reactions_to_id_idx on public.reactions (to_id);

-- May this person react to that friend's update about that movie?
create function private.can_react(reactor uuid, owner uuid, movie text, what text) returns boolean
language sql stable security definer set search_path = '' as $$
  select reactor <> owner
    and private.is_friend(reactor, owner)
    and case what
      when 'mark' then coalesce(
        (select doc -> 'entries' -> movie ->> 's' from public.people where id = owner) in ('watched', 'want'),
        false)
      when 'review' then
        exists (select 1 from public.reviews r where r.person_id = owner and r.movie_id = movie)
        and private.has_watched(reactor, movie)
      else false
    end;
$$;

revoke all on function private.can_react(uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function private.can_react(uuid, uuid, text, text) to authenticated;

-- Take away Supabase's default full access; give back only what the site uses.
revoke all on public.reactions from anon, authenticated;
grant select, delete on public.reactions to authenticated;
grant insert (from_id, to_id, movie_id, target, kind, at) on public.reactions to authenticated;
grant update (kind, at) on public.reactions to authenticated;

alter table public.reactions enable row level security;

create policy "the two people on it" on public.reactions for select to authenticated
  using (from_id = (select auth.uid()) or to_id = (select auth.uid()));
create policy "react as yourself, to a friend" on public.reactions for insert to authenticated
  with check (from_id = (select auth.uid()) and private.can_react(from_id, to_id, movie_id, target));
create policy "swap your own" on public.reactions for update to authenticated
  using (from_id = (select auth.uid()))
  with check (from_id = (select auth.uid()) and private.can_react(from_id, to_id, movie_id, target));
create policy "either of the two deletes" on public.reactions for delete to authenticated
  using (from_id = (select auth.uid()) or to_id = (select auth.uid()));

-- A deleted review takes its reactions with it, so nothing points at words that are gone.
create function private.drop_review_reactions() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.reactions
  where to_id = old.person_id and movie_id = old.movie_id and target = 'review';
  return old;
end;
$$;
revoke all on function private.drop_review_reactions() from public, anon, authenticated;
create trigger reviews_drop_reactions after delete on public.reviews
  for each row execute function private.drop_review_reactions();

-- Live updates, so a reaction shows up without reloading.
alter publication supabase_realtime add table public.reactions;
