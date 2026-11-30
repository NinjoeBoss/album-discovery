// Song list self check (lookups.ts checkedTracks), with Apple's answers stubbed.
//   deno test -A supabase/tests/lookups_test.ts
// Cases come from real mistakes: Swimming picked up the "Swimming In Circles" box set, and
// The Mollusk once showed a short list.

function assertEquals(a: unknown, b: unknown) { const x = JSON.stringify(a), y = JSON.stringify(b); if (x !== y) throw new Error(`expected ${y}, got ${x}`); }
function assert(c: unknown, msg = "assertion failed") { if (!c) throw new Error(msg); }

const SWIM = ["Come Back to Earth", "Hurt Feelings", "What's the Use?", "Perfecto", "Self Care", "Wings",
  "Ladders", "Small Worlds", "Conversation, Pt. 1", "Dunno", "Jet Fuel", "2009", "So It Goes"];
const CIRCLES = ["Circles", "Complicated", "Blue World", "Good News", "I Can See", "Everybody", "Woods", "Hand Me Downs",
  "That's on Me", "Hands", "Surf", "Once a Day"];

const rel = (id: number, name: string, artist: string, songs: string[], extra: Record<string, unknown> = {}) =>
  ({ wrapperType: "collection", collectionType: "Album", collectionId: id, collectionName: name, artistName: artist, trackCount: songs.length, _songs: songs, ...extra });

const MAC = "Mac Miller";
let catalog: any[] = [];
let searchHits: number[] = [];
let shortBy: Record<number, number> = {};   // release id -> songs Apple leaves out of the lookup

globalThis.fetch = (async (input: any) => {
  const url = new URL(String(input?.url || input));
  const p = url.searchParams;
  if (url.pathname === "/search" && p.get("entity") === "album") {
    return Response.json({ results: searchHits.map((id) => catalog.find((c) => c.collectionId === id)) });
  }
  if (url.pathname === "/search" && p.get("entity") === "musicArtist") return Response.json({ results: [{ artistName: MAC, artistId: 9 }] });
  if (url.pathname === "/lookup" && p.get("entity") === "album") return Response.json({ results: catalog });
  if (url.pathname === "/lookup" && p.get("entity") === "song") {
    const r = catalog.find((c) => c.collectionId === Number(p.get("id")));
    if (!r) return Response.json({ results: [] });
    const songs = r._songs.slice(0, r._songs.length - (shortBy[r.collectionId] || 0));
    return Response.json({ results: [r, ...songs.map((n: string, i: number) => ({ wrapperType: "track", kind: "song", trackName: n, discNumber: 1, trackNumber: i + 1 }))] });
  }
  return Response.json({ results: [] });
}) as typeof fetch;

const L = await import("../functions/api/lookups.ts");

function reset() {
  catalog = [
    rel(500, "Swimming In Circles", MAC, [...SWIM, ...CIRCLES], { collectionExplicitness: "explicit" }),
    rel(1408996052, "Swimming", MAC, SWIM, { collectionExplicitness: "explicit" }),
    rel(1408996099, "Swimming", MAC, SWIM, { collectionExplicitness: "cleaned" }),
    rel(600, "Circles (Deluxe)", MAC, [...CIRCLES, "Right", "Floating"]),
  ];
  searchHits = [500, 1408996052, 1408996099];
  shortBy = {};
}

Deno.test("Swimming: never the box set, even when it comes first", async () => {
  reset();
  const c = await L.checkedTracks("Swimming", MAC);
  assert(c.ok, c.why);
  assertEquals(c.id, 1408996052);
  assertEquals(c.tracks, SWIM);
});

Deno.test("Swimming: search only finds the box set, so the artist's catalog is used", async () => {
  reset();
  searchHits = [500];
  const c = await L.checkedTracks("Swimming", MAC);
  assert(c.ok, c.why);
  assertEquals(c.tracks.length, 13);
});

Deno.test("the edition tapped when adding is used first", async () => {
  reset();
  const c = await L.checkedTracks("Swimming", MAC, 1408996099);
  assertEquals(c.id, 1408996099);
  assertEquals(c.tracks, SWIM);
});

Deno.test("a tapped edition that doesn't match the saved title is not trusted", async () => {
  reset();
  const c = await L.checkedTracks("Swimming", MAC, 500);    // box set id with the name edited to "Swimming"
  assertEquals(c.id, 1408996052);
});

Deno.test("a deluxe edition is used when that is what was added", async () => {
  reset();
  const c = await L.checkedTracks("Circles (Deluxe)", MAC);
  assert(c.ok, c.why);
  assertEquals(c.tracks.length, 14);
});

Deno.test("a short list (songs missing from Apple's answer) is refused, the next edition is tried", async () => {
  reset();
  shortBy = { 1408996052: 3 };
  const c = await L.checkedTracks("Swimming", MAC);
  assertEquals(c.id, 1408996099);
  assertEquals(c.tracks.length, 13);
  shortBy = { 1408996052: 3, 1408996099: 3 };
  const bad = await L.checkedTracks("Swimming", MAC);
  assert(!bad.ok);
  assertEquals(bad.tracks, []);
  assert(String(bad.why).includes("10 of its 13"), bad.why);
});

Deno.test("no release with that title: nothing saved, with a reason", async () => {
  reset();
  searchHits = [500];
  catalog = catalog.filter((c) => c.collectionName === "Swimming In Circles");
  const c = await L.checkedTracks("Swimming", MAC);
  assert(!c.ok);
  assertEquals(c.tracks, []);
  assert(String(c.why).length > 0);
});

Deno.test("title rules", () => {
  assert(L.sameTitle("Swimming", "Swimming"));
  assert(L.sameTitle("Swimming (Deluxe Edition)", "Swimming"));
  assert(L.sameTitle("DAMN.", "DAMN"));
  assert(L.sameTitle("Yeezus - EP", "Yeezus"));
  assert(!L.sameTitle("Swimming In Circles", "Swimming"));
  assert(!L.sameTitle("In Rainbows Disk 2", "In Rainbows"));
});
