// Apple Music (iTunes) and Spotify lookups: covers, album/artist/song links, tracklists.
// Ported from the Apps Script files Cover Art.gs, Album Links.gs and Tracklists.gs,
// keeping the same matching rules (standard edition and explicit copy preferred).

type Item = Record<string, any>;

const norm = (s: unknown) => String(s ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const EXTRAS = /\b(deluxe|remaster(ed)?|edition|version|live|anniversary|expanded)\b/;
const EXTRAS_TRACKS = /\b(deluxe|remaster(ed)?|edition|version|live|anniversary|expanded|instrumental)\b/;
/** A different take on an album, not the album: instrumentals, karaoke, tributes, remixes, lullaby covers. */
const VARIANT = /\b(instrumentals?|karaoke|tribute|a ?cappellas?|remix(es|ed)?|reimagined|lullaby|lullabies|8 bit|made famous|in the style of)\b/;
/** Is this release a variant the member didn't ask for? */
const unwantedVariant = (release: unknown, album: unknown) => VARIANT.test(norm(release)) && !VARIANT.test(norm(album));

/**
 * Is this release a single? The club listens to albums, so singles are never searched, matched or saved: a single
 * often has the same name as the album or EP it came from (Nathan's Bangarang pick landed on the one song single).
 * Apple ends a single's name with " - Single". Spotify files EPs under "single" too, so there the song count decides.
 */
export function isSingle(it: Item | null | undefined): boolean {
  const name = String(it?.collectionName || it?.name || "");
  if (/\s-\sSingle$/i.test(name)) return true;
  return it?.album_type === "single" && !/\bEP$/i.test(name) && (Number(it.total_tracks) || 1) <= 3;
}
/** A release's name without the " - EP" Apple adds (or the " EP" Spotify does). */
const plainName = (name: unknown) => String(name || "").replace(/\s-\s(Single|EP)$/i, "").replace(/\s+EP$/i, "").trim();

async function getJson(url: string, init?: RequestInit, tries = 3): Promise<any> {
  let wait = 800;
  for (let i = 0; i < tries; i++) {
    const res = await fetch(url, { ...init, signal: AbortSignal.timeout(6000) });
    if (res.ok) return await res.json();
    if (res.status !== 403 && res.status !== 429 && res.status < 500) throw new Error(`lookup failed (${res.status})`);
    await new Promise((r) => setTimeout(r, wait));
    wait += 800;
  }
  throw new Error("lookup service is busy");
}

const itunes = (path: string) => getJson("https://itunes.apple.com/" + path);

/* ---------- matching ---------- */

export function explicitBonus(it: Item): number {
  const e = String(it?.collectionExplicitness || it?.trackExplicitness || "").toLowerCase();
  return e === "explicit" ? 1 : e === "cleaned" ? -2 : 0;
}

function score(n: string, who: string, a: string, ar: string, extras = EXTRAS) {
  let s = 0;
  if (n === a) s += 10; else if (n.startsWith(a)) s += 5; else if (n.includes(a)) s += 2;
  if (ar && who.includes(ar)) s += 6;
  if (extras.test(n) && !extras.test(a)) s -= 3;
  return s;
}

/** Best iTunes album for a title and artist (score at least 5), or null. */
export function bestMatch(items: Item[], album: string, artist: string, opts: { explicit?: boolean; extras?: RegExp } = {}) {
  const a = norm(album), ar = norm(artist);
  let best: Item | null = null, bestScore = -1;
  for (const it of items) {
    if (isSingle(it)) continue;
    let s = score(norm(plainName(it.collectionName)), norm(it.artistName), a, ar, opts.extras);
    if (opts.explicit !== false) s += explicitBonus(it);
    if (s > bestScore) { best = it; bestScore = s; }
  }
  return bestScore >= 5 ? best : null;
}

/** Every result tied for the best score (at least 5). */
function topMatches(items: Item[], album: string, artist: string, nameOf: (x: Item) => string, artistOf: (x: Item) => string) {
  const a = norm(album), ar = norm(artist);
  const scored = items.filter((it) => !isSingle(it)).map((it) => ({ it, s: score(norm(plainName(nameOf(it))), norm(artistOf(it)), a, ar) + explicitBonus(it) }));
  const top = Math.max(-1, ...scored.map((x) => x.s));
  return top < 5 ? [] : scored.filter((x) => x.s === top).map((x) => x.it);
}

/** Every album Apple lists for an artist (used when plain search misses one). */
export async function artistAlbums(artist: string): Promise<Item[]> {
  artist = String(artist || "").trim();
  if (!artist) return [];
  try {
    const people = (await itunes(`search?entity=musicArtist&limit=5&country=us&term=${encodeURIComponent(artist)}`)).results || [];
    const who = people.find((p: Item) => norm(p.artistName) === norm(artist)) || people[0];
    if (!who?.artistId) return [];
    const list = (await itunes(`lookup?entity=album&limit=200&country=us&id=${who.artistId}`)).results || [];
    return list.filter((r: Item) => r.wrapperType === "collection");
  } catch { return []; }
}

/** One Apple release by its id, or null. */
async function releaseById(id: number): Promise<Item | null> {
  return ((await itunes(`lookup?country=us&id=${id}`)).results || []).find((r: Item) => r.wrapperType === "collection") || null;
}

/** The edition tapped when the album was added, if it's still that album and not a single. */
async function savedEdition(appleId: number | null | undefined, album: string): Promise<Item | null> {
  if (!(Number(appleId) > 0)) return null;
  const it = await releaseById(Number(appleId));
  return it && !isSingle(it) && sameTitle(it.collectionName, album) ? it : null;
}

const big = (u: string) => u.replace("100x100bb", "600x600bb");

/* ---------- album search (Add Album page) ---------- */

/** Album title with edition notes like "(Deluxe)" or "[Remastered]" and " - EP" taken off, for grouping editions. */
const baseTitle = (name: string) =>
  norm(plainName(name).replace(/\s*[\(\[][^\)\]]*[\)\]]/g, "").replace(/\s-\s.*$/, ""));

/** Does an album title carry every word that was searched (or the search carry the whole title)? */
function titleHit(name: unknown, q: string) {
  const b = baseTitle(String(name || "")), n = norm(name);
  if (!n) return false;
  const words = q.split(" ").filter(Boolean);
  return words.every((w) => n.includes(w)) || (b.length >= 3 && q.includes(b));
}

/** Words a note can hold and still leave the release the album itself ("(Deluxe)", "[Explicit]", "(2019 Remaster)"). */
const EDITION_WORDS = new Set(["deluxe", "remaster", "remastered", "edition", "version", "anniversary", "expanded", "explicit",
  "clean", "bonus", "track", "tracks", "special", "super", "complete", "the", "th", "ep", "single"]);
const editionNote = (n: string) => n.split(" ").every((w) => EDITION_WORDS.has(w) || /^\d+(st|nd|rd|th)?$/.test(w));

/**
 * How closely a release answers the search: 0 = the exact title, by an artist the search also names
 * ("bangarang skrillex"); 1 = the exact title; 2 = only contains the words. A note like
 * "(Skrillex Dubstep Piano)" or "[Karaoke Version]" makes it a different release, not an exact title.
 */
function matchTier(name: unknown, artist: unknown, q: string): number {
  const raw = String(name || "").replace(/\s-\s(Single|EP)$/i, "").replace(/\s+EP$/i, "").trim();
  const b = baseTitle(raw);
  if (!b || !q) return 2;
  const notes = [...raw.matchAll(/[\(\[]([^\)\]]*)[\)\]]/g)].map((m) => norm(m[1]));
  if (notes.some((n) => n && !editionNote(n))) return 2;
  const qw = q.split(" "), bw = b.split(" ");
  if (!bw.every((w) => qw.includes(w))) return 2;
  // "bangarang ep" or "bangarang album" still asks for Bangarang.
  const rest = qw.filter((w) => !bw.includes(w) && !["ep", "lp", "album", "single", "by"].includes(w));
  if (!rest.length) return 1;
  const who = norm(artist).split(" ");
  return rest.every((w) => who.includes(w)) ? 0 : 2;
}

/** Albums named by Apple's song index (each song lists its album), for albums the album index misses. */
async function albumsFromSongs(query: string, q: string, failed?: () => void): Promise<Item[]> {
  try {
    const songs = (await itunes(`search?entity=song&limit=50&country=us&term=${encodeURIComponent(query)}`)).results || [];
    const out: Item[] = [], seen = new Set<number>();
    for (const s of songs) {
      if (!s.collectionId || seen.has(s.collectionId) || !titleHit(s.collectionName, q)) continue;
      seen.add(s.collectionId);
      out.push({
        wrapperType: "collection", collectionId: s.collectionId, collectionName: s.collectionName,
        artistId: s.artistId, artistName: s.collectionArtistName || s.artistName, releaseDate: s.releaseDate,
        artworkUrl100: s.artworkUrl100, trackCount: s.trackCount, collectionExplicitness: s.collectionExplicitness,
      });
    }
    // Explicit copy before the clean one, like everywhere else.
    return out.sort((x, y) => explicitBonus(y) - explicitBonus(x));
  } catch { failed?.(); return []; }
}

/**
 * Spotify's album search, shaped like Apple's results (no Apple id, so song lists come from the usual lookup).
 * null when Spotify didn't answer. Spotify refuses any search asking for more than 10 (its Feb 2026 rules).
 */
async function spotifyAlbumSearch(query: string): Promise<Item[] | null> {
  if (!spotifyReady()) return [];
  try {
    const list = ((await spotify(`search?type=album&limit=10&market=US&q=${encodeURIComponent(query)}`)).albums || {}).items || [];
    return list.filter((a: Item) => a && a.name).map((a: Item) => ({
      wrapperType: "collection", collectionId: 0, collectionName: isSingle(a) ? a.name + " - Single" : a.album_type === "single" ? plainName(a.name) + " - EP" : a.name,
      artistName: (a.artists || []).map((x: Item) => x.name).filter(Boolean).join(" & "),
      releaseDate: a.release_date || "", trackCount: a.total_tracks || 0,
      spotifyCover: ((a.images || [])[0] || {}).url || "",
    }));
  } catch (e) {
    console.warn("Spotify album search failed:", (e as Error)?.message || e);
    return null;
  }
}

/** Letters and numbers of any alphabet, accents off, so "Björk" and "Bjork" match and Japanese titles aren't blank. */
const fold = (s: unknown) => String(s ?? "").normalize("NFKD").replace(/\p{M}+/gu, "").toLowerCase()
  .replace(/[‘’'`]/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** The same edition named two ways ("Nevermind (Remastered 2021)" and "Nevermind (Remaster)") gives the same key; "(Deluxe)" doesn't. */
function editionKey(name: unknown): string {
  const notes: string[] = [];
  const base = plainName(name).replace(/\s*[\(\[]([^\)\]]*)[\)\]]/g, (_, n) => { notes.push(n); return ""; })
    .replace(/\s-\s(.*)$/, (_, n) => { notes.push(n); return ""; });
  const words = notes.map(fold).filter((n) => !/^(feat|ft|with)\b/.test(n)).join(" ").split(" ")
    .filter((w) => w && !/^(remaster(ed)?|edition|version|explicit|clean|the|(19|20)\d\d)$/.test(w));
  return [fold(base), ...words].join(" ").trim();
}

/** Do two artist credits share a name? ("Kanye West, JAY Z" and "JAY-Z & Kanye West") */
function shareArtist(a: unknown, b: unknown): boolean {
  if (fold(a) === fold(b)) return true;
  const names = (s: unknown) => String(s ?? "").split(/,|&|\s(?:and|x|feat\.?|ft\.?|with)\s/i).map(fold).filter(Boolean);
  const other = new Set(names(b));
  return names(a).some((n) => other.has(n));
}

/** Waits for p, but no longer than ms (then null). */
async function within<T>(p: Promise<T>, ms: number): Promise<T | null> {
  let t: ReturnType<typeof setTimeout> | undefined;
  try { return await Promise.race([p, new Promise<null>((r) => { t = setTimeout(() => r(null), ms); })]); }
  finally { clearTimeout(t); }
}

/**
 * Album search. Apple and Spotify are asked at the same time and their answers merged: an album both have shows
 * once, as Apple's copy (its id pins the exact edition and song list). If one of them is down, the other's
 * answers are used. complete is false when something didn't answer, so index.ts doesn't save that list.
 */
export async function searchAlbums(query: string): Promise<{ list: Item[]; complete: boolean }> {
  query = String(query || "").trim();
  if (query.length < 2) return { list: [], complete: false };
  let complete = true;
  const missed = () => { complete = false; };
  const q = norm(query);
  const asked = spotifyAlbumSearch(query); // never throws
  let items: Item[] = [], appleUp = true;
  try {
    items = (await getJson(`https://itunes.apple.com/search?entity=album&limit=50&country=us&term=${encodeURIComponent(query)}`, undefined, 2)).results || [];
  } catch (e) {
    console.warn("Apple album search failed:", (e as Error)?.message || e);
    appleUp = false;
    missed();
  }

  // Plain search only returns Apple's top hits, so deluxe and other editions of an album often get crowded out
  // by other artists' albums with similar names. Pull the full catalog of the top artists that matched and add
  // every edition that shares a title with an album already found (or contains the search words).
  const artistIds: number[] = [];
  for (const it of items) {
    if (it.artistId && !artistIds.includes(it.artistId)) artistIds.push(it.artistId);
    if (artistIds.length >= 3) break;
  }
  const bases = new Set(items.map((it) => baseTitle(it.collectionName)).filter(Boolean));
  const catalog: Item[] = (await Promise.all(artistIds.map((id) =>
    itunes(`lookup?entity=album&limit=200&country=us&id=${id}`).then((r) => r.results || []).catch(() => { missed(); return []; }))))
    .flat().filter((it: Item) => it.wrapperType === "collection");
  const have = new Set(items.map((it) => it.collectionId));
  let extra: Item[] = [];
  for (const it of catalog) {
    if (have.has(it.collectionId)) continue;
    const b = baseTitle(it.collectionName), n = norm(it.collectionName);
    if (!bases.has(b) && !(q && (n.includes(q) || q.includes(b) && b.length >= 3))) continue;
    have.add(it.collectionId);
    extra.push(it);
  }

  // Singles go now, after they've helped find the artist's catalog: one named like the album it came from would
  // otherwise count as finding the album, or take its place in the list (both show as just "Bangarang").
  items = items.filter((it) => !isSingle(it));
  extra = extra.filter((it) => !isSingle(it));

  const answer = await within(asked, appleUp ? 2500 : 6000);
  if (!answer) missed();
  if (!appleUp && !answer?.length) throw new Error("Album search is busy right now. Try again in a minute, or type the album in by hand.");
  let spotifyHits = (answer || []).filter((it) => !isSingle(it));

  // Each Spotify album becomes Apple's copy of the same edition when Apple has one.
  const appleCopy = (sp: Item, from: Item[]) => {
    const key = editionKey(sp.collectionName);
    const same = from.filter((it) => editionKey(it.collectionName) === key && shareArtist(it.artistName, sp.artistName));
    return same.find((it) => fold(plainName(it.collectionName)) === fold(plainName(sp.collectionName))) || same[0];
  };
  let apple = [...items, ...extra, ...catalog.filter((it) => !isSingle(it)).sort((x, y) => explicitBonus(y) - explicitBonus(x))];

  // Apple's album index sometimes leaves out albums that are in the store (Midnight Marauders by
  // A Tribe Called Quest never came back, only one by Joe Dukie; Bangarang by Skrillex didn't either, while a
  // piano cover called "Bangarang (Skrillex Dubstep Piano)" did). So when Apple gave no release with exactly the
  // searched title, or not the one Spotify puts first, also look through its song index (every song names its
  // album). That's how the album gets its Apple id. A variant (instrumentals, karaoke, a tribute) doesn't count.
  const exactHit = (it: Item) => matchTier(it.collectionName, it.artistName, q) < 2 && !unwantedVariant(it.collectionName, query);
  const wanted = spotifyHits.find(exactHit);
  let fromSongs: Item[] = [];
  if (appleUp && q && (!apple.some(exactHit) || (wanted && !appleCopy(wanted, apple)))) {
    fromSongs = (await albumsFromSongs(wanted ? plainName(wanted.collectionName) + " " + wanted.artistName : query, q, missed)).filter((it) => !isSingle(it));
    apple = [...apple, ...fromSongs];
  }
  const found = [...items, ...extra, ...fromSongs].some(exactHit);
  if (found) {
    // Apple has the title, so Spotify's looser guesses would only be clutter: keep those that carry every searched word.
    const words = fold(query).split(" ");
    spotifyHits = spotifyHits.filter((it) => { const n = fold(it.collectionName + " " + it.artistName); return words.every((w) => n.includes(w)); });
  }
  spotifyHits = spotifyHits.map((sp) => appleCopy(sp, apple) || sp);
  // Just an artist's name was typed ("radiohead"): their albums go above unknown acts' albums called "Radiohead".
  const byName = (it: Item) => String(it.artistName || "").split(/,|&/).some((n) => fold(n) === fold(query));
  const artistSearch = !!spotifyHits[0] && byName(spotifyHits[0]);

  // Take turns, so each service's best answers are near the top. Spotify first: it puts the well known release
  // first, where Apple mixes in obscure ones with the same title.
  const merged: Item[] = [...fromSongs];
  for (let i = 0; i < Math.max(items.length, spotifyHits.length); i++) merged.push(...[spotifyHits[i], items[i]].filter(Boolean));
  items = [...merged, ...extra];

  const seen = new Set<string>(), out: (Item & { _base: string; _i: number; _tier: number })[] = [];
  items.forEach((it, i) => {
    if (!it.collectionName) return;
    const raw = String(it.collectionName);
    const kind = /\s-\sEP$/i.test(raw) ? "EP" : "Album";
    const name = raw.replace(/\s-\sEP$/i, "").trim();
    const key = fold(name) + "|" + fold(it.artistName);
    if (seen.has(key)) return;
    seen.add(key);
    out.push({
      album: name, artist: String(it.artistName || ""), year: String(it.releaseDate || "").slice(0, 4),
      cover: it.artworkUrl100 ? big(it.artworkUrl100) : String(it.spotifyCover || ""), tracks: it.trackCount || 0, kind, id: Number(it.collectionId) || 0,
      _base: baseTitle(raw) + "|" + norm(it.artistName), _i: i,
      _tier: unwantedVariant(raw, query) ? 2 : artistSearch && byName(it) ? 0 : matchTier(raw, it.artistName, q),
    });
  });

  // Exact titles first (by an artist the search names, then anyone's), so a release named just what was
  // typed is never pushed past the 20 shown by albums that only contain the words, even when Apple
  // calls it an EP. Then albums before EPs. Each album's editions stay
  // together, in the order the first one was found, original first.
  const firstAt = new Map<string, number>(), groupTier = new Map<string, number>();
  out.forEach((x, i) => {
    if (!firstAt.has(x._base)) firstAt.set(x._base, i);
    groupTier.set(x._base, Math.min(groupTier.get(x._base) ?? 2, x._tier));
  });
  const tier = (x: Item) => groupTier.get(x._base)!;
  const rank = (x: Item) => (x.kind === "Album" ? 0 : 1);
  const odd = (x: Item) => (unwantedVariant(x.album, query) ? 2 : 0) + (EXTRAS.test(norm(x.album)) ? 1 : 0);
  out.sort((x, y) => tier(x) - tier(y) || rank(x) - rank(y) || firstAt.get(x._base)! - firstAt.get(y._base)! || odd(x) - odd(y) || x._i - y._i);
  return { list: out.slice(0, 20).map(({ _base, _i, _tier, ...x }) => x), complete };
}

/* ---------- cover ---------- */

export async function findCover(album: string, artist: string, appleId?: number | null): Promise<string> {
  try {
    const saved = await savedEdition(appleId, album);
    if (saved?.artworkUrl100) return big(saved.artworkUrl100);
    const results = (await itunes(`search?entity=album&limit=10&country=us&term=${encodeURIComponent(album + " " + artist)}`)).results || [];
    let pick = bestMatch(results, album, artist);
    if (!pick) pick = bestMatch(await artistAlbums(artist), album, artist);
    return pick?.artworkUrl100 ? big(pick.artworkUrl100) : "";
  } catch { return ""; }
}

/* ---------- genre ---------- */

/** Apple's genre names, tidied into the club's buckets (one per album, so the stats can group them). */
const GENRES: Record<string, string> = {
  "hip-hop/rap": "Hip Hop", "hip-hop": "Hip Hop", "rap": "Hip Hop", "west coast rap": "Hip Hop", "east coast rap": "Hip Hop",
  "hardcore rap": "Hip Hop", "gangsta rap": "Hip Hop", "underground rap": "Hip Hop", "alternative rap": "Hip Hop",
  "r&b/soul": "R&B and Soul", "r&b": "R&B and Soul", "soul": "R&B and Soul", "contemporary r&b": "R&B and Soul", "neo-soul": "R&B and Soul",
  "metal": "Metal", "heavy metal": "Metal", "death metal/black metal": "Metal", "hard rock": "Hard Rock",
  "alternative": "Alternative", "indie rock": "Alternative", "college rock": "Alternative", "punk": "Punk", "emo": "Alternative",
  "rock": "Rock", "prog-rock/art rock": "Rock", "psychedelic": "Rock", "classic rock": "Rock", "adult alternative": "Alternative",
  "pop": "Pop", "pop/rock": "Pop", "k-pop": "Pop", "teen pop": "Pop", "singer/songwriter": "Singer Songwriter",
  "electronic": "Electronic", "dance": "Electronic", "house": "Electronic", "techno": "Electronic", "electronica": "Electronic", "idm/experimental": "Electronic",
  "country": "Country", "americana": "Country", "jazz": "Jazz", "blues": "Blues", "folk": "Folk", "christian": "Christian",
  "christian & gospel": "Christian", "gospel": "Christian", "soundtrack": "Soundtrack", "reggae": "Reggae", "latin": "Latin",
  "urbano latino": "Latin", "classical": "Classical", "world": "World", "funk": "R&B and Soul", "disco": "Electronic",
};
export const tidyGenre = (g: unknown) => {
  const k = String(g ?? "").trim().toLowerCase();
  return k ? GENRES[k] || String(g).trim().replace(/-/g, " ").replace(/\//g, " and ") : "";
};

/** Genre (and release year, for albums saved without one) from Apple's listing of the album. */
export async function findGenre(album: string, artist: string): Promise<{ genre: string; year: string } | null> {
  const results = (await itunes(`search?entity=album&limit=10&country=us&term=${encodeURIComponent(album + " " + (artist || ""))}`)).results || [];
  let pick = bestMatch(results, album, artist);
  if (!pick && artist) pick = bestMatch(await artistAlbums(artist), album, artist);
  if (!pick) return null;
  return { genre: tidyGenre(pick.primaryGenreName), year: String(pick.releaseDate || "").slice(0, 4) };
}

/* ---------- tracklist ---------- */
// Every song list is checked before it is saved (see checkedTracks). Rules learned the hard way:
// never take the edition with the most songs (The Mollusk picked up a 70+ song release), and never
// take a release whose title only starts with the album's (Swimming picked up "Swimming In Circles",
// the box set of Swimming + Circles).

/** Words that mean a release bundles several albums instead of being the album. */
const BUNDLE = /\b(box set|boxset|collection|anthology|trilogy|discography|the complete|albums|essentials|greatest hits|best of)\b/;

/** Is this Apple release the album itself? Same title once notes like "(Deluxe)" or " - EP" are taken off. */
export function sameTitle(release: string, album: string) {
  const r = baseTitle(release), a = baseTitle(album);
  return (!!a && r === a) || (!!norm(album) && norm(release) === norm(album));
}

function sameArtist(apple: string, artist: string) {
  const a = norm(apple), b = norm(artist);
  if (!b) return true;
  if (!a) return false;
  return a.includes(b) || b.includes(a) || artistNames(artist).some((n) => a.includes(norm(n))) || artistNames(apple).some((n) => b.includes(norm(n)));
}

/** Why this release's song list can't be used for the album, or "" when it passes. */
export function tracklistProblem(release: Item, songs: Item[], album: string, artist: string): string {
  const name = String(release?.collectionName || "");
  if (!sameTitle(name, album)) return `"${name}" is a different title`;
  if (!sameArtist(release.artistName, artist)) return `"${name}" is by ${release.artistName}`;
  if (isSingle(release)) return `"${name}" is a single, not the album`;
  if (BUNDLE.test(norm(name)) && !BUNDLE.test(norm(album))) return `"${name}" is a bundle of albums`;
  if (unwantedVariant(name, album)) return `"${name}" is an instrumental, karaoke, tribute or remix version`;
  if (!songs.length) return `"${name}" came back with no songs`;
  const want = Number(release.trackCount) || 0;
  if (want && songs.length !== want) return `"${name}" came back with ${songs.length} of its ${want} songs`;
  return "";
}

/** Apple releases that could be the album, best first: exact title, then the plain edition, then explicit. Never by song count. */
export function trackCandidates(items: Item[], album: string, artist: string): Item[] {
  const a = norm(album);
  const extrasOk = EXTRAS_TRACKS.test(a);
  const seen = new Set<number>();
  return items
    .filter((it) => it.collectionId && it.wrapperType !== "track" && !isSingle(it) && sameTitle(it.collectionName, album) && sameArtist(it.artistName, artist)
      && !(BUNDLE.test(norm(it.collectionName)) && !BUNDLE.test(a)) && !unwantedVariant(it.collectionName, album)
      && !seen.has(it.collectionId) && seen.add(it.collectionId))
    .map((it, i) => ({ it, i, k: [norm(plainName(it.collectionName)) === a ? 0 : 1, !extrasOk && EXTRAS_TRACKS.test(norm(it.collectionName)) ? 1 : 0, -explicitBonus(it)] }))
    .sort((x, y) => x.k[0] - y.k[0] || x.k[1] - y.k[1] || x.k[2] - y.k[2] || x.i - y.i)
    .map((x) => x.it);
}

async function releaseSongs(id: number) {
  const res = (await itunes(`lookup?entity=song&limit=200&country=us&id=${id}`)).results || [];
  const release = res.find((r: Item) => r.wrapperType === "collection") || null;
  const songs = res
    .filter((r: Item) => r.wrapperType === "track" && r.kind === "song")
    .sort((a: Item, b: Item) => (a.discNumber - b.discNumber) || (a.trackNumber - b.trackNumber));
  return { release, songs };
}

const songNames = (songs: Item[]) => {
  const out: string[] = [];
  for (const s of songs) {
    const n = String(s.trackName || "").trim();
    if (n && !out.includes(n)) out.push(n);
  }
  return out;
};

export type TrackCheck = { ok: boolean; tracks: string[]; id?: number; release?: string; why?: string; source?: "apple" | "spotify" };

/** A song name with notes like "(feat. X)", "[Remastered]" or " - 2019 Remaster" taken off, for comparing lists. */
const songKey = (n: string) => norm(String(n || "").replace(/\s*[\(\[][^\)\]]*[\)\]]/g, "").replace(/\s-\s.*$/, "")
  .replace(/\b(feat|ft)\b.*$/i, "")).replace(/\bpart\b/g, "pt");

/** The same song name, ignoring case and punctuation (not notes like "(Instrumental)"). */
export const sameSong = (a: unknown, b: unknown) => norm(a) === norm(b);

/**
 * Do two song lists describe the same album? At least 80% of the shorter list has to be in the longer one,
 * so a deluxe edition agrees with the standard one, but a different album, a compilation or a mix-up doesn't.
 */
export function songsAgree(a: string[], b: string[]): boolean {
  if (!a.length || !b.length) return false;
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  const have = new Set(long.map(songKey));
  return short.filter((n) => have.has(songKey(n))).length / short.length >= 0.8;
}

/**
 * Spotify's song list for the album, as a second opinion: the same title and artist, not a bundle or a variant,
 * and every song came back. null when Spotify isn't set up, has no such album, or doesn't answer.
 */
export async function spotifyTracks(album: string, artist: string): Promise<{ name: string; tracks: string[] } | null> {
  if (!spotifyReady()) return null;
  try {
    const clean = (s: string) => String(s || "").replace(/[‘’'"]/g, "").replace(/\s+/g, " ").trim();
    const q = artist ? `album:"${clean(album)}" artist:"${clean(artist)}"` : clean(album);
    let items: Item[] = ((await spotify(`search?type=album&limit=10&market=US&q=${encodeURIComponent(q)}`)).albums || {}).items || [];
    const a = norm(album);
    items = items.filter((x) => x && x.id && !isSingle(x) && sameTitle(x.name, album) && sameArtist((x.artists || []).map((y: Item) => y.name).join(", "), artist)
      && !(BUNDLE.test(norm(x.name)) && !BUNDLE.test(a)) && !unwantedVariant(x.name, album))
      .sort((x, y) => (norm(x.name) === a ? 0 : 1) - (norm(y.name) === a ? 0 : 1) || (x.album_type === "album" ? 0 : 1) - (y.album_type === "album" ? 0 : 1));
    const pick = items[0];
    if (!pick) return null;
    const names: string[] = [];
    for (let off = 0; off < 300; off += 50) {
      const page = await spotify(`albums/${pick.id}/tracks?limit=50&offset=${off}&market=US`);
      for (const t of page.items || []) if (t?.name) names.push(String(t.name).trim());
      if (!page.next) break;
    }
    const want = Number(pick.total_tracks) || 0;
    if (!names.length || (want && names.length !== want)) return null;
    return { name: String(pick.name), tracks: names };
  } catch { return null; }
}

/**
 * The album's song list, checked: it comes from the exact Apple edition the member tapped when adding the
 * album (appleId) when there is one, and is only used when the release has the same title and artist, is not
 * a bundle of albums or a variant (instrumentals, karaoke, tribute), and every one of its songs came back.
 * When Spotify is set up, its list for the same album is a second check: an Apple list that doesn't agree with
 * it is refused, and Spotify's list is used when no Apple edition passes (Apple's index sometimes misses an
 * album outright, as with Midnight Marauders). Otherwise ok is false, tracks is empty and why says what failed,
 * so a wrong list is never saved.
 */
export async function checkedTracks(album: string, artist: string, appleId?: number | null): Promise<TrackCheck> {
  const problems: string[] = [];
  const tried = new Set<number>();
  let second: { name: string; tracks: string[] } | null | undefined;
  const secondOpinion = async () => (second === undefined ? (second = await spotifyTracks(album, artist)) : second);
  const tryRelease = async (id: number): Promise<TrackCheck | null> => {
    if (tried.has(id)) return null;
    tried.add(id);
    const { release, songs } = await releaseSongs(id);
    if (!release) { problems.push(`Apple has no album ${id}`); return null; }
    const why = tracklistProblem(release, songs, album, artist);
    if (why) { problems.push(why); return null; }
    const tracks = songNames(songs);
    const sp = await secondOpinion();
    if (sp && !songsAgree(tracks, sp.tracks)) { problems.push(`"${release.collectionName}" doesn't match Spotify's song list`); return null; }
    return { ok: true, tracks, id, release: String(release.collectionName), source: "apple" };
  };

  if (appleId && Number(appleId) > 0) {
    const hit = await tryRelease(Number(appleId));
    if (hit) return hit;
  }
  // Apple's album search first. When it has no release with exactly this title, also look through the
  // artist's catalog and Apple's song index (every song names its album), which find albums the search misses.
  const exact = (list: Item[]) => list.some((c) => norm(plainName(c.collectionName)) === norm(album));
  const results = (await itunes(`search?entity=album&limit=25&country=us&term=${encodeURIComponent(album + " " + (artist || ""))}`)).results || [];
  let cands = trackCandidates(results, album, artist);
  if (!exact(cands) && artist) cands = trackCandidates([...cands, ...await artistAlbums(artist)], album, artist);
  if (!exact(cands)) cands = trackCandidates([...cands, ...await albumsFromSongs(album + " " + (artist || ""), norm(album))], album, artist);
  for (const c of cands.slice(0, 4)) {
    const hit = await tryRelease(c.collectionId);
    if (hit) return hit;
  }
  const sp = await secondOpinion();
  if (sp) return { ok: true, tracks: sp.tracks, release: sp.name, source: "spotify" };
  return { ok: false, tracks: [], why: problems.join("; ") || `Apple has no album called "${album}" by ${artist || "that artist"}` };
}

/**
 * Last check before a pick or share is saved: if the tapped release is a single, the full release (album or EP) with
 * the same name and artist, or id 0 when there isn't one. null when it isn't a single.
 */
export async function fullReleaseOf(id: number, album: string, artist: string): Promise<{ id: number; album: string; cover: string } | null> {
  if (!isSingle(await releaseById(id))) return null;
  const search = (await itunes(`search?entity=album&limit=50&country=us&term=${encodeURIComponent(album + " " + artist)}`)).results || [];
  const all = [...search, ...await artistAlbums(artist), ...await albumsFromSongs(album + " " + artist, norm(album))];
  const hit = trackCandidates(all, album, artist)[0];
  return hit ? { id: hit.collectionId, album: plainName(hit.collectionName), cover: hit.artworkUrl100 ? big(hit.artworkUrl100) : "" } : { id: 0, album, cover: "" };
}

/* ---------- Spotify ---------- */

let spotifyToken: { token: string; until: number } | null = null;

async function spotify(path: string): Promise<any> {
  const id = (Deno.env.get("SPOTIFY_CLIENT_ID") || "").trim();
  const secret = (Deno.env.get("SPOTIFY_CLIENT_SECRET") || "").trim();
  if (!id || !secret) throw new Error("Spotify keys not set");
  if (!spotifyToken || Date.now() > spotifyToken.until) {
    const res = await fetch("https://accounts.spotify.com/api/token", {
      method: "POST",
      headers: { Authorization: "Basic " + btoa(id + ":" + secret), "Content-Type": "application/x-www-form-urlencoded" },
      body: "grant_type=client_credentials",
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) throw new Error(`Spotify sign in failed (${res.status})`);
    const j = await res.json();
    spotifyToken = { token: j.access_token, until: Date.now() + Math.max(60, j.expires_in - 120) * 1000 };
  }
  return getJson("https://api.spotify.com/v1/" + path, { headers: { Authorization: "Bearer " + spotifyToken.token } }, 2);
}

export const spotifyReady = () => !!(Deno.env.get("SPOTIFY_CLIENT_ID") && Deno.env.get("SPOTIFY_CLIENT_SECRET"));

async function spotifyHasExplicit(albumId: string): Promise<boolean | null> {
  try { return ((await spotify(`albums/${albumId}/tracks?limit=50&market=US`)).items || []).some((t: Item) => t.explicit); }
  catch { return null; }
}

/* ---------- album links ---------- */

export async function appleAlbumLink(album: string, artist: string, appleId?: number | null): Promise<string> {
  const saved = await savedEdition(appleId, album);
  if (saved?.collectionViewUrl) return String(saved.collectionViewUrl).split("?")[0];
  const results = (await itunes(`search?entity=album&limit=10&country=us&term=${encodeURIComponent(album + " " + (artist || ""))}`)).results || [];
  const nameOf = (r: Item) => r.collectionName, artistOf = (r: Item) => r.artistName;
  let pick = topMatches(results, album, artist, nameOf, artistOf)[0];
  let mine: Item[] | null = null;
  if (!pick) { mine = await artistAlbums(artist); pick = topMatches(mine, album, artist, nameOf, artistOf)[0]; }
  if (!pick) return "";
  if (pick.collectionExplicitness === "cleaned") {
    const n = norm(pick.collectionName);
    const exp = (mine || await artistAlbums(artist)).find((r) => r.collectionExplicitness === "explicit" && norm(r.collectionName) === n);
    if (exp?.collectionViewUrl) pick = exp;
  }
  return String(pick.collectionViewUrl || "").split("?")[0];
}

export async function spotifyAlbumLink(album: string, artist: string): Promise<string> {
  if (!spotifyReady()) return "";
  const clean = (s: string) => String(s || "").replace(/[‘’'"]/g, "").replace(/\s+/g, " ").trim();
  const a = clean(album), ar = clean(artist);
  const queries = [...(ar ? [`album:"${a}" artist:"${ar}"`] : []), ar ? a + " " + ar : a, ...(ar ? [`artist:"${ar}" ${a}`] : [])];
  for (const q of queries) {
    const items = ((await spotify(`search?type=album&limit=10&q=${encodeURIComponent(q)}`)).albums || {}).items || [];
    const tied = topMatches(items, album, artist, (x) => x.name, (x) => (x.artists || []).map((y: Item) => y.name).join(", "));
    if (!tied.length) continue;
    let pick = tied[0];
    if (tied.length > 1) {
      for (const t of tied.slice(0, 3)) if (await spotifyHasExplicit(t.id) === true) { pick = t; break; }
    }
    return pick.external_urls?.spotify || "";
  }
  return "";
}

export const searchLink = (service: string, q: string) =>
  service === "apple" ? "https://music.apple.com/us/search?term=" + encodeURIComponent(q) : "https://open.spotify.com/search/" + encodeURIComponent(q);

/* ---------- artist links ---------- */

const artistNorm = (s: unknown) => String(s ?? "").toLowerCase().replace(/[‘’'".]/g, "").replace(/[^a-z0-9$¥]+/g, " ").trim();

function artistNames(artist: string) {
  const first = artist.split(/\s*(?:,|&|\band\b|\bx\b|\bfeat\.?|\bft\.?|\bwith\b)\s*/i)[0].trim();
  return first && first.toLowerCase() !== artist.toLowerCase() ? [artist, first] : [artist];
}

function pickArtist(items: Item[], name: string, nameOf: (x: Item) => string) {
  const n = artistNorm(name);
  const exact = items.find((it) => artistNorm(nameOf(it)) === n);
  if (exact) return exact;
  const top = items[0];
  return top && n && artistNorm(nameOf(top)).includes(n) ? top : null;
}

export async function artistLink(service: "spotify" | "apple", artist: string): Promise<string> {
  artist = String(artist || "").trim();
  if (!artist) return "";
  for (const name of artistNames(artist)) {
    if (service === "apple") {
      const items = (await itunes(`search?entity=musicArtist&limit=10&country=us&term=${encodeURIComponent(name)}`)).results || [];
      const p = pickArtist(items, name, (a) => a.artistName);
      if (p?.artistLinkUrl) return String(p.artistLinkUrl).split("?")[0];
    } else {
      if (!spotifyReady()) return "";
      const q = `artist:"${name.replace(/[‘’'"]/g, "")}"`;
      const items = ((await spotify(`search?type=artist&limit=10&q=${encodeURIComponent(q)}`)).artists || {}).items || [];
      const p = pickArtist(items, name, (a) => a.name);
      if (p?.external_urls?.spotify) return p.external_urls.spotify;
    }
  }
  return "";
}

/* ---------- song links ---------- */

const songNorm = (s: unknown) => String(s ?? "").toLowerCase()
  .replace(/\s*[\(\[][^\)\]]*[\)\]]/g, " ").replace(/\s+-\s+.*$/, "")
  .replace(/[‘’'".]/g, "").replace(/&/g, "and").replace(/[^a-z0-9$]+/g, " ").trim();

type Track = { name: string; url: string };

function matchSong(tracks: Track[], song: string) {
  if (!tracks.length) return "";
  const exact = tracks.find((t) => t.name === song);
  if (exact) return exact.url;
  const n = songNorm(song);
  return (n && tracks.find((t) => songNorm(t.name) === n)?.url) || "";
}

const appleSongUrl = (u: string) => {
  const m = String(u).match(/^([^?]+)\?(?:.*&)?i=(\d+)/);
  return m ? m[1] + "?i=" + m[2] : String(u).split("&")[0];
};

export async function albumTracksWithLinks(service: string, albumUrl: string): Promise<Track[]> {
  if (service === "apple") {
    const m = String(albumUrl || "").match(/music\.apple\.com\/.*\/album\/(?:[^\/?]+\/)?(\d+)/);
    if (!m) return [];
    return ((await itunes(`lookup?entity=song&limit=200&country=us&id=${m[1]}`)).results || [])
      .filter((r: Item) => r.wrapperType === "track" && r.trackViewUrl)
      .map((r: Item) => ({ name: String(r.trackName || "").trim(), url: appleSongUrl(r.trackViewUrl) }));
  }
  const m = String(albumUrl || "").match(/open\.spotify\.com\/album\/([A-Za-z0-9]+)/);
  if (!m || !spotifyReady()) return [];
  const out: Track[] = [];
  let next: string | null = `albums/${m[1]}/tracks?limit=50&market=US`;
  for (let page = 0; next && page < 4; page++) {
    const j: any = await spotify(next.replace("https://api.spotify.com/v1/", ""));
    for (const t of j.items || []) if (t.external_urls?.spotify) out.push({ name: String(t.name || "").trim(), url: t.external_urls.spotify });
    next = j.next;
  }
  return out;
}

const explicitFirst = <T>(items: T[], isExp: (x: T) => boolean) => [...items.filter(isExp), ...items.filter((x) => !isExp(x))];

export async function findSong(service: string, tracks: Track[], song: string, artist: string): Promise<string> {
  const hit = matchSong(tracks, song);
  if (hit) return hit;
  const ar = artistNorm(artist);
  if (service === "apple") {
    let items = ((await itunes(`search?entity=song&limit=25&country=us&term=${encodeURIComponent(song + " " + (artist || ""))}`)).results || [])
      .filter((r: Item) => r.trackViewUrl && (!ar || artistNorm(r.artistName).includes(ar)));
    items = explicitFirst(items, (r: Item) => r.trackExplicitness === "explicit");
    return matchSong(items.map((r: Item) => ({ name: String(r.trackName || "").trim(), url: appleSongUrl(r.trackViewUrl) })), song);
  }
  if (!spotifyReady()) return "";
  const clean = (s: string) => String(s || "").replace(/[‘’'"]/g, "");
  const qs = [`track:"${clean(song)}"` + (artist ? ` artist:"${clean(artist)}"` : ""), clean(song) + " " + clean(artist)];
  for (const q of qs) {
    let items: Item[] = [];
    try { items = ((await spotify(`search?type=track&limit=10&market=US&q=${encodeURIComponent(q)}`)).tracks || {}).items || []; } catch { continue; }
    items = items.filter((t) => t.external_urls?.spotify &&
      (!ar || (t.artists || []).some((x: Item) => artistNorm(x.name).includes(ar) || ar.includes(artistNorm(x.name)))));
    items = explicitFirst(items, (t) => !!t.explicit);
    const h = matchSong(items.map((t) => ({ name: String(t.name || "").trim(), url: t.external_urls.spotify })), song);
    if (h) return h;
  }
  return "";
}

/** Apple's 30 second preview clips for an album: from its Apple Music link, or a title search if it has none. */
export async function albumPreviews(albumUrl: string, album: string, artist: string): Promise<Track[]> {
  let id = (String(albumUrl || "").match(/music\.apple\.com\/.*\/album\/(?:[^\/?]+\/)?(\d+)/) || [])[1] || "";
  if (!id) {
    const results = (await itunes(`search?entity=album&limit=10&country=us&term=${encodeURIComponent(album + " " + (artist || ""))}`)).results || [];
    id = String(bestMatch(results, album, artist)?.collectionId || "");
  }
  if (!id) return [];
  return ((await itunes(`lookup?entity=song&limit=200&country=us&id=${id}`)).results || [])
    .filter((r: Item) => r.wrapperType === "track" && /^https:\/\/[a-z0-9.-]+\.apple\.com\//.test(String(r.previewUrl || "")))
    .map((r: Item) => ({ name: String(r.trackName || "").trim(), url: String(r.previewUrl) }));
}
