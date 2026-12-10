-- The MovieMarkey TV app (Roku). Only the tv server function (service role) reads or writes
-- these: no one's browser can, so nobody can list codes or TVs.
--
-- tv_links: a code a TV is showing right now, waiting for someone to type it on the website.
--   secret_hash: the TV keeps a secret so only IT can collect the link once you claim the code.
--   Codes older than 15 minutes are ignored and cleaned up.
-- tv_devices: TVs that are linked. token_hash is a hash of the TV's key, never the key itself.
create table public.tv_links (
  code text primary key check (code ~ '^[A-Z0-9]{6}$'),
  secret_hash text not null check (secret_hash ~ '^[0-9a-f]{64}$'),
  user_id uuid references auth.users on delete cascade,
  created_at timestamptz not null default now()
);

create table public.tv_devices (
  token_hash text primary key check (token_hash ~ '^[0-9a-f]{64}$'),
  user_id uuid not null references auth.users on delete cascade,
  created_at timestamptz not null default now(),
  last_seen timestamptz not null default now()
);
create index tv_devices_user on public.tv_devices (user_id);

revoke all on public.tv_links, public.tv_devices from anon, authenticated;
alter table public.tv_links enable row level security;
alter table public.tv_devices enable row level security;
-- No policies on purpose: with row level security on and no policy, only the service role gets in.
