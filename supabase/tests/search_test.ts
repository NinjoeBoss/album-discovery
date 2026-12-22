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
let spotifyCalls = 0, songCalls = 0;
let appleDown = false, spotifyDown = false;
let catalogHits: any[] = [];

globalThis.fetch = (async (input: any) => {
  const url = new URL(String(input?.url || input));
  const p = url.searchParams;
  if (url.hostname === "accounts.spotify.com") return Response.json({ access_token: "t", expires_in: 3600 });
  if (url.hostname === "api.spotify.com") {
    spotifyCalls++;
    // Like the real one: more than 10 is refused.
    if (Number(p.get("limit")) > 10) return Response.json({ error: { status: 400, message: "Invalid limit" } }, { status: 400 });
    if (spotifyDown) return new Response("down", { status: 400 });
    return Response.json({ albums: { items: spotifyAlbums } });
  }
  if (appleDown) return new Response("down", { status: 400 });
  if (url.pathname === "/search" && p.get("entity") === "album") return Response.json({ results: albumHits });
  if (url.pathname === "/search" && p.get("entity") === "song") { songCalls++; return Response.json({ results: songHits }); }
  if (url.pathname === "/lookup") return Response.json({ results: catalogHits });
  return new Response("not stubbed", { status: 404 });
}) as typeof fetch;

const { searchAlbums: searchFull } = await import("../functions/api/lookups.ts");
const searchAlbums = async (q: string) => (await searchFull(q)).list;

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

Deno.test("a normal search asks Apple and Spotify, and skips Apple's song index", async () => {
  albumHits = [{ wrapperType: "collection", collectionId: 1, collectionName: "In Rainbows", artistName: "Radiohead",
    artistId: 2, artworkUrl100: cover(2), trackCount: 10, releaseDate: "2007-10-10" }];
  songHits = [song("Award Tour", "explicit")];
  spotifyAlbums = [];
  spotifyCalls = songCalls = 0;
  const list = await searchAlbums("in rainbows");
  assert(spotifyCalls === 1 && songCalls === 0, "asked the wrong services");
  assert(list.length === 1 && list[0].album === "In Rainbows", "unexpected results: " + JSON.stringify(list));
});

// Case from a real miss (Dec 16, 2026): Nathan couldn't find Bangarang by Skrillex. Apple's album index
// returned covers and karaoke copies with "Bangarang" in the name, but not Skrillex's release, and since a
// piano cover carried the title, the song index was never asked.
const SKRILLEX = "Skrillex";
const bangSong = (name: string) => ({
  wrapperType: "track", kind: "song", trackName: name, collectionId: 491596645, collectionName: "Bangarang - EP",
  artistName: SKRILLEX, artistId: 356545647, artworkUrl100: cover(7), trackCount: 7, releaseDate: "2011-12-23T08:00:00Z",
  collectionExplicitness: "explicit",
});
const coverHits = () => [
  { wrapperType: "collection", collectionId: 760198771, collectionName: "Bangarang (Skrillex Dubstep Piano) - Single",
    artistName: "Norman Dück", artistId: 696301264, artworkUrl100: cover(8), trackCount: 1, releaseDate: "2013-11-20" },
  { wrapperType: "collection", collectionId: 677724610, collectionName: "Bangarang (In the Style of Skrillex & Sirah) [Karaoke Version] - Single",
    artistName: "Karaoke Hit Machine", artistId: 575313985, artworkUrl100: cover(9), trackCount: 1, releaseDate: "2013-08-01" },
  ...Array.from({ length: 30 }, (_, i) => ({
    wrapperType: "collection", collectionId: 2000 + i, collectionName: "Bangarang Nights " + i,
    artistName: "Someone " + i, artistId: 800 + i, artworkUrl100: cover(i), trackCount: 10, releaseDate: "2020-01-01" })),
];

Deno.test("a cover that carries the title doesn't stop the search for the real release (Bangarang)", async () => {
  albumHits = coverHits();
  songHits = [bangSong("Bangarang (feat. Sirah)"), bangSong("Kyoto (feat. Sirah)")];
  spotifyAlbums = [];
  for (const term of ["bangarang", "bangarang skrillex", "Bangarang EP"]) {
    const list = await searchAlbums(term);
    assert(list[0].album === "Bangarang" && list[0].artist === SKRILLEX && list[0].id === 491596645,
      `${term}: Skrillex's Bangarang not first: ` + JSON.stringify(list[0]));
    assert(list[0].kind === "EP", "should still be marked as an EP");
    assert(list.filter((x) => x.album === "Bangarang" && x.artist === SKRILLEX).length === 1, `${term}: listed more than once`);
  }
});

Deno.test("an exact-title EP isn't pushed past the 20 shown by albums that only contain the words", async () => {
  albumHits = [...coverHits().slice(2),
    { wrapperType: "collection", collectionId: 491596645, collectionName: "Bangarang - EP", artistName: SKRILLEX,
      artistId: 356545647, artworkUrl100: cover(7), trackCount: 7, releaseDate: "2011-12-23", collectionExplicitness: "explicit" }];
  songHits = [];
  songCalls = 0;
  const list = await searchAlbums("bangarang");
  assert(songCalls === 0, "found by Apple's album index, so the song index shouldn't be asked");
  assert(list[0].id === 491596645, "exact title not first: " + JSON.stringify(list[0]));
});

Deno.test("the artist named in the search wins among releases with the same title", async () => {
  albumHits = [
    { wrapperType: "collection", collectionId: 1, collectionName: "Bangarang", artistName: "Other Band", artistId: 9,
      artworkUrl100: cover(1), trackCount: 9, releaseDate: "2019-01-01" },
    { wrapperType: "collection", collectionId: 491596645, collectionName: "Bangarang - EP", artistName: SKRILLEX,
      artistId: 356545647, artworkUrl100: cover(7), trackCount: 7, releaseDate: "2011-12-23" },
  ];
  songHits = [];
  const list = await searchAlbums("bangarang skrillex");
  assert(list[0].id === 491596645, "Skrillex's copy not first: " + JSON.stringify(list[0]));
});

// Case from a real miss (Dec 19, 2026): Nathan's Bangarang pick was saved as the one song single.
const bangSingle = { wrapperType: "collection", collectionId: 77, collectionName: "Bangarang (feat. Sirah) - Single", artistName: SKRILLEX,
  artistId: 356545647, artworkUrl100: cover(5), trackCount: 1, releaseDate: "2012-02-16", collectionViewUrl: "https://music.apple.com/us/album/single/77" };
const plainSingle = { ...bangSingle, collectionId: 78, collectionName: "Bangarang - Single" };
const bangEp = { ...bangSingle, collectionId: 491596645, collectionName: "Bangarang - EP", trackCount: 8, releaseDate: "2011-12-23",
  artworkUrl100: cover(7), collectionViewUrl: "https://music.apple.com/us/album/bangarang-ep/491596645?uo=4" };

Deno.test("a single never hides or stands in for the release it's named after", async () => {
  albumHits = [plainSingle, bangSingle, bangEp];
  songHits = []; spotifyAlbums = [];
  let list = await searchAlbums("bangarang");
  assert(list.length === 1 && list[0].id === 491596645, "only the EP should show: " + JSON.stringify(list));
  albumHits = [plainSingle];                       // Apple's album index only knows the single
  songHits = [bangSong("Kyoto (feat. Sirah)")];
  list = await searchAlbums("bangarang skrillex");
  assert(list.length === 1 && list[0].id === 491596645, "EP not found through its songs: " + JSON.stringify(list));
});

Deno.test("Spotify: an EP filed under singles is kept, a real single isn't", async () => {
  albumHits = []; songHits = [];
  const sp = (name: string, n: number) => ({ name, album_type: "single", total_tracks: n, artists: [{ name: SKRILLEX }], release_date: "2011-12-23", images: [] });
  spotifyAlbums = [sp("Bangarang", 1), sp("Bangarang EP", 7)];
  const list = await searchAlbums("bangarang");
  assert(list.length === 1 && list[0].tracks === 7 && list[0].kind === "EP" && list[0].album === "Bangarang", JSON.stringify(list));
});

Deno.test("covers and links skip singles, and a tapped single is swapped for the full release", async () => {
  const L = await import("../functions/api/lookups.ts");
  albumHits = [plainSingle, bangEp]; songHits = []; spotifyAlbums = [];
  assert((await L.appleAlbumLink("Bangarang", SKRILLEX)).endsWith("/bangarang-ep/491596645"), "link went to the single");
  assert((await L.findCover("Bangarang", SKRILLEX)).includes("/7/"), "cover came from the single");
  const before = globalThis.fetch;
  globalThis.fetch = (async (input: any) => {
    const u = new URL(String(input));
    if (u.pathname === "/lookup" && u.searchParams.get("id") === "78") return Response.json({ results: [plainSingle] });
    if (u.pathname === "/lookup" && u.searchParams.get("id") === "491596645") return Response.json({ results: [bangEp] });
    return before(input);
  }) as typeof fetch;
  try {
    assert((await L.fullReleaseOf(78, "Bangarang", SKRILLEX))?.id === 491596645, "not swapped for the EP");
    assert(await L.fullReleaseOf(491596645, "Bangarang", SKRILLEX) === null, "the EP isn't a single");
    albumHits = [plainSingle];
    assert((await L.fullReleaseOf(78, "Bangarang", SKRILLEX))?.id === 0, "no full release should be reported");
    assert((await L.appleAlbumLink("Bangarang", SKRILLEX, 491596645)).endsWith("/491596645"), "saved edition not used");
  } finally { globalThis.fetch = before; }
});

// Apple and Spotify searched together (Dec 22, 2026).
const ap = (id: number, name: string, artist: string, artistId = 2) => ({ wrapperType: "collection", collectionId: id, collectionName: name,
  artistName: artist, artistId, artworkUrl100: cover(id), trackCount: 10, releaseDate: "2007-10-10" });
const spo = (name: string, ...artists: string[]) => ({ name, album_type: "album", total_tracks: 10, artists: artists.map((n) => ({ name: n })),
  release_date: "2007-10-10", images: [{ url: "https://i.scdn.co/image/x" }] });

Deno.test("an album both have shows once, as Apple's copy; an edition only Spotify has is added", async () => {
  albumHits = [ap(1, "Watch the Throne", "JAY-Z & Kanye West"), ap(2, "Nevermind (Remastered 2021)", "Nirvana"), ap(3, "Homogenic", "Björk")];
  songHits = [];
  spotifyAlbums = [spo("Watch The Throne", "JAY-Z", "Kanye West"), spo("Watch The Throne (Deluxe)", "JAY-Z", "Kanye West")];
  let list = await searchAlbums("watch the throne");
  const w = list.filter((x) => /throne/i.test(x.album));
  assert(w.length === 2 && w[0].id === 1 && w[1].id === 0 && /Deluxe/.test(w[1].album), JSON.stringify(w));
  spotifyAlbums = [spo("Nevermind (Remastered)", "Nirvana")];
  list = await searchAlbums("nevermind");
  assert(list.filter((x) => /nevermind/i.test(x.album)).length === 1, "remaster listed twice: " + JSON.stringify(list));
  spotifyAlbums = [spo("Homogenic", "Bjork")];
  list = await searchAlbums("homogenic");
  assert(list.filter((x) => x.album === "Homogenic").length === 1 && list[0].id === 3, "accent made a double: " + JSON.stringify(list));
});

Deno.test("same title by another artist stays separate, and non Latin titles don't collapse", async () => {
  albumHits = [ap(1, "Weezer", "Weezer"), ap(5, "無罪モラトリアム", "椎名林檎"), ap(6, "勝訴ストリップ", "椎名林檎")];
  songHits = [];
  spotifyAlbums = [spo("Weezer", "Some Tribute Act")];
  const list = await searchAlbums("weezer");
  assert(list.filter((x) => x.album === "Weezer").length === 2, "different artists were merged");
  assert(list.some((x) => x.id === 5) && list.some((x) => x.id === 6), "Japanese titles collapsed: " + JSON.stringify(list));
});

Deno.test("a Spotify find gets its Apple id from the artist's catalog", async () => {
  albumHits = [ap(1, "Kid A", "Radiohead")];
  catalogHits = [ap(9, "Amnesiac", "Radiohead")];
  songHits = [];
  spotifyAlbums = [spo("Amnesiac", "Radiohead")];
  try {
    const list = await searchAlbums("radiohead");
    assert(list.filter((x) => x.album === "Amnesiac").length === 1 && list.find((x) => x.album === "Amnesiac")!.id === 9, JSON.stringify(list));
  } finally { catalogHits = []; }
});

Deno.test("when one service is down the other still answers, and the list isn't marked complete", async () => {
  albumHits = [ap(1, "In Rainbows", "Radiohead")]; songHits = []; spotifyAlbums = [spo("In Rainbows", "Radiohead")];
  try {
    assert((await searchFull("in rainbows")).complete, "both answered");
    appleDown = true;
    let r = await searchFull("in rainbows");
    assert(!r.complete && r.list.length === 1 && r.list[0].id === 0, "Apple down: " + JSON.stringify(r));
    appleDown = false; spotifyDown = true;
    r = await searchFull("in rainbows");
    assert(!r.complete && r.list.length === 1 && r.list[0].id === 1, "Spotify down: " + JSON.stringify(r));
    appleDown = true;
    let err = "";
    try { await searchFull("in rainbows"); } catch (e) { err = (e as Error).message; }
    assert(/busy/.test(err), "both down should say it's busy");
  } finally { appleDown = spotifyDown = false; }
});

Deno.test("an obscure album with the same title doesn't hide the well known one", async () => {
  albumHits = [ap(345101483, "Midnight Marauders", "Joe Dukie & DJ Fitchie", 7)];
  songHits = [song("Award Tour", "explicit")];
  spotifyAlbums = [spo("Midnight Marauders", TRIBE)];
  const list = await searchAlbums("midnight marauders");
  assert(list[0].id === 265670545, "Tribe's album should be first, with its Apple id: " + JSON.stringify(list));
  assert(list.length === 2 && list[1].id === 345101483, "the other one should still be listed, once each");
});

Deno.test("typing just an artist's name puts their albums above unknown acts' albums called that", async () => {
  albumHits = [ap(50, "Radiohead", "Anchor + Bell", 8), ap(51, "Kid A", "Radiohead"), ap(52, "OK Computer", "Radiohead")];
  songHits = [];
  spotifyAlbums = [spo("OK Computer", "Radiohead")];
  const list = await searchAlbums("radiohead");
  assert(JSON.stringify(list.map((x) => x.id)) === "[52,51,50]", JSON.stringify(list));
});
