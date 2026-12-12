-- Certified Original badge: the first 100 people to join MovieMarkey.
--
-- The page can't count other accounts, so the database answers one narrow question for
-- the person asking: "what place did I join in?" It returns a number from 1 to 100, or
-- null if you joined after the first 100. It never returns anyone else's id, name or
-- join date, and never the total number of accounts.
--
-- Order = when the account was made (profiles.created_at). Two accounts made at the same
-- instant are split by id, so every account gets a different place.
--
-- If you do this: return the whole ranking, or the number of accounts
-- Then this happens: strangers could see who joined when, and how big the site is.
-- security definer: it reads every profile's created_at for you, but hands back only your place.
create function public.my_original_number() returns integer
language sql stable security definer set search_path = '' as $$
  select place::integer from (
    select id, row_number() over (order by created_at, id) as place from public.profiles
  ) ranked
  where id = auth.uid() and place <= 100;
$$;

-- Signed-in people only (anon and the public role can't call it).
revoke all on function public.my_original_number() from public, anon;
grant execute on function public.my_original_number() to authenticated;
