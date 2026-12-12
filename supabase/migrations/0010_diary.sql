-- The movie diary (NOD-392): a dated log of every watch, rewatches included.
--
-- No new table. The diary lives in your own record (people.doc), next to the movies you've
-- marked, so it saves, syncs, works with offline mode and shows up in "Copy my data" like
-- everything else you've marked:
--   first watch   doc.entries[movie].at   (already there: the day you marked it Watched,
--                                          which you can now change in the diary)
--   rewatches     doc.diary[movie] = { "r1": 4.5, "again": [{ "id": "k3j9x2ab", "d": "2026-12-11", "r": 5 }] }
--
-- Who can read it: the same rule as the rest of your movies (0001/0003 "friends read" on
-- people): you, your accepted friends, and everyone only if you set your profile to
-- Everyone. Only you can change it ("edit own"). A diary holds days and stars, never review
-- text, so the "reviews only after you've watched it too" rule is untouched.
--
-- What this file adds is a lock on the diary's SHAPE, so a broken or hand-made save can't
-- stuff a record with junk: an object of at most 1,000 movies, each with a list of 1 to 100
-- rewatches, each with a short id, a real-looking day and stars from 0.5 to 5 (or none).
-- The page checks the same limits (src/logic/validate.js validateDiary).
--
-- If you do this: raise a limit here without raising it in validate.js (or the other way round)
-- Then this happens: one side accepts a diary the other drops or refuses.
--
-- Safe to run on a live database: no record has a diary yet, so every row passes.

create function private.diary_ok(d jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select d is null or (
    jsonb_typeof(d) = 'object'
    and (select count(*) from jsonb_object_keys(d)) <= 1000
    and not exists (
      select 1 from jsonb_each(d) as m(movie, rec)
      where m.movie !~ '^[a-zA-Z0-9][a-zA-Z0-9:_-]{0,119}$'
         or jsonb_typeof(m.rec) <> 'object'
         or coalesce(jsonb_typeof(m.rec -> 'again'), '') <> 'array'
         or jsonb_array_length(m.rec -> 'again') not between 1 and 100
         or (m.rec ? 'r1' and jsonb_typeof(m.rec -> 'r1') not in ('number', 'null'))
         or exists (
           select 1 from jsonb_array_elements(m.rec -> 'again') as a(w)
           where jsonb_typeof(a.w) <> 'object'
              or coalesce(a.w ->> 'id', '') !~ '^[a-z0-9]{4,16}$'
              or coalesce(a.w ->> 'd', '') !~ '^\d{4}-\d{2}-\d{2}$'
              or (a.w ? 'r' and jsonb_typeof(a.w -> 'r') not in ('number', 'null'))
              or (jsonb_typeof(a.w -> 'r') = 'number' and (a.w ->> 'r')::numeric not between 0.5 and 5)
         )
    )
  );
$$;

-- The check runs as whoever saves (you, or a server function), so everyone keeps the right
-- to run it. It only looks at the jsonb it's handed, so it can't read anyone's data.

alter table public.people add constraint people_diary_shape check (private.diary_ok(doc -> 'diary'));
