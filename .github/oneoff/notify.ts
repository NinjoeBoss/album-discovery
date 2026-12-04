// One-off: phone notification for the chat update Jonathan posted (same rules as a normal chat post).
import postgres from "npm:postgres@3.4.5";
import * as Push from "../../supabase/functions/api/push.ts";
const sql = postgres(Deno.env.get("DB_URL")!, { prepare: false, max: 1 });
const sent = await sql`select 1 from club.kv where key = 'pushsent|oneoff-chat-2026-12-04'`;
if (sent.length) { console.log("Already sent"); await sql.end(); Deno.exit(0); }
const [v] = await sql`select value from club.kv where key = 'vapid'`;
if (!v) throw new Error("No VAPID keys");
const subs = await sql`select s.endpoint, s.p256dh, s.auth, s.member, m.push_prefs,
    coalesce(m.active_at > now() - interval '45 seconds', false) here
  from club.push_subs s join club.members m on m.name = s.member where s.member <> 'Jonathan'`;
const to = subs.filter((r: any) => (r.push_prefs?.chat ?? true) !== false && !r.here);
const note = { title: "Jonathan", body: "Hey guys, a few new things in the app today! Close the app all the way and open it again to get them.",
  tag: "chat", url: "./?go=chat", urgency: "high" as const };
const res = await Promise.all(to.map((r: any) => Push.sendOne({ endpoint: r.endpoint, p256dh: r.p256dh, auth: r.auth }, note, v.value, "https://clubmusic.net")));
to.forEach((r: any, i: number) => console.log(r.member, res[i]));
console.log("subs", subs.length, "sent to", to.length, "ok", res.filter((x) => x === "ok").length);
await sql`insert into club.kv (key, value, expires) values ('pushsent|oneoff-chat-2026-12-04', 'true', now() + interval '30 days') on conflict do nothing`;
await sql.end();
