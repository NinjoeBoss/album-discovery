-- "Club Music" in the chat (Dec 15, 2026): app update notes are posted by the app itself,
-- not by a member. Those rows have kind 'club' and no name; member messages keep their
-- name (still tied to club.members, so renames carry over).
alter table club.chat add column if not exists kind text not null default 'member';
alter table club.chat alter column name drop not null;
alter table club.chat drop constraint if exists chat_kind_ok;
alter table club.chat add constraint chat_kind_ok check (
  (kind = 'member' and name is not null) or (kind = 'club' and name is null));
