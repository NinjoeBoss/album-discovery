// Song list double check (lookups.ts checkedTracks with Spotify as a second opinion), answers stubbed.
//   deno test -A supabase/tests/tracks_check_test.ts
// Case from a real mistake: Midnight Marauders (A Tribe Called Quest) showed the wrong songs. Apple's album
// index doesn't return the album, so only a release that shares its title could be found.

function assertEquals(a: unknown, b: unknown) { const x = JSON.stringify(a), y = JSON.stringify(b); if (x !== y) throw new Error(`expected ${y}, got ${x}`); }
function assert(c: unknown, msg = "assertion failed") { if (!c) throw new Error(msg); }

Deno.env.set("SPOTIFY_CLIENT_ID", "x");
Deno.env.set("SPOTIFY_CLIENT_SECRET", "y");

const TRIBE = "A Tribe Called Quest";
const MM = ["Midnight Marauders Tour Guide", "Steve Biko (Stir It Up)", "Award Tour", "8 Million Stories", "Sucka Nigga",
  "Midnight", "We Can Get Down", "Electric Relaxation", "Clap Your Hands", "Oh My God", "Keep It Rollin'",
  "The Chase, Pt. II", "Lyrics to Go", "God Lives Through"];
const LOW_END = ["Excursions", "Buggin' Out", "Rap Promoter", "Butter", "Verses from the Abstract", "Show Business",
  "Vibes and Stuff", "The Infamous Date Rape", "Check the Rhime", "Everything Is Fair", "Jazz (We've Got)", "Skypager",
  "What?", "Scenario"];

const rel = (id: number, name: string, artist: string, songs: string[], extra: Record<string, unknown> = {}) =>
  ({ wrapperType: "collection", collectionType: "Album", collectionId: id, collectionName: name, artistName: artist, artistId: 1587965,
    trackCount: songs.length, collectionExplicitness: "explicit", _songs: songs, ...extra });

let catalog: any[] = [];       // every Apple release lookup can see
let albumHits: number[] = [];  // what Apple's album search returns
let artistCatalog: number[] = [];
let songHits: number[] = [];   // releases Apple's song search names
let spotifyAlbums: any[] = [];
let spotifySongs: string[] = [];

globalThis.fetch = (async (input: any) => {
  const url = new URL(String(input?.url || input));
  const p = url.searchParams;
  const byId = (id: number) => catalog.find((c) => c.collectionId === id);
  if (url.hostname === "accounts.spotify.com") return Response.json({ access_token: "t", expires_in: 3600 });
  if (url.hostname === "api.spotify.com") {
    if (url.pathname.endsWith("/tracks")) return Response.json({ items: spotifySongs.map((name) => ({ name })), next: null });
    return Response.json({ albums: { items: spotifyAlbums } });
  }
  if (url.pathname === "/search" && p.get("entity") === "album") return Response.json({ results: albumHits.map(byId) });
  if (url.pathname === "/search" && p.get("entity") === "musicArtist") return Response.json({ results: [{ artistName: TRIBE, artistId: 1587965 }] });
  if (url.pathname === "/search" && p.get("entity") === "song") {
    return Response.json({ results: songHits.map(byId).map((r) => ({ wrapperType: "track", kind: "song", trackName: r._songs[0],
      collectionId: r.collectionId, collectionName: r.collectionName, artistName: r.artistName, trackCount: r.trackCount,
      collectionExplicitness: r.collectionExplicitness })) });
  }
  if (url.pathname === "/lookup" && p.get("entity") === "album") return Response.json({ results: artistCatalog.map(byId) });
  if (url.pathname === "/lookup" && p.get("entity") === "song") {
    const r = byId(Number(p.get("id")));
    if (!r) return Response.json({ results: [] });
    return Response.json({ results: [r, ...r._songs.map((n: string, i: number) => ({ wrapperType: "track", kind: "song", trackName: n, discNumber: 1, trackNumber: i + 1 }))] });
  }
  return Response.json({ results: [] });
}) as typeof fetch;

const L = await import("../functions/api/lookups.ts");

function reset() {
  catalog = [
    rel(265670545, "Midnight Marauders", TRIBE, MM),
    rel(111, "Midnight Marauders (Instrumentals)", TRIBE, MM.map((n) => n + " (Instrumental)")),
    rel(222, "Midnight Marauders (A Tribute to A Tribe Called Quest)", "A Tribe Called Quest Tribute Band", LOW_END),
    rel(333, "The Low End Theory", TRIBE, LOW_END),
  ];
  albumHits = [111, 222];        // the real album never comes back from album search
  artistCatalog = [333, 111];    // nor from the artist's catalog
  songHits = [265670545];        // but its songs name it
  spotifyAlbums = [{ id: "sp1", name: "Midnight Marauders", album_type: "album", artists: [{ name: TRIBE }], total_tracks: 14 }];
  spotifySongs = MM.map((n) => n.replace("Pt.", "Part"));
}

Deno.test("Midnight Marauders: found through Apple's song index, never the instrumentals or a tribute", async () => {
  reset();
  const c = await L.checkedTracks("Midnight Marauders", TRIBE);
  assert(c.ok, c.why);
  assertEquals(c.id, 265670545);
  assertEquals(c.tracks, MM);
});

Deno.test("a tapped instrumentals edition is refused", async () => {
  reset();
  const c = await L.checkedTracks("Midnight Marauders", TRIBE, 111);
  assertEquals(c.id, 265670545);
});

Deno.test("an Apple list that disagrees with Spotify's is refused", async () => {
  reset();
  catalog[0] = rel(265670545, "Midnight Marauders", TRIBE, LOW_END);   // Apple serving the wrong songs
  const c = await L.checkedTracks("Midnight Marauders", TRIBE, 265670545);
  assert(c.ok, c.why);
  assertEquals(c.source, "spotify");
  assertEquals(c.tracks.length, 14);
  assert(c.tracks.includes("Award Tour"), "Spotify's list should be used");
});

Deno.test("when Apple has nothing, Spotify's list is used", async () => {
  reset();
  albumHits = []; artistCatalog = []; songHits = [];
  const c = await L.checkedTracks("Midnight Marauders", TRIBE);
  assert(c.ok, c.why);
  assertEquals(c.source, "spotify");
});

Deno.test("a short answer from Spotify doesn't count as a second opinion", async () => {
  reset();
  albumHits = []; artistCatalog = []; songHits = [];
  spotifySongs = MM.slice(0, 9);
  const c = await L.checkedTracks("Midnight Marauders", TRIBE);
  assert(!c.ok);
  assertEquals(c.tracks, []);
});

Deno.test("a deluxe edition still agrees with the standard list", () => {
  assert(L.songsAgree([...MM, "Bonus 1", "Bonus 2", "Bonus 3"], MM));
  assert(L.songsAgree(MM, MM.map((n) => n + " (feat. Someone)")));
  assert(!L.songsAgree(MM, LOW_END));
});
