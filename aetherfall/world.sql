create schema aetherfall;
revoke all on schema aetherfall from public, anon, authenticated;
create table aetherfall.world (
 id integer primary key check (id=1),
 revision bigint not null default 0,
 saved_at timestamptz not null default now(),
 payload jsonb not null check (jsonb_typeof(payload)='object' and payload ?& array['accounts','characters','guilds','guild_members','events','listings'])
);
alter table aetherfall.world enable row level security;
revoke all on table aetherfall.world from public, anon, authenticated;
