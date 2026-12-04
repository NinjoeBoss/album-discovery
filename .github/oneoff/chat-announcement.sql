do $$
declare
  msgs text[] := array[
$m1$Hey guys, a few new things in the app today! Close the app all the way and open it again to get them.$m1$,
$m2$SETTINGS: Tap the gear icon at the top next to your picture. All your settings live there now.$m2$,
$m3$ALBUM COLORS: In Settings, turn on "Match this week's pick" and the whole app changes color to match the album of the week (new colors every Thursday). Or tap "Your own album" to pick any album you love.$m3$,
$m4$ALBUM FORMAT: In Settings, choose vinyl, CD or cassette. Now when you open an album, a spinning record, CD or tape slides out from behind the cover. If the movement bugs you, turn off "Moving covers" under Motion.$m4$
  ];
  t text;
begin
  if not exists (select 1 from club.members where name = 'Jonathan') then raise exception 'No member named Jonathan'; end if;
  if exists (select 1 from club.chat where text = msgs[1]) then raise notice 'Already posted'; return; end if;
  lock table club.chat in exclusive mode;
  foreach t in array msgs loop
    insert into club.chat (id, name, text) select coalesce(max(id),0)+1, 'Jonathan', t from club.chat;
  end loop;
end $$;
select id, at, name, left(text, 40) from club.chat order by id desc limit 5;
