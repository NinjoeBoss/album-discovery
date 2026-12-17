"""Moving covers: Apple Music's own motion artwork for the club's albums.

Adapted from bunnykek's Fetcher (https://github.com/bunnykek/Fetcher, "Apple Music Animated Artwork
Fetcher"): the same web player token trick, the same catalog request with extend=editorialVideo and the
same pick of the square clip (and, for the album popup, the tall one). What's different: no questions asked (it picks the variant itself), it
re-encodes to a small H.264 MP4 that every phone can play, and it saves to Supabase instead of a folder.

Runs in GitHub Actions (.github/workflows/motion-covers.yml); Apple can't be reached from elsewhere.

  python motion.py                 albums not checked yet, plus "Apple has none" older than a week

Every edition: when the edition saved in the app has no motion art, Apple's catalog is searched for the album's other
editions (deluxe, remaster, other releases) with the same name and artist, and the first one with motion art is used.
An edition with only a tall clip counts too (the square clip is cut out of it), and still tall art is taken from any
edition that has it, trying the next when one can't be used (Just Like You: only its Bonus Track Version has it).
  python motion.py --all           every album again
  python motion.py --test URL      one Apple Music album link: download and encode only, no database
  python motion.py --tall-test IMG  our own tall version of local or online cover images (tall-test-*.jpg), no database

Our own tall clip: albums with a square clip but no usable tall cut get a tall (3:4) version made from the square one
(tall_filter), so every live album fills the top of the popup the same way. Apple's usable tall cuts are lined up the
same way (fit_clip). The art sits on the bottom edge unless what catches the eye sits low in it (art_lift: saliency,
plus where Apple's own zoomed tall cut focuses): then it's lifted just enough to clear the popup's title (Folklore). Still covers aren't made tall: the app
shows them like Apple's still album page (centered, rounded).

Still tall art: albums with no motion art at all can still have Apple's still tall album page picture (staticDetailTall,
Continuum). It's saved as a lined up SIZE x TALL_H JPEG (still_art) in art_tall, and the popup shows it full width like
the live covers instead of the small centered cover.

Every clip also gets a poster: its first frame as a JPEG next to it (same name, .jpg). The app shows the poster the
moment the album opens and the clip starts on top of the same frame, so the art never jumps from still to moving.

Needs DB_URL, SUPABASE_URL and SUPABASE_KEY (service key) except with --test. Needs ffmpeg.
"""
import argparse
import base64
import hashlib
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
MAX_TALL_ZOOM = 1.03  # Apple's tall cut is used only when it shows the art at the same size as the square one
TALL_H = SIZE * 4 // 3  # every tall clip ends up SIZE x TALL_H (3:4) with the art on its bottom edge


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
            r = self.s.get(url, params={"extend": "editorialVideo,editorialArtwork"}, timeout=30)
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

    def search(self, country, term):
        """Albums from Apple's catalog search (the same one music.apple.com uses)."""
        url = f"https://amp-api.music.apple.com/v1/catalog/{country}/search"
        for attempt in range(3):
            r = self.s.get(url, params={"term": term, "types": "albums", "limit": 25}, timeout=30)
            if r.status_code == 401 and attempt == 0:
                self.token()
                continue
            if r.status_code == 429:
                time.sleep(20)
                continue
            r.raise_for_status()
            return ((r.json().get("results") or {}).get("albums") or {}).get("data") or []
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


def still_tall(entry):
    """Apple's still tall art (staticDetailTall, 3:4): what Apple Music's album page shows at the top for albums that
    have no motion art but got the full page treatment from the label (Continuum). None if Apple has none."""
    at = (entry or {}).get("attributes") or {}
    art = (at.get("editorialArtwork") or {}).get("staticDetailTall") or {}
    if not art.get("url"):
        return None
    return {"url": art["url"], "w": art.get("width") or 2048, "h": art.get("height") or 2732,
            "cover": (at.get("artwork") or {}).get("url"), "name": at.get("name")}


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
           "-vf", f"scale='min({SIZE},iw)':-2:flags=lanczos,format=yuv420p,setsar=1",
           "-c:v", "libx264", "-preset", "veryfast", "-crf", "25", "-maxrate", "1800k", "-bufsize", "3600k",
           "-profile:v", "high", "-movflags", "+faststart", out]
    subprocess.run(cmd, check=True, timeout=600)
    return os.path.getsize(out)


def poster(mp4, out):
    """The clip's first frame as a JPEG, shown until the clip is playing (same picture, so no jump)."""
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", mp4, "-frames:v", "1", "-q:v", "3", out], check=True, timeout=120)
    return out


def first_frame(path, width=160):
    """The clip's first frame as a grayscale array (Apple's first frame matches the cover)."""
    import numpy as np
    out = subprocess.run(["ffmpeg", "-loglevel", "error", "-i", path, "-frames:v", "1", "-vf", f"scale={width}:-2",
                          "-f", "rawvideo", "-pix_fmt", "gray", "pipe:"], check=True, capture_output=True, timeout=120).stdout
    return np.frombuffer(out, dtype=np.uint8).reshape(-1, width).astype(np.float32)


def tall_place(square_mp4, tall_mp4):
    """Where the square art sits in Apple's tall cut: (zoom, top, bottom, match 0..1). zoom: how much bigger the art is
    than in the square clip (about 1.0 = same size; 1.33 or more = Apple cut the tall one out of the middle of the art,
    so it looks zoomed in). top/bottom: the art's top and bottom edges as fractions of the tall frame's height (bottom
    1.0 = the art sits on the bottom edge, like our own tall clip). Coarse search, then a fine one around the best."""
    import numpy as np
    from PIL import Image
    sq, tl = first_frame(square_mp4), first_frame(tall_mp4)
    W, H = tl.shape[1], tl.shape[0]

    def ncc(a, b):
        a = a - a.mean(); b = b - b.mean()
        d = np.sqrt((a * a).sum() * (b * b).sum())
        return float((a * b).sum() / d) if d else 0.0

    def search(zooms, xs=None, ys=None, step=2):
        best = (0.0, 1.0, 0, 0)
        for z in zooms:
            n = int(round(W * z))
            big = np.asarray(Image.fromarray(sq).resize((n, n), Image.BILINEAR), dtype=np.float32)
            for x in (xs or range(0, n - W + 1, step)):
                if not 0 <= x <= n - W:
                    continue
                col = big[:, x:x + W]
                if n <= H:      # the square art fits inside the tall frame: slide it up and down
                    for y in (ys or range(0, H - n + 1, step)):
                        if 0 <= y <= H - n:
                            best = max(best, (ncc(col, tl[y:y + n]), float(z), x, y))
                else:           # the tall frame is a window into the (zoomed) art: its top is above the frame
                    for y in (ys or range(H - n, 1, step)):
                        if H - n <= y <= 0:
                            best = max(best, (ncc(col[-y:-y + H], tl), float(z), x, y))
        return best

    m, z, x, y = search(np.arange(1.0, 1.81, 0.05))
    m, z, x, y = search([round(z + d, 2) for d in np.arange(-0.04, 0.041, 0.01) if z + d >= 1.0],
                        list(range(x - 3, x + 4)), list(range(y - 3, y + 4)), 1)
    n = W * z
    return round(z, 2), round(y / H, 3), round((y + n) / H, 3), round(m, 2)


def tall_zoom(square_mp4, tall_mp4):
    """(zoom, match): see tall_place."""
    z, _, _, m = tall_place(square_mp4, tall_mp4)
    return z, m


def tall_ok(square_mp4, tall_mp4):
    """(use it?, reason, placement: {top, bottom} of the art when used, else {focus} for a zoomed cut, or None). Some tall cuts are just the middle of the art blown up (Spooky: 1.8x),
    which looks zoomed in; those albums get our own tall clip so every album's art shows at the same size."""
    z, top, bottom, m = tall_place(square_mp4, tall_mp4)
    if m < 0.5:
        return False, f"doesn't match the square clip (match {m})", None
    if z > MAX_TALL_ZOOM:
        return False, f"zooms in {z}x", {"focus": max(0.0, min(1.0, (0.5 - top) / (bottom - top)))}
    return True, f"same size as the square clip (zoom {z}, art {top:.0%} to {bottom:.0%} of the height, match {m})", {"top": top, "bottom": bottom}


def frame_filter(pic_h, under=0, w=SIZE):
    """ffmpeg filter for a w wide picture pic_h tall (the art, plus any of Apple's own picture under it): place it in a
    w x TALL_H frame with its bottom `under` pixels above the frame's bottom, and fill the rest with solid bands: above
    in the color of the picture's top edge, below in the color of its bottom edge (their averages). No blur: the
    picture's edge (6%) fades into each band, the way the bottom of the popup art fades into the page. Plain edges carry
    on with no line at all; busy ones sit next to a clean band of their own color. (Dec 4: a blurred continuation of
    the top edge was tried first and looked smeared.) A picture taller than the room keeps its bottom."""
    h, f, e = TALL_H, int(w * 0.06), max(2, w // 30)
    room = h - under
    if pic_h > room:
        out = f"crop={w}:{room}:0:{pic_h - room},"
        pic_h = room
    else:
        out = ""
    top = room - pic_h
    if top <= 0 and under <= 0:
        return out + "format=yuv420p,setsar=1"
    n = 1 + (top > 0) + (under > 0)
    g = out + f"format=gbrp,split={n}[pic]" + ("[st]" if top > 0 else "") + ("[sb]" if under > 0 else "") + ";"
    parts = []
    if top > 0:
        g += f"[st]crop={w}:{e}:0:0,scale=1:1:flags=area,scale={w}:{h},format=gbrp,split=3[t1][t2][tk];[t1]crop={w}:{top}:0:0[tb];"
        parts.append("[tb]")
    parts.append("[pic]")
    if under > 0:
        g += f"[sb]crop={w}:{e}:0:ih-{e},scale=1:1:flags=area,scale={w}:{h},format=gbrp,split=3[b1][b2][bk];[b1]crop={w}:{under}:0:0[bb];"
        parts.append("[bb]")
    g += "".join(parts) + f"vstack=inputs={len(parts)}[base]"
    last = "[base]"
    if top > 0:
        k = f"255*clip(({top + f}-Y)/{f}\\,0\\,1)"
        g += f";[tk]geq=r='{k}':g='{k}':b='{k}'[tm];{last}[t2][tm]maskedmerge[mt]"
        last = "[mt]"
    if under > 0:
        k = f"255*clip((Y-{h - under - f})/{f}\\,0\\,1)"
        g += f";[bk]geq=r='{k}':g='{k}':b='{k}'[bm];{last}[b2][bm]maskedmerge[mb]"
        last = "[mb]"
    return g + f";{last}format=yuv420p,setsar=1"


def tall_filter(w=SIZE, lift=0):
    """ffmpeg filter that turns square art (a cover, or every frame of a clip) into w x TALL_H: the art at its usual
    size, `lift` pixels up from the bottom edge (art_lift), bands of its edge colors around it (frame_filter)."""
    return f"scale={w}:{w}:flags=lanczos,setsar=1," + frame_filter(w, lift, w)


def fit_filter(top, bottom, src_h, lift=0, w=SIZE):
    """ffmpeg filter that lines Apple's tall cut up with our own tall clips: the art ends `lift` pixels above the frame's
    bottom, the same as ours (Apple's cuts put it wherever: Mollusk, Moon Safari, Midnight Marauders had 10-15% of
    picture under it), Apple's own picture kept around it, and bands where Apple's runs out; exactly w x TALL_H.
    top/bottom: where the art starts and ends, as fractions of the cut's height (tall_place); src_h: the cut's height."""
    art_end = int(round(bottom * src_h))
    pic_end = min(src_h, art_end + lift) // 2 * 2
    under = max(0, lift - (pic_end - art_end))
    return f"scale={w}:{src_h}:flags=lanczos,setsar=1,crop={w}:{pic_end}:0:0," + frame_filter(pic_end, under, w)


def saliency_rows(mp4, n=64):
    """How eye-catching each row of the clip's art is (0..1, top to bottom): spectral residual saliency (Hou & Zhang
    2007) over a few frames. Repeating texture (trees, rain, patterns) scores low; a figure, a face or a word scores high."""
    import numpy as np
    from scipy.ndimage import gaussian_filter, uniform_filter
    fps = "" if mp4.endswith(".jpg") else "fps=1,"   # a still image: its one frame
    out = subprocess.run(["ffmpeg", "-loglevel", "error", "-i", mp4, "-vf", f"{fps}scale={n}:{n}", "-frames:v", "6",
                          "-f", "rawvideo", "-pix_fmt", "gray", "pipe:"], check=True, capture_output=True, timeout=120).stdout
    frames = np.frombuffer(out, dtype=np.uint8).reshape(-1, n, n).astype(np.float32) / 255
    total = np.zeros((n, n))
    for img in frames:
        F = np.fft.fft2(img)
        logamp = np.log(np.abs(F) + 1e-8)
        resid = logamp - uniform_filter(logamp, 3, mode="wrap")
        sal = np.abs(np.fft.ifft2(np.exp(resid + 1j * np.angle(F)))) ** 2
        total += gaussian_filter(sal, 2.5)
    rows = total.sum(axis=1)
    rows -= rows.min()
    return rows / (rows.max() or 1)


LIFT_MAX = 0.15       # at most this much of the frame's height under the art (Apple's own cuts leave 10-15%)
TITLE_LINE = 0.80     # the title and the fade cover the popup art below about here (fraction of the frame's height)


def art_lift(square_mp4, focus=None):
    """How far up (pixels) to lift the art from the bottom edge of the tall frame, album by album. Most covers stay on
    the bottom edge (they line up with each other); covers whose eye-catching part sits low (Folklore: the figure at
    the bottom of the woods) go up just enough that it clears the title, at most LIFT_MAX. focus: where Apple's own
    zoomed tall cut centers on the art (0..1 down the art), when it has one: Apple's pick of what matters."""
    import numpy as np
    rows = saliency_rows(square_mp4)
    w = rows ** 2
    c = np.cumsum(w) / w.sum()
    centre = float((w * np.linspace(0, 1, len(rows))).sum() / w.sum())
    low = float(np.searchsorted(c, 0.85) / (len(rows) - 1))   # where the eye-catching part ends (85% of it is above)
    a = SIZE / TALL_H                                           # the art's share of the frame's height
    pos = (1 - a) + a * low                                     # where that sits with the art on the bottom edge
    need = pos - TITLE_LINE
    if focus is not None:                                       # Apple's focus should sit above the title too
        need = max(need, (1 - a) + a * focus - (TITLE_LINE - 0.15))
    lift = min(LIFT_MAX, max(0.0, need))
    lift = 0.0 if lift < 0.03 else lift                         # small nudges: leave it lined up with the others
    print(f"   art: eye-catching centre {centre:.0%}, ends {low:.0%} down" + (f", Apple's focus {focus:.0%}" if focus is not None else "") +
          f"; lift {lift:.0%}")
    return int(round(lift * TALL_H / 2)) * 2


def height(mp4):
    return int(subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=height",
                               "-of", "csv=p=0", mp4], check=True, capture_output=True, text=True).stdout.strip())


def fit_clip(tall_mp4, place, out, lift=0):
    """Apple's tall cut, lined up like our own tall clips (fit_filter), encoded like the others."""
    cmd = ["ffmpeg", "-loglevel", "error", "-y", "-i", tall_mp4, "-an", "-filter_complex",
           "[0:v]" + fit_filter(place["top"], place["bottom"], height(tall_mp4), lift),
           "-c:v", "libx264", "-preset", "veryfast", "-crf", "25", "-maxrate", "1800k", "-bufsize", "3600k",
           "-profile:v", "high", "-movflags", "+faststart", out]
    subprocess.run(cmd, check=True, timeout=900)
    return os.path.getsize(out)


def big_cover(url):
    """Apple covers come at 600px; ask for 1200 so the 960px tall version is sharp."""
    if re.search(r"mzstatic\.com/", url or ""):
        return re.sub(r"/\d+x\d+([a-z-]*)\.(jpg|jpeg|png|webp)$", r"/1200x1200\1.\2", url, flags=re.I)
    return url


def tall_still(src, out):
    """Our tall version of a cover (a local file or an address) as a JPEG."""
    if re.match(r"https?://", src):
        r = requests.get(big_cover(src), timeout=30, headers={"user-agent": UA})
        if r.status_code != 200 and big_cover(src) != src:
            r = requests.get(src, timeout=30, headers={"user-agent": UA})
        r.raise_for_status()
        src = out + ".src"
        with open(src, "wb") as f:
            f.write(r.content)
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", src, "-filter_complex", "[0:v]" + tall_filter(),
                    "-frames:v", "1", "-q:v", "3", out], check=True, timeout=120)
    return os.path.getsize(out)


def fetch(url, out):
    r = requests.get(url, timeout=60, headers={"user-agent": UA})
    r.raise_for_status()
    with open(out, "wb") as f:
        f.write(r.content)
    return out


def still_art(still, out, d):
    """Apple's still tall art (still_tall) as a SIZE x TALL_H JPEG, lined up like the live covers: the art on the bottom
    edge (lifted like art_lift says), Apple's own picture kept above it. Apple's art that is a new picture (doesn't
    match the cover) is used as it comes; art that is just the cover blown up (zoomed past MAX_TALL_ZOOM) isn't used,
    so the album keeps the still album page look. Returns (size in bytes, reason), size 0 when not used."""
    w, h = 1536, int(round(1536 * still["h"] / still["w"]))
    tall = fetch(still["url"].replace("{w}", str(w)).replace("{h}", str(h)).replace("{f}", "jpg"), os.path.join(d, "still-tall.jpg"))
    src_h = int(round(SIZE * h / w / 2)) * 2
    place = None
    if still.get("cover"):
        cover = fetch(still["cover"].replace("{w}", "1200").replace("{h}", "1200").replace("{f}", "jpg"), os.path.join(d, "still-cover.jpg"))
        z, top, bottom, m = tall_place(cover, tall)
        if m >= 0.5 and z > MAX_TALL_ZOOM:
            return 0, f"just the cover zoomed in {z}x"
        if m >= 0.5:
            place = {"top": top, "bottom": bottom}
            why = f"lined up (zoom {z}, art {top:.0%} to {bottom:.0%} of the height, match {m})"
    if place:
        lift = art_lift(cover)
        vf = fit_filter(place["top"], place["bottom"], src_h, lift)
    else:
        why = "a picture of its own, used as it comes"
        vf = f"scale={SIZE}:{src_h}:flags=lanczos,setsar=1,crop={SIZE}:{min(src_h, TALL_H)}:0:0,pad={SIZE}:{TALL_H}:0:0,format=yuv420p"
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", tall, "-filter_complex", "[0:v]" + vf,
                    "-frames:v", "1", "-q:v", "3", out], check=True, timeout=120)
    return os.path.getsize(out), why


def tall_clip(square_mp4, out, lift=0):
    """Our tall version of a square clip: tall_filter on every frame, encoded like the others."""
    cmd = ["ffmpeg", "-loglevel", "error", "-y", "-i", square_mp4, "-an", "-filter_complex", "[0:v]" + tall_filter(lift=lift),
           "-c:v", "libx264", "-preset", "veryfast", "-crf", "25", "-maxrate", "1800k", "-bufsize", "3600k",
           "-profile:v", "high", "-movflags", "+faststart", out]
    subprocess.run(cmd, check=True, timeout=900)
    return os.path.getsize(out)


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


EDITION_WORDS = re.compile(r"\b(deluxe|expanded|anniversary|remaster(ed)?|edition|version|bonus|tracks?|special|"
                           r"collector'?s|legacy|super|explicit|clean|edited|\d+(th|st|nd|rd)?|year|reissue|live)\b")


def base_title(t):
    """"Continuum (Deluxe Edition) [Remastered]" -> "continuum": the album's name without the edition notes."""
    t = (t or "").lower().replace("&", "and")
    t = re.sub(r"[\(\[][^\)\]]*[\)\]]", " ", t)          # (Deluxe Edition), [Remastered]
    t = re.sub(r"\s[-:]\s.*(" + EDITION_WORDS.pattern + ").*$", " ", t)   # " - 10th Anniversary Edition"
    return re.sub(r"[^a-z0-9]+", "", t)


def same_artist(a, b):
    """Same artist, allowing extra names ("Kanye West" vs "Kanye West & Jay-Z"), not part of a word ("Air" vs "Airbourne")."""
    a, b = (" ".join(re.findall(r"[a-z0-9]+", (x or "").lower().replace("&", "and"))) for x in (a, b))
    if not (a and b):
        return False
    short, long_ = sorted((a, b), key=len)
    return f" {short} " in f" {long_} "


def other_editions(apple, country, album, artist, skip):
    """Ids of Apple's other editions of the same album (deluxe, remaster, other regions' releases...).
    Labels often deliver motion art for one edition only, so the one saved in the app can lack it (Continuum)."""
    want = base_title(album)
    if not want:
        return []
    out = []
    for term in (f"{album} {artist}", album):
        try:
            res = apple.search(country, term)
        except Exception as e:
            print(f"   edition search failed: {e}")
            continue
        for a in res:
            at = a.get("attributes") or {}
            if a["id"] in skip or a["id"] in out:
                continue
            if base_title(at.get("name")) == want and same_artist(at.get("artistName"), artist):
                out.append(a["id"])
        if out:
            break
    return out[:8]


def cover_of(entry):
    return ((entry or {}).get("attributes") or {}).get("artwork", {}).get("url")


def find_clip(apple, row):
    """(square m3u8 or None, tall m3u8 or None, album id, still tall arts, cover). Looks at the edition tapped and the
    saved link first, then every other edition Apple lists, and takes the first edition with a square clip. Failing
    that, an edition with only a tall clip (some labels deliver just the 3:4 album page cut): (None, tall, ...), and
    run() cuts the square one out of it. No motion art at all: (None, None, None, stills) with the still tall art
    (still_tall) of every edition that has it, in order, so the next one is tried when one can't be used
    (Just Like You: the saved edition has none, its Bonus Track Version has it)."""
    tried, country, stills, tall_only = set(), "us", [], None

    def look(entry, aid):
        nonlocal tall_only
        if not entry:
            return None
        url = square_m3u8(entry)
        if url:
            return url, tall_m3u8(entry), aid, [], cover_of(entry)
        if not tall_only and tall_m3u8(entry):
            tall_only = (None, tall_m3u8(entry), aid, [], cover_of(entry))
        s = still_tall(entry)
        if s and all(s["url"] != x["url"] for x in stills):
            stills.append(dict(s, aid=aid))
        return None

    for country, aid in ids_for(row):
        tried.add(aid)
        entry = apple.album(country, aid)
        time.sleep(3)   # Apple allows ~20 catalog requests a minute
        found = look(entry, aid)
        if found:
            return found
    others = other_editions(apple, country, row.get("album"), row.get("artist"), tried)
    time.sleep(3)
    if others:
        print(f"   saved edition has no square clip; trying {len(others)} other edition(s): {', '.join(others)}")
    for aid in others:
        entry = apple.album(country, aid)
        time.sleep(3)
        found = look(entry, aid)
        if found:
            print(f"   found on {entry['attributes'].get('name')} ({aid})")
            return found
    if tall_only:
        print(f"   only a tall clip ({tall_only[2]}); the square one is cut from it")
        return tall_only
    if stills:
        print(f"   still tall art on {len(stills)} edition(s): {', '.join(s['aid'] for s in stills)}")
    return None, None, None, stills, None


def square_from_tall(tall_mp4, cover_url, out, d):
    """A square clip cut from a tall only clip, where the cover sits in it (tall_place against the still cover);
    if the cover can't be found in it, the bottom square (where Apple's tall cuts usually keep the art)."""
    c = None
    if cover_url:
        try:
            cover = fetch(cover_url.replace("{w}", "1200").replace("{h}", "1200").replace("{f}", "jpg"), os.path.join(d, "tall-cover.jpg"))
            z, top, bottom, m = tall_place(cover, tall_mp4)
            print(f"   cover in the tall clip: zoom {z}, {top:.0%} to {bottom:.0%}, match {m}")
            if m >= 0.5:
                c = (top + bottom) / 2
        except Exception as e:
            print(f"   couldn't line the cover up: {e}")
    y = f"ih-iw" if c is None else f"max(0\\,min(ih-iw\\,{c:.4f}*ih-iw/2))"
    cmd = ["ffmpeg", "-loglevel", "error", "-y", "-i", tall_mp4, "-an", "-vf", f"crop=iw:iw:0:{y},setsar=1,format=yuv420p",
           "-c:v", "libx264", "-preset", "veryfast", "-crf", "25", "-maxrate", "1800k", "-bufsize", "3600k",
           "-profile:v", "high", "-movflags", "+faststart", out]
    subprocess.run(cmd, check=True, timeout=900)
    return os.path.getsize(out)


def best_still(stills, out, d):
    """The first usable still tall art (still_art) of the editions that have one: (art, size, reason), size 0 if none."""
    why = "none"
    for s in stills:
        size, why = still_art(s, out, d)
        print(f"   still tall art ({s['aid']}): {why}")
        if size:
            return s, size, why
    return None, 0, why


class Storage:
    MIMES = ["video/mp4", "image/jpeg"]

    def __init__(self, base, key, bucket=BUCKET):
        self.base = base.rstrip("/") + "/storage/v1"
        self.bucket = bucket
        self.h = {"apikey": key}
        if key.startswith("ey"):            # the older JWT service key also goes in Authorization
            self.h["authorization"] = "Bearer " + key
        spec = {"id": bucket, "name": bucket, "public": True, "file_size_limit": 20 * 1024 * 1024, "allowed_mime_types": self.MIMES}
        r = requests.post(self.base + "/bucket", headers=self.h, timeout=30, json=spec)
        if r.status_code not in (200, 201) and "exist" in r.text.lower():   # made before posters: allow JPEGs too
            r = requests.put(f"{self.base}/bucket/{bucket}", headers=self.h, timeout=30, json=spec)
        if r.status_code not in (200, 201):
            raise RuntimeError(f"Couldn't make the {bucket} bucket: {r.status_code} {r.text[:200]}")

    def put_clip(self, name, path):
        """The clip and its poster (same name, .jpg). Returns the clip's address."""
        self.put(name[:-4] + ".jpg", poster(path, path[:-4] + "-poster.jpg"))
        return self.put(name, path)

    def put(self, name, path):
        with open(path, "rb") as f:
            r = requests.post(f"{self.base}/object/{self.bucket}/{name}", data=f, timeout=120, headers={
                **self.h, "content-type": "image/jpeg" if name.endswith(".jpg") else "video/mp4", "x-upsert": "true", "cache-control": "max-age=31536000"})
        if r.status_code not in (200, 201):
            raise RuntimeError(f"Upload failed: {r.status_code} {r.text[:200]}")
        return f"{self.base}/object/public/{self.bucket}/{name}"


def test(url):
    if url.startswith("search:"):   # "search:Album Artist": the album Apple's search finds first
        r = requests.get("https://itunes.apple.com/search", timeout=30,
                         params={"term": url[7:], "entity": "album", "limit": 1}).json()["results"]
        if not r:
            print(f"{url}: not found")
            return
        url = r[0]["collectionViewUrl"]
        print(f"{r[0]['collectionName']} by {r[0]['artistName']}: {url}")
    m = re.search(r"music\.apple\.com/(\w\w)/album/(?:[^/?#]+/)?(\d+)", url)
    if not m:
        sys.exit("Not an Apple Music album link")
    apple = Apple()
    print("Token OK")
    entry = apple.album(m.group(1), m.group(2))
    if not entry:
        print(f"{url}: not in Apple's catalog")
        return
    at = entry["attributes"]
    print(at["name"], "by", at["artistName"])
    clip, tall, aid, stills, cover = find_clip(apple, {"apple": url, "album": at["name"], "artist": at["artistName"]})
    if not (clip or tall):
        print(f"No motion art found for any edition of {at['name']}")
        if stills:
            slug = re.sub(r"[^a-z0-9]+", "-", at["name"].lower()).strip("-")[:30]
            d = tempfile.gettempdir()
            out = os.path.join(d, f"motion-test-{slug}-still.jpg")
            still, size, why = best_still(stills, out, d)
            os.replace(os.path.join(d, "still-tall.jpg"), os.path.join(d, f"motion-test-{slug}-stillraw.jpg"))
            print(f"Still tall art: {why}" + (f"; saved {out}: {size / 1e3:.0f} KB" if size else "; not used"))
        else:
            print("No still tall art either")
        return
    entry = apple.album(m.group(1), aid)
    slug = re.sub(r"[^a-z0-9]+", "-", entry["attributes"]["name"].lower()).strip("-")[:30]
    paths = {}
    for name, m in ((f"motion-test-{slug}.mp4", clip), (f"motion-test-{slug}-tall.mp4", tall)):
        if not m:
            print(f"No {'square' if name.endswith(slug + '.mp4') else 'tall'} motion art for {url}")
            continue
        out = os.path.join(tempfile.gettempdir(), name)
        paths[name] = out
        size = encode(best_variant(m), out)
        print(f"Saved {out}: {size / 1e6:.1f} MB")
        print(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "stream=codec_name,width,height,duration", "-of", "compact", out],
                             capture_output=True, text=True).stdout)
    if not clip:   # only a tall clip: cut the square one out of it, like run() does
        sq = os.path.join(tempfile.gettempdir(), f"motion-test-{slug}.mp4")
        print(f"Cut the square clip {sq}: {square_from_tall(paths[f'motion-test-{slug}-tall.mp4'], cover, sq, tempfile.gettempdir()) / 1e6:.1f} MB")
        paths = {f"motion-test-{slug}.mp4": sq, **paths}
    ok, place = False, None
    sq = list(paths.values())[0]
    if len(paths) == 2:
        ok, why, place = tall_ok(*paths.values())
        print("tall cut", "used:" if ok else "not used:", why)
    lift = art_lift(sq, (place or {}).get("focus"))
    if ok:
        out = os.path.join(tempfile.gettempdir(), f"motion-test-{slug}-fit.mp4")
        print(f"Saved the lined up tall clip {out}: {fit_clip(list(paths.values())[1], place, out, lift) / 1e6:.1f} MB")
    else:
        out = os.path.join(tempfile.gettempdir(), f"motion-test-{slug}-ours.mp4")
        print(f"Saved our tall clip {out}: {tall_clip(sq, out, lift) / 1e6:.1f} MB")


def tall_test(srcs):
    """Each source: an image file or address, or "search:Album Artist" (the cover from Apple's search)."""
    for src in srcs:
        if src.startswith("search:"):
            r = requests.get("https://itunes.apple.com/search", timeout=30,
                             params={"term": src[7:], "entity": "album", "limit": 1}).json()["results"]
            if not r:
                print(f"{src}: not found")
                continue
            print(f"{src}: {r[0]['collectionName']} by {r[0]['artistName']}")
            src, slug = r[0]["artworkUrl100"].replace("100x100", "600x600"), src[7:]
        else:
            slug = src.rsplit("/", 1)[-1].rsplit(".", 1)[0]
        slug = re.sub(r"[^a-z0-9]+", "-", slug.lower()).strip("-")[:40]
        out = os.path.join(tempfile.gettempdir(), f"tall-test-{slug}.jpg")
        print(f"{src}: {tall_still(src, out) / 1e3:.0f} KB -> {out}")


def run(all_again):
    import psycopg
    from psycopg.rows import dict_row

    store = Storage(os.environ["SUPABASE_URL"], os.environ["SUPABASE_KEY"])
    apple = Apple()
    found = none = failed = stills_saved = 0
    with psycopg.connect(os.environ["DB_URL"], row_factory=dict_row, autocommit=True) as db:
        rows = db.execute(f"""
            select id, album, artist, apple, apple_id from club.albums
             where album is not null
               and (%s or motion is null or (motion = '' and motion_checked < now() - interval '{RECHECK_DAYS} days')
                    or (motion <> '' and motion_tall is null) or (motion = '' and art_tall is null))
             order by motion_checked nulls first, id desc limit {MAX_PER_RUN}""", (all_again,)).fetchall()
        print(f"{len(rows)} album(s) to check")
        for row in rows:
            print(f"- {row['id']}: {row['album']} by {row['artist']}")
            if not ids_for(row):
                print("   no Apple Music link yet; next run")
                continue
            try:
                clip, tall, aid, stills, cover = find_clip(apple, row)
                motion = motion_tall = art_tall = ""
                if clip or tall:
                    with tempfile.TemporaryDirectory() as d:
                        sq_out, tall_out, place = os.path.join(d, "clip.mp4"), os.path.join(d, "tall.mp4"), None
                        if tall:
                            encode(best_variant(tall), tall_out)
                        if clip:
                            size = encode(best_variant(clip), sq_out)
                        else:    # only a tall clip: the square one (Home cover, motion) is cut out of it
                            size = square_from_tall(tall_out, cover, sq_out, d)
                        motion = store.put_clip(f"{row['id']}-{aid}.mp4", sq_out)
                        print(f"   saved {size / 1e6:.1f} MB")
                        if tall:
                            ok, why, place = tall_ok(sq_out, tall_out)
                            print(f"   tall cut {'used' if ok else 'not used'}: {why}")
                        else:
                            ok = False
                            print("   no tall cut")
                        lift = art_lift(sq_out, (place or {}).get("focus"))
                        # A new name for each layout, so phones don't keep an old one cached.
                        tag = f"-l{lift}" if lift else ""
                        if ok:   # Apple's tall cut, lined up like our own
                            fit = os.path.join(d, "fit.mp4")
                            size = fit_clip(tall_out, place, fit, lift)
                            motion_tall = store.put_clip(f"{row['id']}-{aid}-fit{tag}.mp4", fit)
                            print(f"   saved tall {size / 1e6:.1f} MB")
                        else:    # our own tall version of the square clip
                            out = os.path.join(d, "ours.mp4")
                            size = tall_clip(sq_out, out, lift)
                            motion_tall = store.put_clip(f"{row['id']}-{aid}-ours{tag}.mp4", out)
                            print(f"   saved our tall clip {size / 1e6:.1f} MB")
                    found += 1
                else:
                    print("   Apple has no motion art for this one")
                    none += 1
                    if stills:   # but a still tall album page picture (Continuum, Just Like You)
                        with tempfile.TemporaryDirectory() as d:
                            out = os.path.join(d, "still.jpg")
                            still, size, why = best_still(stills, out, d)
                            if size:
                                tag = hashlib.sha1(still["url"].encode()).hexdigest()[:8]   # new art, new name (phones cache)
                                art_tall = store.put(f"{row['id']}-{still['aid']}-still-{tag}.jpg", out)
                                stills_saved += 1
                                print(f"   saved still tall art {size / 1e3:.0f} KB")
                # Only if the album wasn't changed while we worked on it.
                db.execute("""update club.albums set motion = %s, motion_tall = %s, art_tall = %s, motion_checked = now()
                               where id = %s and album is not distinct from %s and artist is not distinct from %s""",
                           (motion, motion_tall, art_tall, row["id"], row["album"], row["artist"]))
            except Exception as e:    # one bad album shouldn't stop the rest; it's tried again next run
                failed += 1
                print(f"   ::warning::{row['album']}: {e}")
    print(f"Done: {found} with motion, {none} without ({stills_saved} of those with still tall art), {failed} failed")
    return not (failed and not (found or none))


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--all", action="store_true")
    ap.add_argument("--test", nargs="+")
    ap.add_argument("--tall-test", nargs="+")
    a = ap.parse_args()
    if a.tall_test:
        tall_test(a.tall_test)
    elif a.test:
        for u in a.test:
            test(u)
    else:
        if not run(a.all):
            sys.exit(1)
