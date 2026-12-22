// End to end test against a local Postgres:
//   CLUB_TEST=1 DB_URL=postgres://postgres@localhost:5499/club deno test -A supabase/tests/api_test.ts
// Loads a sample export with the real import script, then drives the API the way the app does.
// Outside lookups (Apple, Spotify) are stubbed, and the mailer is captured instead of sending.

function assert(c: unknown, msg = "assertion failed") { if (!c) throw new Error(msg); }
function assertEquals(a: unknown, b: unknown) { const x = JSON.stringify(a), y = JSON.stringify(b); if (x !== y) throw new Error(`expected ${y}, got ${x}`); }
async function assertRejects(fn: () => Promise<unknown>, _e?: unknown, includes = "") {
  try { await fn(); } catch (e) { if (includes && !String((e as Error).message).includes(includes)) throw new Error(`error "${(e as Error).message}" lacks "${includes}"`); return; }
  throw new Error("expected an error");
}

const NAMES = ["Brennan", "Jonathan", "William", "Luke", "Nathan"];
const sentMail: any[] = [];
let albumSearches = 0;
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: any, init?: any) => {
  const url = String(input?.url || input);
  if (url.startsWith("https://mailer.test")) { sentMail.push(JSON.parse(init.body)); return new Response('{"ok":true,"result":true}'); }
  if (url.includes("itunes.apple.com/search?entity=album")) {
    albumSearches++;
    return Response.json({ results: [{ collectionName: "Test Album", artistName: "Test Artist", artworkUrl100: "https://is1.mzstatic.com/x/100x100bb.jpg", collectionViewUrl: "https://music.apple.com/us/album/test/1", collectionId: 1, collectionExplicitness: "explicit", releaseDate: "2001-01-01", trackCount: 2, primaryGenreName: "Hip-Hop/Rap" }] });
  }
  if (url.includes("itunes.apple.com/lookup?entity=song")) {
    return Response.json({ results: [{ wrapperType: "collection", collectionId: 1, collectionName: "Test Album", artistName: "Test Artist", trackCount: 2 }, { wrapperType: "track", kind: "song", trackName: "One", discNumber: 1, trackNumber: 1, trackViewUrl: "https://music.apple.com/us/album/test/1?i=11&uo=4" }, { wrapperType: "track", kind: "song", trackName: "Two", discNumber: 1, trackNumber: 2, trackViewUrl: "https://music.apple.com/us/album/test/1?i=12" }] });
  }
  if (url.includes("itunes.apple.com")) return Response.json({ results: [] });
  return realFetch(input, init);
}) as typeof fetch;
Deno.env.set("MAILER_URL", "https://mailer.test/exec");
Deno.env.set("MAILER_SECRET", "x".repeat(40));

const ymd = (row: number) => new Date(Date.UTC(2026, 6, 16 + 7 * (row - 7), 12)).toISOString().slice(0, 10);
const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(new Date());
const rows: any[] = [], albums: any[] = [];
for (let r = 7; r <= 40; r++) {
  const date = ymd(r);
  const past = date <= today;
  const picker = NAMES[(r - 7) % 5];
  rows.push({ row: r, date, album: past ? `Album ${r}` : "", artist: past ? `Artist ${r}` : "", year: past ? "1999" : "", pickedBy: past ? picker : (r === 30 ? "William" : "") });
  if (!past) continue;
  const ratings: any = {}, fav: any = {}, least: any = {}, comments: any = {}, ratedAt: any = {};
  NAMES.forEach((n, i) => {
    ratings[n] = (r + i) % 4 === 0 ? null : 5 + ((r * 3 + i) % 10) / 2;
    fav[n] = ratings[n] == null ? "" : i < 2 ? "Song A" : "Song B";
    least[n] = ""; comments[n] = i === 1 ? `nice ${r}` : "";
    ratedAt[n] = ratings[n] != null && r > 20 ? 1794336300000 + r * 1000 : null;
  });
  const nums = Object.values(ratings).filter((x) => x != null) as number[];
  albums.push({ row: r, album: `Album ${r}`, artist: `Artist ${r}`, year: "1999", pickedBy: picker, date, ratings, fav, least, comments, ratedAt,
    tracks: ["Song A", "Song B"], cover: "https://is1.mzstatic.com/c.jpg", spotify: "https://open.spotify.com/search/x", apple: "https://music.apple.com/us/album/a/9",
    spotifyArtist: "", appleArtist: "https://music.apple.com/us/artist/a/1", avg: nums.reduce((a, b) => a + b, 0) / nums.length, count: nums.length });
}
const exportJson = {
  members: NAMES, rotation: NAMES, admins: ["Jonathan"],
  seasons: [{ name: "Season 1", start: "2026-07-16" }, { name: "Season 2", start: "2026-11-12" }],
  rows, shareRows: [100002, 100003],
  data: { albums, shared: [{ row: 100003, shared: true, date: albums[albums.length - 1].date, album: "Shared One", artist: "Old Band", year: "1990", pickedBy: albums[albums.length - 1].pickedBy,
    ratings: { Brennan: 8 }, fav: {}, least: {}, comments: {}, ratedAt: {}, tracks: [], cover: "", spotify: "", apple: "" }] },
  sessions: [{ token: "a".repeat(64), name: "Jonathan", created: Date.now() - 864e5 }, { token: "b".repeat(64), name: "Luke", created: Date.now() }],
  appKeys: [], platforms: { Jonathan: "apple" },
  chat: [{ id: 1, time: Date.now() - 1e5, name: "Luke", text: "hi" }, { id: 2, time: Date.now(), name: "Jonathan", text: "" }, { id: 3, time: Date.now(), name: "Nathan", text: "yo" }],
  chatGen: "1",
};
const dir = await Deno.makeTempDir();
await Deno.writeTextFile(`${dir}/export.json`, JSON.stringify(exportJson));
await Deno.writeTextFile(`${dir}/Members.gs`, "var AD_MEMBER_EMAILS = {\n" + NAMES.map((n) => `  '${n.toLowerCase()}@example.com': '${n}'`).join(",\n") + "\n};");
await Deno.writeTextFile(`${dir}/Avatars.html`, "<script>var AVATARS = { Luke: 'data:image/jpeg;base64,AAAA' };</script>");

const imp = await new Deno.Command("deno", { args: ["run", "-A", new URL("../scripts/import.ts", import.meta.url).pathname, `${dir}/export.json`, `${dir}/Members.gs`, `${dir}/Avatars.html`], env: Deno.env.toObject() }).output();
if (!imp.success) throw new Error(new TextDecoder().decode(imp.stderr));
console.log(new TextDecoder().decode(imp.stdout).trim());

const { handle, sql } = await import("../functions/api/index.ts");
async function call(action: string, args: unknown[] = [], session = "a".repeat(64)) {
  const res = await handle(new Request("http://x/", { method: "POST", headers: { Origin: "https://clubmusic.net" }, body: JSON.stringify({ action, args, session }) }));
  assertEquals(res.headers.get("Access-Control-Allow-Origin"), "https://clubmusic.net");
  const j = await res.json();
  if (!j.ok) throw new Error(j.error);
  return j.result;
}
const JON = "a".repeat(64), LUKE = "b".repeat(64);

Deno.test("imported sign ins work and unknown ones are signed out", async () => {
  assertEquals((await call("getData", [], JON)).me.name, "Jonathan");
  await assertRejects(() => call("getData", [], "c".repeat(64)), Error, "SIGNED_OUT");
  assertEquals(await call("members"), NAMES);
});

Deno.test("getData keeps the old shape", async () => {
  const d = await call("getData");
  assertEquals(d.members, NAMES);
  assertEquals(d.me.platform, "apple");
  const a = d.albums[0];
  assertEquals(a.row, 7); assertEquals(a.number, 1); assertEquals(a.season, "Season 1");
  const favs = NAMES.map((n) => a.fav[n]).filter(Boolean);
  const nB = favs.filter((x) => x === "Song B").length, nA = favs.filter((x) => x === "Song A").length;
  const top = Math.max(nA, nB);
  assertEquals(a.groupFav, top > 1 ? `${favs.find((x) => favs.filter((y) => y === x).length === top)}  (${top} votes)` : favs.length === 1 ? favs[0] : "No agreement yet");
  assert(d.albums.every((x: any, i: number, all: any[]) => i === 0 || x.row > all[i - 1].row));
  const s2 = d.albums.filter((x: any) => x.season === "Season 2");
  if (s2.length) assertEquals(s2[0].number, 1);
  assertEquals(d.shared.length, 1); assertEquals(d.shared[0].ratings.Brennan, 8);
  assert(d.slots.length === 8);
  assert(d.slots.some((s: any) => s.reserved === "William" && s.turn === "William"));
  assert(d.albums[0].spotify.includes("/search/"));          // no Spotify keys: search link
  assert(typeof d.albums[0].ratedAt.Brennan !== "undefined");
});

Deno.test("rating: saves score, keeps the first rating time, validates", async () => {
  const d = await call("getData");
  const a = d.albums[d.albums.length - 1];
  await assertRejects(() => call("submitRating", [a.row, "Luke", 10.1, null, null, null]), Error, "quarter steps");
  await assertRejects(() => call("submitRating", [a.row, "Luke", 7, null, null, "x".repeat(201)]), Error, "200");
  let d2 = await call("submitRating", [a.row, "Brennan", 7.25, "Song A", null, "great"]);  // saves as Jonathan whatever the app sent
  let b = d2.albums.find((x: any) => x.row === a.row);
  assertEquals(b.ratings.Jonathan, 7.25); assertEquals(b.fav.Jonathan, "Song A"); assertEquals(b.comments.Jonathan, "great");
  const t = b.ratedAt.Jonathan;
  d2 = await call("submitRating", [a.row, "Jonathan", 8, null, "Song B", null]);
  b = d2.albums.find((x: any) => x.row === a.row);
  assertEquals(b.ratings.Jonathan, 8); assertEquals(b.fav.Jonathan, "Song A"); assertEquals(b.least.Jonathan, "Song B"); assertEquals(b.comments.Jonathan, "great");
  assertEquals(b.ratedAt.Jonathan, t);
});

Deno.test("picks: turn order, one ahead, no repeats, change, remove", async () => {
  let d = await call("getData", [], LUKE);
  const lukeSlot = d.slots.find((s: any) => s.turn === "Luke");
  await assertRejects(() => call("submitPick", ["Luke", "Album 7", "Artist 7", "", "", null], LUKE), Error, "already been picked");
  const r = await call("submitPick", ["Luke", "Test Album", "Test Artist", "2001", "https://is1.mzstatic.com/chosen.jpg", null, 1], LUKE);
  assertEquals(r.row, lukeSlot.row);
  const added = r.data.albums.find((x: any) => x.row === r.row);
  assertEquals(added.cover, "https://is1.mzstatic.com/chosen.jpg");
  assertEquals(added.tracks, ["One", "Two"]);                 // looked up right away, from the tapped edition, and checked
  assertEquals((await sql`select apple_id::int id from club.albums where id = ${r.row}`)[0].id, 1);
  assertEquals(added.genre, "Hip Hop");                       // Apple's Hip-Hop/Rap, tidied
  assertEquals(added.apple, "https://music.apple.com/us/album/test/1");
  await assertRejects(() => call("submitPick", ["Luke", "Other", "Band", "", "", null], LUKE), Error, "lined up");
  const c = await call("submitPick", ["Luke", "Swapped", "Band", "", "", r.row], LUKE);
  assertEquals(c.row, r.row);
  const rm = await call("removePick", [c.row, false], JON);    // admin can remove anyone's unrated pick
  assertEquals(rm.album, "Swapped");
  d = rm.data;
  assertEquals(d.slots.find((s: any) => s.row === c.row).reserved, "Luke");
});

Deno.test("shares: ride along with your pick, no repeats, remove", async () => {
  const d = await call("getData", [], LUKE);
  const last = d.albums[d.albums.length - 1];
  const sess = last.pickedBy === "Jonathan" ? JON : last.pickedBy === "Luke" ? LUKE : null;
  if (!sess) return; // the sample's latest picker has no session in this fixture
  await assertRejects(() => call("submitShare", ["Album 8", "Artist 8", "", "", last.row, null], sess), Error, "club pick");
  await assertRejects(() => call("submitShare", ["Brand New", "Someone", "1988", "", last.row, null], sess), Error, "already shared");
  const mine = d.shared[0];
  await assertRejects(() => call("submitShare", ["Brand New", "Someone", "1988", "", last.row, mine.row], sess), Error, "already rated");
  await assertRejects(() => call("removeShare", [mine.row], sess), Error, "already rated");
});

Deno.test("chat: load, post, delete, rate limit", async () => {
  let c = await call("getChat", [0, ""]);
  assertEquals(c.full, true); assertEquals(c.messages.map((m: any) => m.id), [1, 3]); assertEquals(c.last, 3);
  const m = await call("postChat", ["  hello  "]);
  assertEquals(m.id, 4); assertEquals(m.text, "hello"); assertEquals(m.name, "Jonathan");
  c = await call("getChat", [3, c.gen]);
  assertEquals(c.full, false); assertEquals(c.messages.length, 1);
  await assertRejects(() => call("deleteChat", [4], LUKE), Error, "own messages");
  await call("deleteChat", [4], JON);
  const c2 = await call("getChat", [4, c.gen]);
  assertEquals(c2.full, true);

  // Live channel details: none without Supabase's settings, a websocket address with them.
  assertEquals(await call("chatLive", []), null);
  Deno.env.set("SUPABASE_URL", "https://abc.supabase.co"); Deno.env.set("SUPABASE_ANON_KEY", "anon-key");
  assertEquals(await call("chatLive", []), { url: "wss://abc.supabase.co/realtime/v1/websocket", key: "anon-key", topic: "club-chat" });
  Deno.env.delete("SUPABASE_URL"); Deno.env.delete("SUPABASE_ANON_KEY");
});

Deno.test("chat photos: upload link, post, signed link, delete", async () => {
  // No Storage settings: photos say so instead of failing oddly.
  await assertRejects(() => call("chatPhotoStart", [800, 600]), Error, "aren't set up");
  const stored = new Set<string>(), calls: string[] = [], before = globalThis.fetch;
  Deno.env.set("SUPABASE_URL", "https://abc.supabase.co"); Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "eyJservice"); Deno.env.set("SUPABASE_ANON_KEY", "anon-key");
  globalThis.fetch = (async (input: any, init?: any) => {
    const url = String(input?.url || input);
    if (!url.startsWith("https://abc.supabase.co/storage/v1/")) return before(input, init);
    const path = url.slice("https://abc.supabase.co/storage/v1".length), body = init?.body ? JSON.parse(init.body) : null;
    calls.push(init.method + " " + path.replace(/[0-9a-f-]{36}/, "ID"));
    // Real Storage refuses a JSON request with no body (400 "Body cannot be empty").
    if (init.headers["Content-Type"] === "application/json" && !init.body) return Response.json({ statusCode: "400", error: "FST_ERR_CTP_EMPTY_JSON_BODY", message: "Body cannot be empty when content-type is set to 'application/json'" }, { status: 400 });
    assertEquals(init.headers.apikey, "eyJservice"); assertEquals(init.headers.Authorization, "Bearer eyJservice");
    let m = /^\/object\/upload\/sign\/club-photos\/(chat\/[0-9a-f-]{36}\.jpg)$/.exec(path);
    if (m) return Response.json({ url: `/object/upload/sign/club-photos/${m[1]}?token=t1`, token: "t1" });
    if (path === "/object/list/club-photos") {
      const hit = [...stored].filter((n) => n.includes(body.search)).map((n) => ({ name: n.slice(5), metadata: { size: 120000 } }));
      return Response.json(hit);
    }
    if (path === "/object/sign/club-photos") return Response.json(body.paths.map((p: string) => ({ path: p, signedURL: `/object/sign/club-photos/${p}?token=s${calls.length}`, error: null })));
    if (path === "/object/club-photos" && init.method === "DELETE") { body.prefixes.forEach((p: string) => stored.delete(p)); return Response.json([]); }
    return new Response("nope", { status: 400 });
  }) as typeof fetch;
  try {
    await assertRejects(() => call("chatPhotoStart", [0, 600]), Error, "size looks wrong");
    const st = await call("chatPhotoStart", [800, 600], LUKE);
    assert(/^https:\/\/abc\.supabase\.co\/storage\/v1\/object\/upload\/sign\/club-photos\/chat\/[0-9a-f-]{36}\.jpg\?token=t1$/.test(st.upload), st.upload);
    assertEquals(st.key, "anon-key"); assertEquals(st.text, `[PHOTO] ${st.name}#800x600`);
    // Not uploaded yet, someone else's name, or a made up name: refused.
    await assertRejects(() => call("postChat", [st.text], LUKE), Error, "didn't finish uploading");
    stored.add(`chat/${st.name}.jpg`);
    await assertRejects(() => call("postChat", [st.text], JON), Error, "didn't upload");
    await assertRejects(() => call("postChat", ["[PHOTO] 11111111-1111-4111-8111-111111111111#1x1"], LUKE), Error, "didn't upload");
    await assertRejects(() => call("postChat", ["[PHOTO] not a photo"], LUKE), Error, "didn't upload");
    const msg = await call("postChat", [st.text], LUKE);
    assert(msg.photo && msg.photo.startsWith(`https://abc.supabase.co/storage/v1/object/sign/club-photos/chat/${st.name}.jpg?token=`), msg.photo);
    // The same link comes back while it's kept (so the phone can cache the picture).
    const c = await call("getChat", [0, ""]);
    const got = c.messages.find((m: any) => m.id === msg.id);
    assertEquals(got.photo, msg.photo);
    assertEquals(calls.filter((x) => x.startsWith("POST /object/sign")).length, 1);
    // Renewing gives a fresh link, only for photos still in the chat.
    const fresh = await call("chatPhotos", [[st.name, "11111111-1111-4111-8111-111111111111"]]);
    assertEquals(Object.keys(fresh), [st.name]); assert(fresh[st.name] !== msg.photo);
    // Deleting the message removes the file too.
    await call("deleteChat", [msg.id], LUKE);
    assertEquals(stored.size, 0);
    assertEquals(await call("chatPhotos", [[st.name]]), {});
  } finally {
    globalThis.fetch = before;
    Deno.env.delete("SUPABASE_URL"); Deno.env.delete("SUPABASE_SERVICE_ROLE_KEY"); Deno.env.delete("SUPABASE_ANON_KEY");
  }
});

Deno.test("sign in with a code, app key, sign out", async () => {
  sentMail.length = 0;
  const r = await call("requestCode", ["Nathan"], "");
  assertEquals(r.hint, "na•••••@example.com");
  const code = sentMail[0].subject.match(/\d{6}/)[0];
  assertEquals(sentMail[0].to, "nathan@example.com");
  await assertRejects(() => call("verifyCode", ["Nathan", "000000"], ""), Error, "isn't right");
  const v = await call("verifyCode", ["Nathan", code], "");
  assertEquals(v.name, "Nathan");
  const k = await call("appKey", [], v.session);
  const v2 = await call("useAppKey", [k.key], "");
  assertEquals(v2.name, "Nathan");
  await assertRejects(() => call("useAppKey", [k.key], ""), Error, "already been used");
  await call("signOut", [], v.session);
  await assertRejects(() => call("getData", [], v.session), Error, "SIGNED_OUT");
  assertEquals((await call("getData", [], v2.session)).me.name, "Nathan");
});

Deno.test("phone notifications: subscribe, prefs, chat, ratings, test, cron", async () => {
  const pushed: { endpoint: string; headers: Headers }[] = [];
  const before = globalThis.fetch;
  globalThis.fetch = (async (input: any, init?: any) => {
    const url = String(input?.url || input);
    if (url.startsWith("https://fcm.googleapis.com/fcm/send/")) {
      pushed.push({ endpoint: url, headers: new Headers(init.headers) });
      return new Response("", { status: url.endsWith("gone") ? 410 : 201 });
    }
    return before(input, init);
  }) as typeof fetch;
  const b64u = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const sub = async (name: string) => {
    const kp = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
    return { endpoint: "https://fcm.googleapis.com/fcm/send/" + name, keys: { p256dh: b64u(await crypto.subtle.exportKey("raw", kp.publicKey)), auth: b64u(crypto.getRandomValues(new Uint8Array(16))) } };
  };
  try {
    const key = await call("pushKey", [], "");
    assert(/^[A-Za-z0-9_-]{87}$/.test(key), "public key");
    assertEquals(await call("pushKey", [], ""), key);                       // made once, then kept
    const bad = { ...(await sub("x")), endpoint: "https://evil.example/x" };
    await assertRejects(() => call("pushSubscribe", [bad], LUKE), Error, "isn't supported");
    await call("pushSubscribe", [await sub("luke")], LUKE);
    await call("pushSubscribe", [await sub("luke-gone")], LUKE);
    await call("pushSubscribe", [await sub("jon")], JON);
    assertEquals((await call("getData", [], LUKE)).me.push, { chat: true, picks: true, ratings: true, reminders: true });

    // Chat goes to everyone but the sender; a subscription the service says is gone is dropped.
    await call("postChat", ["new one"], JON);
    assertEquals(pushed.map((p) => p.endpoint.split("/").pop()).sort(), ["luke", "luke-gone"]);
    assertEquals(pushed[0].headers.get("Content-Encoding"), "aes128gcm");
    assert(String(pushed[0].headers.get("Authorization")).startsWith("vapid t="));
    pushed.length = 0;
    await call("postChat", ["again"], JON);
    assertEquals(pushed.map((p) => p.endpoint.split("/").pop()), ["luke"]);

    // Luke has the app open on screen: no buzz. Once it goes to the background, notes come again.
    pushed.length = 0;
    await call("getChat", [0, "", true], LUKE);
    await call("postChat", ["you're here"], JON);
    assertEquals(pushed.length, 0);
    await call("pushTest", [], LUKE);                       // the test button still works in the app
    assertEquals(pushed.length, 1);
    pushed.length = 0;
    await call("chatAway", [], LUKE);
    await call("postChat", ["you left"], JON);
    assertEquals(pushed.map((p) => p.endpoint.split("/").pop()), ["luke"]);

    // Switching chat off stops chat notes only.
    pushed.length = 0;
    assertEquals((await call("pushPrefs", [{ chat: false, bogus: true }], LUKE)).chat, false);
    await call("postChat", ["quiet"], JON);
    assertEquals(pushed.length, 0);

    // First rating notifies the others; changing it later doesn't.
    const d = await call("getData", [], LUKE);
    const a = d.albums.find((x: any) => x.ratings.Luke == null);
    await call("submitRating", [a.row, "Luke", 6.5, null, null, null], LUKE);
    assertEquals(pushed.map((p) => p.endpoint.split("/").pop()), ["jon"]);
    pushed.length = 0;
    await call("submitRating", [a.row, "Luke", 7, null, null, null], LUKE);
    assertEquals(pushed.length, 0);

    // Test button reaches only your own phones.
    assertEquals(await call("pushTest", [], JON), 1);
    assertEquals(pushed.map((p) => p.endpoint.split("/").pop()), ["jon"]);

    // Scheduled reminders need the secret, and never send the same note twice.
    await assertRejects(() => call("pushCron", ["nope"], ""), Error, "Not allowed");
    Deno.env.set("CRON_SECRET", "z".repeat(40));
    const r1 = await call("pushCron", ["z".repeat(40)], "");
    assertEquals(typeof r1.today, "string");
    const r2 = await call("pushCron", ["z".repeat(40)], "");
    assertEquals(r2.sent, []);

    // Unsubscribing removes the phone.
    await call("pushUnsubscribe", ["https://fcm.googleapis.com/fcm/send/jon"], JON);
    await assertRejects(() => call("pushTest", [], JON), Error, "Couldn't reach");
  } finally {
    globalThis.fetch = before;
  }
});

Deno.test("album theme: week switch, own album wins, saved to the account", async () => {
  assertEquals((await call("getData")).me.theme, null);
  assertEquals(await call("setAlbumTheme", [{ week: true }]), { week: true, album: null });
  const own = { album: "Blurryface", artist: "Twenty One Pilots", year: "2015", cover: "https://is1.mzstatic.com/b/600x600bb.jpg" };
  const saved = await call("setAlbumTheme", [{ week: true, album: { ...own, extra: "x" } }]);
  assertEquals(saved, { week: true, album: own });
  assertEquals((await call("getData")).me.theme, { week: true, album: own });
  assertEquals((await call("getData", [], LUKE)).me.theme, null);   // only your own
  await assertRejects(() => call("setAlbumTheme", [{ week: false, album: { ...own, cover: "https://evil.example.com/x.jpg" } }]), Error, "no cover art");
  await assertRejects(() => call("setAlbumTheme", [{ album: { album: "", cover: own.cover } }]), Error, "Pick an album");
  await assertRejects(() => call("setAlbumTheme", ["nope"]), Error, "Send a theme");
  assertEquals(await call("setAlbumTheme", [{ week: false, album: null }]), null);
  assertEquals((await call("getData")).me.theme, null);
});

Deno.test("top 4 favorites: only rated club albums, order, checks, shown to everyone", async () => {
  const d0 = await call("getData");
  assertEquals(d0.favorites.Jonathan, []);
  const rated = d0.albums.filter((a: any) => a.count > 0);
  const fav = (a: any) => ({ album: a.album, artist: a.artist, year: a.year, cover: "https://evil.example.com/x.jpg" });
  const four = rated.slice(0, 4).map(fav);
  const saved = await call("setFavorites", [four]);
  assertEquals(saved.map((x: any) => x.album), four.map((x: any) => x.album));
  assertEquals(saved[0].cover, "https://is1.mzstatic.com/c.jpg");   // the club's own cover, not the one sent
  await assertRejects(() => call("setFavorites", [[{ album: "Yeezus", artist: "Kanye West" }]]), Error, "isn't a club album that's been rated");
  const unrated = d0.albums.find((a: any) => a.count === 0) || d0.slots[0];
  if (unrated?.album) await assertRejects(() => call("setFavorites", [[fav(unrated)]]), Error, "isn't a club album");
  await assertRejects(() => call("setFavorites", [[...four, fav(rated[4])]]), Error, "up to 4");
  await assertRejects(() => call("setFavorites", [[four[0], { ...four[0], album: four[0].album.toLowerCase() + " " }]]), Error, "already in your Top 4");
  await assertRejects(() => call("setFavorites", ["nope"]), Error, "list");
  const seen = await call("getData", [], LUKE);
  assertEquals(seen.favorites.Jonathan.length, 4);
  assertEquals(seen.favorites.Luke, []);
  await call("setFavorites", [[four[3], four[0]]]);
  assertEquals((await call("getData")).favorites.Jonathan.map((x: any) => x.album), [four[3].album, four[0].album]);
  // an old entry that isn't a rated club album is left out of getData
  await sql`update club.members set favorites = ${sql.json([{ album: "Yeezus", artist: "Kanye West", year: "", cover: "" }, four[1]])} where name = 'Jonathan'`;
  assertEquals((await call("getData")).favorites.Jonathan.map((x: any) => x.album), [four[1].album]);
});

Deno.test("album format: vinyl by default, saved to the account, shown to everyone", async () => {
  assertEquals((await call("getData")).formats.Jonathan, "vinyl");
  assertEquals(await call("setFormat", ["cassette"]), "cassette");
  const seen = await call("getData", [], LUKE);
  assertEquals(seen.formats.Jonathan, "cassette");
  assertEquals(seen.formats.Luke, "vinyl");
  await assertRejects(() => call("setFormat", ["8track"]), Error, "Pick vinyl, CD or cassette");
  assertEquals(await call("setFormat", ["cd"]), "cd");
  assertEquals((await call("getData")).formats.Jonathan, "cd");
});

Deno.test("nudges: coming picker only, once a day each, phone note, gone once picked; reminder clock windows", async () => {
  const pushed: string[] = [];
  const before = globalThis.fetch;
  globalThis.fetch = (async (input: any, init?: any) => {
    const url = String(input?.url || input);
    if (url.startsWith("https://fcm.googleapis.com/fcm/send/")) { pushed.push(url.split("/").pop()!); return new Response("", { status: 201 }); }
    return before(input, init);
  }) as typeof fetch;
  const b64u = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const kp = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const lukeSub = { endpoint: "https://fcm.googleapis.com/fcm/send/luke-nudge", keys: { p256dh: b64u(await crypto.subtle.exportKey("raw", kp.publicKey)), auth: b64u(crypto.getRandomValues(new Uint8Array(16))) } };
  // A Pacific wall clock time as a real moment (handles daylight saving).
  const pacific = (day: string, hh: number, mm = 30) => {
    for (const off of ["-08:00", "-07:00"]) {
      const at = new Date(`${day}T${String(hh).padStart(2, "0")}:${mm}:00${off}`);
      const h = Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", hour: "2-digit", hourCycle: "h23" }).format(at)) % 24;
      if (h === hh) return at.toISOString();
    }
    throw new Error("no such Pacific time");
  };
  const shift = (day: string, n: number) => new Date(Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10) + n, 12)).toISOString().slice(0, 10);
  try {
    await call("pushSubscribe", [lukeSub], LUKE);
    await call("chatAway", [], LUKE);
    let d = await call("getData", [], JON);
    const n = d.nudge;
    assert(n, "an open week to nudge about");
    assert(n.date <= shift(d.today, 7), "at most a week out");
    await sql`update club.albums set picked_by = 'Luke' where id = ${n.row}`;     // make it Luke's week
    d = await call("getData", [], JON);
    assertEquals([d.nudge.row, d.nudge.turn, d.nudge.total, d.nudge.mine], [n.row, "Luke", 0, false]);

    await assertRejects(() => call("nudge", [n.row], LUKE), Error, "nudge yourself");
    await assertRejects(() => call("nudge", [n.row + 1], JON), Error, "nobody to nudge");
    d = await call("nudge", [n.row], JON);
    assertEquals(d.nudge.by, [{ name: "Jonathan", n: 1 }]);
    assertEquals([d.nudge.total, d.nudge.mine], [1, true]);
    assert(pushed.includes("luke-nudge") && pushed.every((e) => e.startsWith("luke")), "only Luke's phones: " + pushed);
    await assertRejects(() => call("nudge", [n.row], JON), Error, "already nudged Luke today");
    const seen = (await call("getData", [], LUKE)).nudge;
    assertEquals([seen.turn, seen.mine, seen.by[0].name], ["Luke", false, "Jonathan"]);

    // Reminder clock: only inside the windows, each note once. The database's own token works too.
    pushed.length = 0;
    const Z = "z".repeat(40);
    Deno.env.set("CRON_SECRET", Z);
    const tue = shift(n.date, -2);
    assertEquals((await call("pushCron", [Z, pacific(tue, 17)], "")).sent, []);
    const r1 = await call("pushCron", [Z, pacific(tue, 18)], "");
    assert(r1.sent.includes("turn:Luke"), JSON.stringify(r1));
    assert(pushed.includes("luke-nudge"));
    assert(!(await call("pushCron", [Z, pacific(shift(tue, 1), 8)], "")).sent.includes("turn:Luke"));   // Wednesday catch up: already sent
    assertEquals((await call("pushCron", [Z, pacific(shift(n.date, 1), 10)], "")).sent, []);            // Friday: nothing
    const older = d.albums[d.albums.length - 3];
    assertEquals((await call("pushCron", [Z, pacific(older.date, 8)], "")).sent, []);                   // Thursday before 9 am
    // Same token the migration makes (the sample import above cleared kv after the migrations ran).
    await sql`insert into club.kv (key, value) values ('crontoken', to_jsonb(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''))) on conflict (key) do nothing`;
    const [{ t }] = await sql`select value #>> '{}' t from club.kv where key = 'crontoken'`;
    assert(/^[0-9a-f]{64}$/.test(String(t)), "64 hex token");
    assertEquals((await call("pushCron", [t, pacific(older.date, 10)], "")).sent, ["release"]);
    assertEquals((await call("pushCron", [t, pacific(older.date, 11)], "")).sent, []);
    const [{ via }] = await sql`select value->>'via' via from club.kv where key = 'cronLast'`;
    assertEquals(via, "database");

    // Once Luke picks, there's nothing left to nudge about.
    const r = await call("submitPick", ["Luke", "Nudge Album", "Someone", "2001", "", null], LUKE);
    assertEquals(r.row, n.row);
    assert(!r.data.nudge || r.data.nudge.row !== n.row);
    await assertRejects(() => call("nudge", [n.row], JON), Error, "already picked");
  } finally {
    globalThis.fetch = before;
  }
});

Deno.test("announcements: secret, once per key, newest first, never in the chat", async () => {
  const Z = "z".repeat(40);
  Deno.env.set("CRON_SECRET", Z);
  await assertRejects(() => call("announce", ["nope", "hi", ""], ""), Error, "Not allowed");
  await assertRejects(() => call("getNews", [], ""), Error, "SIGNED_OUT");
  const before = await call("getChat", [0, "", false], LUKE);
  const r = await call("announce", [Z, "New: a Nudge button on Home.", "abc123"], "");
  assertEquals(r.posted, true);
  assertEquals((await call("announce", [Z, "New: a Nudge button on Home.", "abc123"], "")).posted, false);
  const r2 = await call("announce", [Z, "Second note", "abc124"], "");
  const news = await call("getNews", [], LUKE);
  assertEquals(news.slice(0, 2).map((x: any) => [x.id, x.text]), [[r2.id, "Second note"], [r.id, "New: a Nudge button on Home."]]);
  assert(news[0].time > Date.now() - 60000);
  const after = await call("getChat", [0, "", false], LUKE);
  assertEquals([after.last, after.messages.length, after.news], [before.last, before.messages.length, r2.id]);
  assertEquals((await call("getChat", [after.last, after.gen, false], LUKE)).news, r2.id);   // nothing new in the chat: still told
});

Deno.test("album search: a repeat within the hour is answered from the saved list", async () => {
  const before = albumSearches;
  const first = await call("searchAlbums", ["Test  Album"]);
  assertEquals([first.length, first[0].id, albumSearches - before], [1, 1, 1]);
  const again = await call("searchAlbums", ["test album "]);
  assertEquals(again.map((x: any) => [x.id, x.album, x.artist, x.cover]), first.map((x: any) => [x.id, x.album, x.artist, x.cover]));
  assertEquals(albumSearches - before, 1);
  await sql`update club.kv set expires = now() - interval '1 minute' where key = 'search1|test album'`;
  await call("searchAlbums", ["test album"]);
  assertEquals(albumSearches - before, 2);
});

Deno.test("songLinks, avatars, platform", async () => {
  const d = await call("getData");
  const added = d.albums[0];
  const links = await call("songLinks", [added.row, "apple", ["One", "Nope"]]);
  assert(links.Nope.includes("/search"));
  assertEquals((await call("avatars")).Luke, "data:image/jpeg;base64,AAAA");
  assertEquals(await call("setPlatform", ["spotify"]), "spotify");
  await assertRejects(() => call("setPlatform", ["tidal"]), Error, "Pick Spotify");
  await sql.end();
});
