// Album search (lookups.ts searchAlbums), with Apple's and Spotify's answers stubbed.
//   deno test -A supabase/tests/search_test.ts
// Case from a real miss: Apple's album index never returned Midnight Marauders by A Tribe Called Quest,
// so it couldn't be found for an album color theme or a pick.

function assert(c: unknown, msg = "assertion failed") { if (!c) throw new Error(msg); }

Deno.env.set("SPOTIFY_CLIENT_ID", "x");
Deno.env.set("SPOTIFY_CLIENT_SECRET", "y");

const TRIBE = "A Tribe Called Quest";
const cover = (n: number) => `https://is1-ssl.mzstatic.com/image/thumb/Music/${n}/100x100bb.jpg`;
// Apple's album index: 50 near misses with "midnight" in them, none of them the album.
let albumHits: any[] = [];
let songHits: any[] = [];
let spotifyAlbums: any[] = [];
let spotifyCalls = 0;

globalThis.fetch = (async (input: any) => {
  const url = new URL(String(input?.url || input));
  const p = url.searchParams;
  if (url.hostname === "accounts.spotify.com") return Response.json({ access_token: "t", expires_in: 3600 });
  if (url.hostname === "api.spotify.com") { spotifyCalls++; return Response.json({ albums: { items: spotifyAlbums } }); }
  if (url.pathname === "/search" && p.get("entity") === "album") return Response.json({ results: albumHits });
  if (url.pathname === "/search" && p.get("entity") === "song") return Response.json({ results: songHits });
  if (url.pathname === "/lookup") return Response.json({ results: [] });
  return new Response("not stubbed", { status: 404 });
}) as typeof fetch;

const { searchAlbums } = await import("../functions/api/lookups.ts");

const nearMisses = () => Array.from({ length: 50 }, (_, i) => ({
  wrapperType: "collection", collectionId: 1000 + i, collectionName: "Midnight Thing " + i,
  artistName: "Someone " + i, artistId: 500 + i, artworkUrl100: cover(i), trackCount: 10, releaseDate: "2020-01-01",
}));
const song = (name: string, explicitness: string) => ({
  wrapperType: "track", kind: "song", trackName: name, collectionId: explicitness === "explicit" ? 265670545 : 265670999,
  collectionName: "Midnight Marauders", artistName: TRIBE, artistId: 1587965, artworkUrl100: cover(1),
  trackCount: 14, releaseDate: "1993-11-09T08:00:00Z", collectionExplicitness: explicitness,
});

Deno.test("an album missing from Apple's album index is found through its songs, first in the list", async () => {
  albumHits = nearMisses();
  songHits = [song("Award Tour", "cleaned"), song("Electric Relaxation", "explicit"), song("Steve Biko", "explicit")];
  spotifyAlbums = [];
  const list = await searchAlbums("midnight marauders");
  assert(list.length <= 20, "too many results");
  const first = list[0];
  assert(first.album === "Midnight Marauders" && first.artist === TRIBE, "Midnight Marauders not first: " + JSON.stringify(first));
  assert(first.id === 265670545, "explicit copy should come first");
  assert(first.cover.includes("600x600bb") && first.year === "1993" && first.tracks === 14, "cover, year or song count missing");
  assert(list.filter((x) => x.album === "Midnight Marauders").length === 1, "explicit and clean copies should show once");
});

Deno.test("when Apple has none of it, Spotify's copy is used (with its cover)", async () => {
  albumHits = nearMisses();
  songHits = [];
  spotifyAlbums = [{ name: "Midnight Marauders", album_type: "album", artists: [{ name: TRIBE }], release_date: "1993-11-09",
    total_tracks: 14, images: [{ url: "https://i.scdn.co/image/abc" }] }];
  const list = await searchAlbums("midnight marauders");
  const first = list[0];
  assert(first.album === "Midnight Marauders" && first.cover === "https://i.scdn.co/image/abc" && first.id === 0,
    "Spotify copy not used: " + JSON.stringify(first));
});

Deno.test("only an instrumentals or tribute copy found: the real album is still looked for, and comes first", async () => {
  albumHits = [{ wrapperType: "collection", collectionId: 111, collectionName: "Midnight Marauders (Instrumentals)", artistName: TRIBE,
    artistId: 1587965, artworkUrl100: cover(3), trackCount: 14, releaseDate: "2006-01-01" }];
  songHits = [song("Award Tour", "explicit")];
  spotifyAlbums = [];
  const list = await searchAlbums("midnight marauders");
  assert(list[0].id === 265670545, "real album not first: " + JSON.stringify(list[0]));
  assert(list.some((x) => x.id === 111), "the instrumentals should still be listed, after it");
});

Deno.test("a normal search that finds the album doesn't ask anyone else", async () => {
  albumHits = [{ wrapperType: "collection", collectionId: 1, collectionName: "In Rainbows", artistName: "Radiohead",
    artistId: 2, artworkUrl100: cover(2), trackCount: 10, releaseDate: "2007-10-10" }];
  songHits = [song("Award Tour", "explicit")];
  spotifyCalls = 0;
  const list = await searchAlbums("in rainbows");
  assert(spotifyCalls === 0, "Spotify was asked");
  assert(list.length === 1 && list[0].album === "In Rainbows", "unexpected results: " + JSON.stringify(list));
});
