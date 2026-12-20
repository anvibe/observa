"""Bakes the Moon places in src/places.json from NASA's public archive (PDS): LROC WAC mosaic, 100 m, and LOLA heights, 118 m.
Usage: python moon.py PROJECT_DIR CACHE_DIR [id ...]   (needs numpy pillow opencv-python requests)
Writes public/terrain/ID.webp and ID.png and updates src/terrain.json.
The archive pauses visitors who send many small requests, so the photos are read as whole rows in large pieces, one at a time:
about 4 GB for all places. The heights come from another server that allows small pieces."""
import sys, os, json, math, time
import numpy as np, requests, cv2
from PIL import Image
root, cache, only = sys.argv[1], sys.argv[2], sys.argv[3:]
os.makedirs(cache, exist_ok=True)
R, N, IMG, BLOCK = 1737.4, 768, 4096, 150
WAC = "https://pds.mcp.nasa.gov/data/store/img/lunar_reconnaissance_orbiter/pds4/lroc/lro-l-lroc-5-rdr/LROLRC_2001/DATA/BDR/WAC_GLOBAL/WAC_GLOBAL_E300%s%04d_100M.IMG"
LOLA = "https://pds-geosciences.wustl.edu/lro/lro-l-lola-3-rdr-v1/lrolol_1xxx/data/lola_gdr/cylindrical/img/ldem_256_%s_%s.img"
# pixels per degree, tile width and height, tile width in degrees, header bytes, number type, address of a tile
SRC = dict(
    wac=(303.23350424149, 27291, 18194, 90, 109164, "<f4", lambda i, south: WAC % ("S" if south else "N", 450 + 900 * i)),
    lola=(256, 46080, 23040, 180, 0, "<i2", lambda i, south: LOLA % ("90s_00s" if south else "00n_90n", ["000_180", "180_360"][i])))
http = requests.Session()

def read(url, at, size, pause=1.5):
    for k in range(6):
        try:
            r = http.get(url, headers={"Range": f"bytes={at}-{at + size - 1}"}, timeout=180)
            if r.status_code == 206 and len(r.content) == size: time.sleep(pause); return r.content
            if r.status_code == 429: # asked to wait, so wait
                time.sleep(int(r.headers.get("retry-after", 3600)) + 60); continue
        except requests.RequestException: pass
        time.sleep(10 * (k + 1))
    raise RuntimeError(url)

def window(p, src, size):
    """The place, size x size pixels. Rows are counted from the equator, south is positive."""
    ppd, W, H, deg, head, kind, name = SRC[src]; b = np.dtype(kind).itemsize
    dy = math.degrees(p["km"] / 2 / R); dx = dy / math.cos(math.radians(p["lat"]))
    w, e = p["lon"] - dx + 360, p["lon"] + dx + 360; t0, t1 = -(p["lat"] + dy) * ppd, -(p["lat"] - dy) * ppd
    r0, r1 = math.floor(t0) - 12, math.ceil(t1) + 13
    tiles, xs = [], []
    for i in range(int(w // deg), int(e // deg) + 1): # side by side, across 0, 90 and 180 degrees
        a = max(0, math.floor((w - i * deg) * ppd) - 12); z = min(W, math.ceil((e - i * deg) * ppd) + 12); r, rows = r0, []
        while r < r1:
            south = r >= 0; n = min(BLOCK, (r1 if south else min(r1, 0)) - r); f = f"{cache}/{src}_{p['id']}_{i}_{r}.npy"
            if not os.path.exists(f):
                url, at = name(i % (360 // deg), south), head + (r if south else r + H) * W * b
                if src == "wac": d = np.frombuffer(read(url, at, n * W * b), kind).reshape(n, W)[:, a:z]
                else: d = np.stack([np.frombuffer(read(url, at + (k * W + a) * b, (z - a) * b, .02), kind) for k in range(n)])
                np.save(f + ".part.npy", d); os.replace(f + ".part.npy", f)
            rows.append(np.load(f)); r += n
        tiles.append(np.concatenate(rows).astype(np.float32)); xs.append(i * deg + (np.arange(a, z) + .5) / ppd)
    g = np.concatenate(tiles, 1); xs = np.concatenate(xs)
    g = np.where(np.isfinite(g) & (g > -1e30), g, 0).astype(np.float32)
    shrink = (t1 - t0) / size
    if shrink > 1.2: g = cv2.GaussianBlur(g, (0, 0), shrink * .4)
    y = t0 + (np.arange(size) + .5) / size * (t1 - t0) - .5 - r0; x = np.interp(w + (np.arange(size) + .5) / size * (e - w), xs, np.arange(len(xs)))
    my, mx = np.meshgrid(y.astype(np.float32), x.astype(np.float32), indexing="ij")
    return cv2.remap(g, mx, my, cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)

def bake(p):
    h = window(p, "lola", N) * .5; lo, hi = float(h.min()), float(h.max())
    v = np.round((h - lo) / (hi - lo) * 65535).astype(np.uint16)
    Image.fromarray(np.dstack([v >> 8, v & 255, np.zeros_like(v)]).astype(np.uint8)).save(f"{root}/public/terrain/{p['id']}.png", optimize=True)
    g = window(p, "wac", IMG); bad = (g <= 1e-4).astype(np.float32)
    blur = lambda a: cv2.GaussianBlur(a, (0, 0), 12)
    if bad.any(): g = np.where(bad > 0, blur(g * (1 - bad)) / np.maximum(blur(1 - bad), 1e-3), g)
    l, m = np.percentile(g[bad == 0], [.5, 99.8]); g = np.clip(.10 + (g - l) / (m - l) * .70, 0, 1)
    Image.fromarray((g[..., None] * np.array([1, .975, .94]) * 255).astype(np.uint8)).save(f"{root}/public/terrain/{p['id']}.webp", quality=78, method=4)
    print(p["id"], f"{lo:.0f}..{hi:.0f} m, gaps {bad.mean():.3%}", flush=True)
    return p["id"], [round(lo), round(hi)]

path = f"{root}/src/terrain.json"
done = dict(bake(p) for p in json.load(open(f"{root}/src/places.json")) if p["body"] == "moon" and (not only or p["id"] in only))
json.dump({**json.load(open(path)), **done}, open(path, "w"), indent=1)
print("DONE", len(done))
