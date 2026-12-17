import os, sys, json, time
sys.path.insert(0, "supabase/scripts")
import motion, psycopg
from psycopg.rows import dict_row
db = psycopg.connect(os.environ["DB_URL"], row_factory=dict_row)
rows = db.execute("""select id, kind, week, album, artist, picked_by, apple, apple_id, motion, motion_tall, art_tall, motion_checked
  from club.albums where album is not null order by week desc, id desc limit 12""").fetchall()
for r in rows:
    print("ROW", json.dumps({k: str(v) for k, v in r.items()}))
apple = motion.Apple()
for r in rows:
    if r["motion"] or r["art_tall"]:
        continue
    print(f"\n=== {r['id']} {r['album']} by {r['artist']} ({r['picked_by']})")
    ids = motion.ids_for(r)
    country = ids[0][0] if ids else "us"
    others = motion.other_editions(apple, country, r["album"], r["artist"], {i for _, i in ids})
    for c, aid in ids + [(country, o) for o in others]:
        e = apple.album(c, aid); time.sleep(3)
        if not e:
            print(" ", aid, "not found"); continue
        at = e.get("attributes") or {}
        print(" ", aid, at.get("name"), "| video:", sorted((at.get("editorialVideo") or {}).keys()),
              "| artwork:", sorted((at.get("editorialArtwork") or {}).keys()))
        for k, v in (at.get("editorialArtwork") or {}).items():
            print("     art", k, v.get("width"), v.get("height"), (v.get("url") or "")[:90])
