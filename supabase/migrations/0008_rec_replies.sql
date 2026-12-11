-- Movie notes (NOD-420): replies under a movie a friend sent you.
--
-- A sent movie (public.recs) already carries one short note from the sender. This adds
-- the back-and-forth under it: one small thread per sent movie, between the two people
-- on it and nobody else. It is not open chat: a reply can only hang off a sent movie.
--
-- Who can do what:
--   read    the sender and the receiver of that sent movie
--   write   one of those two, as themselves, while they are still friends
--   delete  whoever wrote the reply
--   edit    nobody (no update is granted)
--
-- If you do this: let people reply without the is_friend check
-- Then this happens: someone you removed as a friend can keep writing to you.

create table public.rec_replies (
  id uuid primary key default gen_random_uuid(),
  rec_id uuid not null references public.recs on delete cascade,
  from_id uuid not null references public.people on delete cascade,
  text text not null check (length(text) <= 280 and length(btrim(text)) >= 1),
  at bigint not null
);
create index rec_replies_rec_id_idx on public.rec_replies (rec_id);
create index rec_replies_from_id_idx on public.rec_replies (from_id);

-- Is this person the sender or the receiver of that sent movie?
create function private.on_rec(rec uuid, viewer uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.recs r where r.id = rec and viewer in (r.from_id, r.to_id));
$$;

-- May this person add a reply? Only the two people on it, only while they are friends,
-- and at most 100 replies under one sent movie (keeps the free database small).
create function private.can_reply(rec uuid, writer uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.recs r
    where r.id = rec and writer in (r.from_id, r.to_id) and private.is_friend(r.from_id, r.to_id)
  ) and (select count(*) from public.rec_replies x where x.rec_id = rec) < 100;
$$;

revoke all on function private.on_rec(uuid, uuid), private.can_reply(uuid, uuid) from public, anon, authenticated;
grant execute on function private.on_rec(uuid, uuid), private.can_reply(uuid, uuid) to authenticated;

-- Take away Supabase's default full access; give back only what the site uses.
revoke all on public.rec_replies from anon, authenticated;
grant select, delete on public.rec_replies to authenticated;
grant insert (rec_id, from_id, text, at) on public.rec_replies to authenticated;

alter table public.rec_replies enable row level security;

create policy "the two people on it" on public.rec_replies for select to authenticated
  using (private.on_rec(rec_id, (select auth.uid())));
create policy "reply as yourself, to a friend" on public.rec_replies for insert to authenticated
  with check (from_id = (select auth.uid()) and private.can_reply(rec_id, (select auth.uid())));
create policy "writer deletes" on public.rec_replies for delete to authenticated
  using (from_id = (select auth.uid()));

-- Live updates, so a reply shows up without reloading.
alter publication supabase_realtime add table public.rec_replies;
