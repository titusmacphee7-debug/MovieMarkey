-- Feedback (NOD-458): "How's MovieMarkey treating you?" 1 to 5 stars and a note on what
-- to build or fix next. It goes to the MovieMarkey team, who read it to pick the next jobs.
--
-- The site asks once, after someone has really used it (ui/feedback.js), and there's a
-- "Send feedback" button in Settings any time.
--
-- Who can do what:
--   send    you, as yourself, at most 5 times in any 24 hours
--   read    you: only your own (so "Copy my data" can include it). Nobody else can read
--           anyone's feedback through the website. The team reads it with the Supabase
--           dashboard or connector, which isn't the website.
--   delete  you, your own ("Delete my data"). Deleting your account deletes it too (cascade).
--   change  nobody: what you sent is what was sent.
--
-- If you do this: give authenticated a select rule without person_id = auth.uid()
-- Then this happens: every signed-in person can download everyone's feedback.
--
-- If you do this: drop the 5-a-day trigger
-- Then this happens: one person (or a broken page in a loop) can fill the free database.

create table public.feedback (
  id bigint generated always as identity primary key,
  person_id uuid not null default auth.uid() references public.people on delete cascade,
  stars smallint not null check (stars between 1 and 5),
  text text not null default '' check (char_length(text) <= 1000),
  app_version text not null default '' check (app_version ~ '^[a-z0-9 .:-]{0,40}$'),
  created_at timestamptz not null default now()
);
create index feedback_person_idx on public.feedback (person_id, created_at);
create index feedback_created_idx on public.feedback (created_at);

-- ---- 5 a day ------------------------------------------------------------------
-- security definer so the count sees every row of yours even if a select rule changes.
create function private.feedback_limit() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.feedback
      where person_id = new.person_id and created_at > now() - interval '24 hours') >= 5 then
    raise exception 'feedback_limit' using errcode = 'P0001', hint = 'At most 5 a day';
  end if;
  new.created_at := now(); -- the clock is the database's, never the page's
  return new;
end;
$$;
revoke all on function private.feedback_limit() from public, anon, authenticated;
create trigger feedback_limit before insert on public.feedback
  for each row execute function private.feedback_limit();

-- ---- who may touch which columns ------------------------------------------------
-- Same as 0001: take away Supabase's defaults, give back only what the site uses.
-- Signed-out visitors (anon) get nothing. There is no update at all.
revoke all on public.feedback from anon, authenticated;
grant select, delete on public.feedback to authenticated;
grant insert (person_id, stars, text, app_version) on public.feedback to authenticated;

alter table public.feedback enable row level security;

create policy "read my own" on public.feedback for select to authenticated
  using (person_id = (select auth.uid()));
create policy "send as myself" on public.feedback for insert to authenticated
  with check (person_id = (select auth.uid()));
create policy "delete my own" on public.feedback for delete to authenticated
  using (person_id = (select auth.uid()));

-- ---- how the team reads it --------------------------------------------------------
-- In the Supabase SQL editor or connector (it runs as the owner, so row rules don't apply):
--   select f.created_at, f.stars, f.text, f.app_version, p.display_name
--   from public.feedback f left join public.profiles p on p.id = f.person_id
--   where f.created_at > now() - interval '7 days'
--   order by f.created_at desc;

-- Two-step sign-in (0015) must hold for this table too: people who turned on 2FA are refused
-- until they have typed their code. (Already applied to the live database by 0015's loop.)
create policy two_step on public.feedback as restrictive for all to authenticated
  using ((select private.two_step_ok())) with check ((select private.two_step_ok()));
