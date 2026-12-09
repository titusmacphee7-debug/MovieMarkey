-- Speed fixes from Supabase's database checker. Same rules as 0001, written faster:
--   - (select auth.uid()) works out who's asking once per query, not once per row
--   - reviews gets separate add/change/delete rules, so reading has one rule, not two
--   - indexes for the columns other tables point at

drop policy "edit own" on public.profiles;
create policy "edit own" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

drop policy "friends read" on public.people;
create policy "friends read" on public.people for select to authenticated
  using (private.can_see_person((select auth.uid()), id));
drop policy "edit own" on public.people;
create policy "edit own" on public.people for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

drop policy "see mine" on public.friendships;
create policy "see mine" on public.friendships for select to authenticated
  using (requester = (select auth.uid()) or addressee = (select auth.uid()));
drop policy "send request" on public.friendships;
create policy "send request" on public.friendships for insert to authenticated
  with check (requester = (select auth.uid()) and status = 'pending');
drop policy "accept request" on public.friendships;
create policy "accept request" on public.friendships for update to authenticated
  using (addressee = (select auth.uid())) with check (addressee = (select auth.uid()) and status = 'accepted');
drop policy "remove" on public.friendships;
create policy "remove" on public.friendships for delete to authenticated
  using (requester = (select auth.uid()) or addressee = (select auth.uid()));

drop policy "read if watched too" on public.reviews;
create policy "read if watched too" on public.reviews for select to authenticated using (
  person_id = (select auth.uid())
  or (private.can_see_person((select auth.uid()), person_id) and private.has_watched((select auth.uid()), movie_id))
);
drop policy "write own" on public.reviews;
create policy "add own" on public.reviews for insert to authenticated
  with check (person_id = (select auth.uid()));
create policy "change own" on public.reviews for update to authenticated
  using (person_id = (select auth.uid())) with check (person_id = (select auth.uid()));
create policy "delete own" on public.reviews for delete to authenticated
  using (person_id = (select auth.uid()));

drop policy "sender or receiver" on public.recs;
create policy "sender or receiver" on public.recs for select to authenticated
  using (from_id = (select auth.uid()) or to_id = (select auth.uid()));
drop policy "send to a friend" on public.recs;
create policy "send to a friend" on public.recs for insert to authenticated
  with check (from_id = (select auth.uid()) and private.is_friend(from_id, to_id));
drop policy "sender deletes" on public.recs;
create policy "sender deletes" on public.recs for delete to authenticated
  using (from_id = (select auth.uid()));

drop policy "add" on public.movies;
create policy "add" on public.movies for insert to authenticated
  with check (added_by = (select auth.uid()));

drop policy "read own usage" on public.markey_usage;
create policy "read own usage" on public.markey_usage for select to authenticated
  using (user_id = (select auth.uid()));

create index friendships_addressee_idx on public.friendships (addressee);
create index movies_added_by_idx on public.movies (added_by);
create index recs_from_id_idx on public.recs (from_id);
create index recs_to_id_idx on public.recs (to_id);
