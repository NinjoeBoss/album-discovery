-- Album formats (Dec 4, 2026): each member picks how their albums show around the app.
-- 'vinyl' (the default), 'cd' or 'cassette'. Everyone sees each member's choice on their
-- profile, Top 4 and club picks.
alter table club.members add column if not exists format text not null default 'vinyl';
