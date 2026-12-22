-- Announcements (Dec 22, 2026): app update notes get their own page behind the megaphone
-- in the header, instead of being posted in the club chat.
create table club.news (
  id    bigint generated always as identity primary key,
  at    timestamptz not null default now(),
  text  text not null check (char_length(text) between 1 and 2000)
);
alter table club.news enable row level security;
revoke all on club.news from public, anon, authenticated;

-- The notes already in the chat move over with their dates. Their chat rows are blanked, the same
-- as deleting a message (ids are never reused), and a new chat|gen makes every phone reload the chat.
insert into club.news (at, text) select at, text from club.chat where kind = 'club' and text <> '' order by id;
update club.chat set text = '' where kind = 'club';
insert into club.kv (key, value) values ('chat|gen', to_jsonb((extract(epoch from now()) * 1000)::bigint::text))
  on conflict (key) do update set value = excluded.value;
