-- Two-step sign-in (2FA) has to hold in the database, not only on the page (NOD-459).
--
-- After a password (or Google/Microsoft) Supabase gives a "level 1" sign-in (aal1). Typing
-- the code from your authenticator app lifts it to "level 2" (aal2). The page asks for the
-- code, but someone with only your password could skip the page and talk to the database
-- straight away. So: if you've turned 2FA on, every table refuses you until you're at level 2.
-- People without 2FA are not affected at all.
--
-- If you do this: add a new table in a later migration and forget its two_step policy
-- Then this happens: a stolen password alone can read that table. tests/two-step-sql.test.js
-- fails until the table has one (copy the "create policy two_step" line below).

-- true when this request may go ahead: 2FA is off for you, or you typed the code.
-- In the private schema like the other helpers, so the web API never offers it.
-- security definer: auth.mfa_factors can't be read by signed-in people directly.
-- Reads the sign-in's "aal" claim the same way auth.jwt() does.
create function private.two_step_ok() returns boolean
language plpgsql stable security definer set search_path = '' as $$
begin
  if coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'aal', '') = 'aal2' then
    return true;
  end if;
  return not exists (
    select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status = 'verified'
  );
end;
$$;

revoke all on function private.two_step_ok() from public, anon, authenticated;
grant execute on function private.two_step_ok() to authenticated;

-- One "restrictive" rule per table: it's checked on top of the table's own rules, so it can
-- only take access away, never give it. "(select ...)" runs the check once per request.
do $$
declare t record;
begin
  for t in select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
           where n.nspname = 'public' and c.relkind = 'r' and c.relrowsecurity loop
    execute format('create policy two_step on public.%I as restrictive for all to authenticated using ((select private.two_step_ok())) with check ((select private.two_step_ok()))', t.relname);
  end loop;
end;
$$;
