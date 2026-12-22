// Tries the album search against the real Apple and Spotify (Claude's workspace can't reach them).
// Run by .github/workflows/search-check.yml. Prints album names only; logs are public.
import { searchAlbums, spotifyReady } from "../functions/api/lookups.ts";

const cases: [string, RegExp, RegExp][] = [
  ["midnight marauders", /^midnight marauders/i, /tribe called quest/i],
  ["bangarang skrillex", /^bangarang/i, /skrillex/i],
  ["the crux deluxe", /crux.*deluxe/i, /djo/i],
  ["in rainbows", /^in rainbows/i, /radiohead/i],
  ["homogenic", /^homogenic/i, /bj.rk/i],
  ["radiohead", /./, /radiohead/i],
];
const warn: string[] = [];
const oldWarn = console.warn;
console.warn = (...a) => { warn.push(a.join(" ")); oldWarn(...a); };
console.log("Spotify keys:", spotifyReady() ? "set" : "missing");
let bad = 0;
for (const [q, title, artist] of cases) {
  const t = Date.now();
  let line = "";
  try {
    const { list, complete } = await searchAlbums(q);
    // An edition is listed right after its original, so the first two count when one was asked for.
    const ok = list.slice(0, /deluxe/.test(q) ? 2 : 1).some((x) => title.test(x.album) && artist.test(x.artist) && x.id);
    if (!ok) bad++;
    line = `${ok ? "ok" : "WRONG"} ${complete ? "both answered" : "PARTIAL"} ${Date.now() - t}ms, ${list.length} shown, ${list.filter((x) => !x.id).length} Spotify only | ` +
      list.slice(0, 6).map((x) => `${x.album} by ${x.artist} [${x.id || "sp"}]`).join("; ");
  } catch (e) { bad++; line = "ERROR " + (e as Error).message; }
  console.log(`::notice title=Search ${q}::${line}`);
  await new Promise((r) => setTimeout(r, 13000)); // stay under Apple's limit
}
if (warn.length) console.log(`::warning title=Search::${warn.join(" / ")}`);
if (bad) { console.log(`::error title=Search::${bad} of ${cases.length} searches went wrong`); Deno.exit(1); }
