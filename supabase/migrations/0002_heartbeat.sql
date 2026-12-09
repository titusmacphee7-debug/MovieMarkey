-- Keep-alive: free Supabase projects pause after a week with little activity. A GitHub job
-- (.github/workflows/keep-alive.yml) reads this one row twice a week, signed out.
-- It holds no one's data, so it's the only thing a signed-out visitor may read.
create table public.heartbeat (
  id int primary key check (id = 1),
  note text not null default 'MovieMarkey is awake'
);
insert into public.heartbeat (id) values (1);
alter table public.heartbeat enable row level security;
revoke all on public.heartbeat from anon, authenticated;
grant select on public.heartbeat to anon, authenticated;
create policy "anyone reads" on public.heartbeat for select to anon, authenticated using (true);
