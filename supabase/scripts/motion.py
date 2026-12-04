"""Moving covers: Apple Music's own motion artwork for the club's albums.

Adapted from bunnykek's Fetcher (https://github.com/bunnykek/Fetcher, "Apple Music Animated Artwork
Fetcher"): the same web player token trick, the same catalog request with extend=editorialVideo and the
same pick of the square clip (and, for the album popup, the tall one). What's different: no questions asked (it picks the variant itself), it
re-encodes to a small H.264 MP4 that every phone can play, and it saves to Supabase instead of a folder.

Runs in GitHub Actions (.github/workflows/motion-covers.yml); Apple can't be reached from elsewhere.

  python motion.py                 albums not checked yet, plus "Apple has none" older than a week
  python motion.py --all           every album again
  python motion.py --test URL      one Apple Music album link: download and encode only, no database

Needs DB_URL, SUPABASE_URL and SUPABASE_KEY (service key) except with --test. Needs ffmpeg.
"""
import argparse
import base64
import json
import os
import re
import subprocess
import sys
import tempfile
import time

import m3u8
import requests

UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15"
BUCKET = "motion"
SIZE = 960            # pixels across; the popup cover is at most ~380 points wide, so this is sharp at 2.5x
RECHECK_DAYS = 7      # labels add motion art after release, so "none" is asked again weekly
MAX_PER_RUN = 40
MAX_TALL_ZOOM = 1.1   # Apple's tall cut is used only when it shows the art at the same size as the square one


class Apple:
    """Talks to Apple Music's web catalog the way music.apple.com does (as in Fetcher's check_token)."""

    def __init__(self):
        self.s = requests.Session()
        self.s.headers.update({"origin": "https://music.apple.com", "user-agent": UA})
        self.token()

    def token(self):
        page = self.s.get("https://music.apple.com/us/album/positions-deluxe-edition/1553944254", timeout=30)
        page.raise_for_status()
        m = re.search(r'crossorigin src="(/assets/index[^"]*?\.js)"', page.text) or re.search(r'src="(/assets/index[^"]*?\.js)"', page.text)
        if not m:
            raise RuntimeError("Couldn't find the web player script on music.apple.com")
        js = self.s.get("https://music.apple.com" + m.group(1), timeout=30).text
        for jwt in re.findall(r"e[yw][A-Za-z0-9-_]+\.(?:e[yw][A-Za-z0-9-_]+)?\.[A-Za-z0-9-_]{2,}(?:(?:\.[A-Za-z0-9-_]{2,}){2})?", js):
            try:
                head = jwt.split(".")[0]
                head = json.loads(base64.urlsafe_b64decode(head + "=" * (-len(head) % 4)))
            except (ValueError, json.JSONDecodeError):
                continue
            if head.get("kid") == "WebPlayKid":
                self.s.headers["authorization"] = "Bearer " + jwt
                return
        raise RuntimeError("No WebPlayKid token in the web player script")

    def album(self, country, album_id):
        """The album's catalog entry with editorialVideo, or None if Apple doesn't have it there."""
        url = f"https://amp-api.music.apple.com/v1/catalog/{country}/albums/{album_id}"
        for attempt in range(3):
            r = self.s.get(url, params={"extend": "editorialVideo"}, timeout=30)
            if r.status_code == 404:
                return None
            if r.status_code == 401 and attempt == 0:
                self.token()
                continue
            if r.status_code == 429:
                time.sleep(20)
                continue
            r.raise_for_status()
            return r.json()["data"][0]
        raise RuntimeError(f"Apple kept refusing {url} ({r.status_code})")


def clip_m3u8(entry, keys):
    ev = (entry.get("attributes") or {}).get("editorialVideo") or {}
    for k in keys:
        if (ev.get(k) or {}).get("video"):
            return ev[k]["video"]
    return None


def square_m3u8(entry):
    """Fetcher's get_m3u8(..., 'square'): the 1:1 clip, under either of Apple's two names."""
    return clip_m3u8(entry, ("motionDetailSquare", "motionSquareVideo1x1"))


def tall_m3u8(entry):
    """Fetcher's 'tall' choice: the taller cut Apple Music's album page plays at the top of the screen."""
    return clip_m3u8(entry, ("motionDetailTall", "motionTallVideo3x4"))


def best_variant(master_url):
    """Fetcher asks which variant you want; here: H.264 if Apple offers it (plays on every phone), else HEVC,
    the sharpest one no bigger than 2048 across (more is wasted at SIZE)."""
    pl = m3u8.load(master_url)
    opts = []
    for v in pl.playlists:
        si = v.stream_info
        w, h = si.resolution or (0, 0)
        codec = (si.codecs or "").split(",")[0][:4]
        opts.append((codec == "avc1", max(w, h) <= 2048, max(w, h), si.bandwidth or 0, v.absolute_uri, codec, w, h))
    if not opts:
        raise RuntimeError("Apple's playlist has no video variants")
    opts.sort(reverse=True)
    best = opts[0]
    print(f"   variant {best[5]} {best[6]}x{best[7]}")
    return best[4]


def encode(variant_url, out):
    """Download the clip and make a small, silent, web friendly loop (Fetcher copies the stream as is)."""
    cmd = ["ffmpeg", "-loglevel", "error", "-y", "-i", variant_url, "-an",
           "-vf", f"scale='min({SIZE},iw)':-2:flags=lanczos,format=yuv420p",
           "-c:v", "libx264", "-preset", "veryfast", "-crf", "25", "-maxrate", "1800k", "-bufsize", "3600k",
           "-profile:v", "high", "-movflags", "+faststart", out]
    subprocess.run(cmd, check=True, timeout=600)
    return os.path.getsize(out)


def first_frame(path, width=160):
    """The clip's first frame as a grayscale array (Apple's first frame matches the cover)."""
    import numpy as np
    out = subprocess.run(["ffmpeg", "-loglevel", "error", "-i", path, "-frames:v", "1", "-vf", f"scale={width}:-2",
                          "-f", "rawvideo", "-pix_fmt", "gray", "pipe:"], check=True, capture_output=True, timeout=120).stdout
    return np.frombuffer(out, dtype=np.uint8).reshape(-1, width).astype(np.float32)


def tall_zoom(square_mp4, tall_mp4):
    """How much bigger the art is in Apple's tall cut than in the square one: (zoom, match score 0..1).
    About 1.0 = the tall cut shows the square art at the same size with more above or below it (it looks like the
    cover, just taller). 1.33 or more = Apple cut the tall one out of the middle of the art, so the art looks zoomed in."""
    import numpy as np
    from PIL import Image
    sq, tl = first_frame(square_mp4), first_frame(tall_mp4)
    W, H = tl.shape[1], tl.shape[0]

    def ncc(a, b):
        a = a - a.mean(); b = b - b.mean()
        d = np.sqrt((a * a).sum() * (b * b).sum())
        return float((a * b).sum() / d) if d else 0.0

    best = (0.0, 1.0)
    for z in np.arange(1.0, 1.81, 0.05):
        n = int(round(W * z))
        big = np.asarray(Image.fromarray(sq).resize((n, n), Image.BILINEAR), dtype=np.float32)
        for x in range(0, n - W + 1, 2):
            col = big[:, x:x + W]
            if n <= H:      # the square art fits inside the tall frame: slide it up and down
                for y in range(0, H - n + 1, 2):
                    best = max(best, (ncc(col, tl[y:y + n]), float(z)))
            else:           # the tall frame is a window into the (zoomed) art
                for y in range(0, n - H + 1, 2):
                    best = max(best, (ncc(col[y:y + H], tl), float(z)))
    return round(best[1], 2), round(best[0], 2)


def tall_ok(square_mp4, tall_mp4):
    """(use it?, reason). Some tall cuts are just the middle of the art blown up (Spooky: 1.8x), which looks zoomed in;
    those albums keep the square clip so every album's art shows at the same size."""
    z, m = tall_zoom(square_mp4, tall_mp4)
    if m < 0.5:
        return False, f"doesn't match the square clip (match {m})"
    if z > MAX_TALL_ZOOM:
        return False, f"zooms in {z}x"
    return True, f"same size as the square clip (zoom {z}, match {m})"


def ids_for(row):
    """(country, album id) pairs to try: the exact edition tapped when adding, then the saved Apple link."""
    out, country = [], "us"
    m = re.search(r"music\.apple\.com/(\w\w)/album/(?:[^/?#]+/)?(\d+)", row.get("apple") or "")
    if m:
        country = m.group(1)
    if row.get("apple_id"):
        out.append((country, str(row["apple_id"])))
    if m and (country, m.group(2)) not in out:
        out.append((country, m.group(2)))
    return out


def find_clip(apple, row):
    """(square m3u8, tall m3u8 or None, album id), or (None, None, None) when Apple has no motion art for any edition we know."""
    for country, aid in ids_for(row):
        entry = apple.album(country, aid)
        time.sleep(3)   # Apple allows ~20 catalog requests a minute
        if entry:
            url = square_m3u8(entry)
            if url:
                return url, tall_m3u8(entry), aid
    return None, None, None


class Storage:
    def __init__(self, base, key):
        self.base = base.rstrip("/") + "/storage/v1"
        self.h = {"apikey": key}
        if key.startswith("ey"):            # the older JWT service key also goes in Authorization
            self.h["authorization"] = "Bearer " + key
        r = requests.post(self.base + "/bucket", headers=self.h, timeout=30, json={
            "id": BUCKET, "name": BUCKET, "public": True, "file_size_limit": 20 * 1024 * 1024, "allowed_mime_types": ["video/mp4"]})
        if r.status_code not in (200, 201) and "exist" not in r.text.lower():
            raise RuntimeError(f"Couldn't make the {BUCKET} bucket: {r.status_code} {r.text[:200]}")

    def put(self, name, path):
        with open(path, "rb") as f:
            r = requests.post(f"{self.base}/object/{BUCKET}/{name}", data=f, timeout=120, headers={
                **self.h, "content-type": "video/mp4", "x-upsert": "true", "cache-control": "max-age=31536000"})
        if r.status_code not in (200, 201):
            raise RuntimeError(f"Upload failed: {r.status_code} {r.text[:200]}")
        return f"{self.base}/object/public/{BUCKET}/{name}"


def test(url):
    m = re.search(r"music\.apple\.com/(\w\w)/album/(?:[^/?#]+/)?(\d+)", url)
    if not m:
        sys.exit("Not an Apple Music album link")
    apple = Apple()
    print("Token OK")
    entry = apple.album(m.group(1), m.group(2))
    clip = entry and square_m3u8(entry)
    if not clip:
        sys.exit(f"No square motion art found for {url}")
    print(entry["attributes"]["name"], "by", entry["attributes"]["artistName"])
    tall = tall_m3u8(entry)
    slug = re.sub(r"[^a-z0-9]+", "-", entry["attributes"]["name"].lower()).strip("-")[:30]
    paths = {}
    for name, m in ((f"motion-test-{slug}.mp4", clip), (f"motion-test-{slug}-tall.mp4", tall)):
        if not m:
            print(f"No tall motion art for {url}")
            continue
        out = os.path.join(tempfile.gettempdir(), name)
        paths[name] = out
        size = encode(best_variant(m), out)
        print(f"Saved {out}: {size / 1e6:.1f} MB")
        print(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "stream=codec_name,width,height,duration", "-of", "compact", out],
                             capture_output=True, text=True).stdout)
    if len(paths) == 2:
        ok, why = tall_ok(*paths.values())
        print("tall cut", "used:" if ok else "not used:", why)


def run(all_again):
    import psycopg
    from psycopg.rows import dict_row

    store = Storage(os.environ["SUPABASE_URL"], os.environ["SUPABASE_KEY"])
    apple = Apple()
    found = none = failed = 0
    with psycopg.connect(os.environ["DB_URL"], row_factory=dict_row, autocommit=True) as db:
        rows = db.execute(f"""
            select id, album, artist, apple, apple_id from club.albums
             where album is not null
               and (%s or motion is null or (motion = '' and motion_checked < now() - interval '{RECHECK_DAYS} days')
                    or (motion <> '' and motion_tall is null))
             order by motion_checked nulls first, id desc limit {MAX_PER_RUN}""", (all_again,)).fetchall()
        print(f"{len(rows)} album(s) to check")
        for row in rows:
            print(f"- {row['id']}: {row['album']} by {row['artist']}")
            if not ids_for(row):
                print("   no Apple Music link yet; next run")
                continue
            try:
                clip, tall, aid = find_clip(apple, row)
                motion = motion_tall = ""
                if clip:
                    with tempfile.TemporaryDirectory() as d:
                        out = os.path.join(d, "clip.mp4")
                        size = encode(best_variant(clip), out)
                        motion = store.put(f"{row['id']}-{aid}.mp4", out)
                        print(f"   saved {size / 1e6:.1f} MB")
                        if tall:
                            sq_out, out = os.path.join(d, "clip.mp4"), os.path.join(d, "tall.mp4")
                            size = encode(best_variant(tall), out)
                            ok, why = tall_ok(sq_out, out)
                            if ok:
                                motion_tall = store.put(f"{row['id']}-{aid}-tall.mp4", out)
                                print(f"   saved tall {size / 1e6:.1f} MB ({why})")
                            else:
                                print(f"   tall cut not used: {why}")
                        else:
                            print("   no tall cut")
                    found += 1
                else:
                    print("   Apple has no motion art for this one")
                    none += 1
                # Only if the album wasn't changed while we worked on it.
                db.execute("""update club.albums set motion = %s, motion_tall = %s, motion_checked = now()
                               where id = %s and album is not distinct from %s and artist is not distinct from %s""",
                           (motion, motion_tall, row["id"], row["album"], row["artist"]))
            except Exception as e:    # one bad album shouldn't stop the rest; it's tried again next run
                failed += 1
                print(f"   ::warning::{row['album']}: {e}")
    print(f"Done: {found} with motion, {none} without, {failed} failed")
    if failed and not (found or none):
        sys.exit(1)


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--all", action="store_true")
    ap.add_argument("--test", nargs="+")
    a = ap.parse_args()
    if a.test:
        for u in a.test:
            test(u)
    else:
        run(a.all)
