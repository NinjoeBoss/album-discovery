-- Nudges (Dec 15, 2026): while the coming Thursday's album isn't picked, everyone else can tap
-- "Nudge" on Home. The picker gets a phone note and sees who's waiting on them.
-- One nudge per member per open week per day (Pacific); `member` is whose turn it was.
create table if not exists club.nudges (
  slot_id  int  not null references club.albums(id) on delete cascade,
  member   text not null references club.members(name) on update cascade on delete cascade,
  by_name  text not null references club.members(name) on update cascade on delete cascade,
  day      date not null,
  at       timestamptz not null default now(),
  primary key (slot_id, by_name, day)
);
create index if not exists nudges_slot on club.nudges (slot_id, member);

alter table club.nudges enable row level security;
revoke all on club.nudges from public, anon, authenticated;
