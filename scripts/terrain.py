"""Bakes real elevation and imagery around each place in src/places.json.
Usage: python terrain.py PROJECT_DIR CACHE_DIR [id ...]   (needs numpy pillow scipy requests)
Writes public/terrain/ID.webp (picture), ID.png (16-bit height in R and G) and src/terrain.json."""
import sys, io, os, json, math, hashlib, time
from concurrent.futures import ThreadPoolExecutor
import numpy as np, requests
from PIL import Image
from scipy.ndimage import binary_dilation, binary_propagation, gaussian_filter, map_coordinates, median_filter
root, cache, only = sys.argv[1], sys.argv[2], sys.argv[3:]
os.makedirs(cache, exist_ok=True)
R = dict(earth=6371.0, moon=1737.4, mars=3389.5, venus=6051.8)
N, IMG = 768, 4096
http = requests.Session(); http.mount("https://", requests.adapters.HTTPAdapter(pool_maxsize=16, max_retries=3))
io_pool = ThreadPoolExecutor(12)

def fetch(url, headers=None):
    key = f"{cache}/{hashlib.sha1((url + str(headers)).encode()).hexdigest()}"
    if os.path.exists(key): return open(key, "rb").read()
    for k in range(4):
        try:
            r = http.get(url, headers=headers, timeout=120)
            if r.status_code in (200, 206): break
            err = f"{r.status_code} {url}"
        except requests.RequestException as e: err = str(e)
        time.sleep(1.5 * (k + 1))
    else: raise RuntimeError(err)
    open(key + ".part", "wb").write(r.content); os.replace(key + ".part", key)
    return r.content
picture = lambda b: Image.open(io.BytesIO(b)).convert("RGB")

USGS = "https://planetarymaps.usgs.gov/"
# file, first byte of data, width, height, degrees per pixel, north edge, scale
DEM = dict(
    moon=("mosaic/LolaKaguya_Topo/Lunar_LRO_LOLAKaguya_DEMmerge_60N60S_512ppd.tif", 984003, 184320, 61440, 1 / 512, 60, .5),
    mars=("mosaic/Mars/HRSC_MOLA_Blend/Mars_HRSC_MOLA_BlendDEM_Global_200mp_v2.tif", 854272, 106694, 53347, 360 / 106694.46, 90, 1),
    venus=("mosaic/Venus_Magellan_Topography_Global_4641m_v02.tif", 33415, 8192, 4096, 360 / 8192, 90, 1))

def box(p, pad=1.0):
    dy = math.degrees(p["km"] * pad / 2 / R[p["body"]]); dx = dy / math.cos(math.radians(p["lat"]))
    return p["lon"] - dx, p["lat"] - dy, p["lon"] + dx, p["lat"] + dy

def usgs_height(p):
    f, off, W, H, dpp, top, scale = DEM[p["body"]]
    w, s, e, n = box(p)
    r0, r1 = (top - n) / dpp, (top - s) / dpp; c0, c1 = (w + 180) / dpp, (e + 180) / dpp
    step = max(1, int((r1 - r0) / N))
    rows = np.arange(int(r0) - 2 * step, int(r1) + 3 * step, step); a, b = int(c0) - 2, int(c1) + 3
    assert a >= 0 and b <= W
    def row(y):
        at = off + (int(y) * W + a) * 2
        d = fetch(USGS + f, {"Range": f"bytes={at}-{at + (b - a) * 2 - 1}"})
        assert len(d) == (b - a) * 2
        return np.frombuffer(d, "<i2")
    z = np.stack(list(io_pool.map(row, rows))).astype(np.float32)
    bad = z <= -32767
    if bad.any(): z[bad] = np.median(z[~bad])
    z = gaussian_filter(z * scale, (0, step * .4))
    y = (r0 + (np.arange(N) + .5) / N * (r1 - r0) - .5 - rows[0]) / step; x = c0 + (np.arange(N) + .5) / N * (c1 - c0) - .5 - a
    return map_coordinates(z, np.meshgrid(y, x, indexing="ij"), order=3 if (r1 - r0) < N else 1, mode="nearest")

def merc(lat): return (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2
def earth_height(p):
    w, s, e, n = box(p); z = 12; S = 2 ** z * 256
    x0, x1, y0, y1 = (w + 180) / 360 * S, (e + 180) / 360 * S, merc(n) * S, merc(s) * S
    tx, ty = range(int(x0) // 256, int(x1) // 256 + 1), range(int(y0) // 256, int(y1) // 256 + 1)
    out = np.zeros((len(ty) * 256, len(tx) * 256), np.float32)
    def tile(a):
        i, j = a; t = np.asarray(picture(fetch(f"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{tx[i]}/{ty[j]}.png")), np.float32)
        out[j * 256:j * 256 + 256, i * 256:i * 256 + 256] = t[..., 0] * 256 + t[..., 1] + t[..., 2] / 256 - 32768
    list(io_pool.map(tile, [(i, j) for i in range(len(tx)) for j in range(len(ty))]))
    lat = n + (np.arange(N) + .5) / N * (s - n)
    y = np.array([merc(v) * S for v in lat]) - ty[0] * 256 - .5; x = x0 + (np.arange(N) + .5) / N * (x1 - x0) - tx[0] * 256 - .5
    return map_coordinates(out, np.meshgrid(y, x, indexing="ij"), order=1, mode="nearest")

def wms(base, layer, p, size, pad=1.0):
    w, s, e, n = box(p, pad); k = max(1, size // 2048); q = size // k
    out = Image.new("RGB", (size, size))
    def part(a):
        i, j = a; bx = (w + (e - w) * i / k, n - (n - s) * (j + 1) / k, w + (e - w) * (i + 1) / k, n - (n - s) * j / k)
        u = f"{base}SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap&SRS=EPSG:4326&STYLES=&FORMAT=image/jpeg&WIDTH={q}&HEIGHT={q}&LAYERS={layer}&BBOX=" + ",".join(f"{v:.6f}" for v in bx)
        return i, j, picture(fetch(u))
    for i, j, im in io_pool.map(part, [(i, j) for i in range(k) for j in range(k)]): out.paste(im, (i * q, j * q))
    return out
def umap(body): return f"{USGS}cgi-bin/mapserv?map=/maps/{'earth/moon' if body == 'moon' else f'{body}/{body}'}_simp_cyl.map&"

def ctx(p, size):
    w, s, e, n = box(p)
    k = size // 2048
    out = Image.new("RGB", (size, size))
    info = json.loads(fetch("https://astro.arcgis.com/arcgis/rest/services/OnMars/CTX1/MapServer?f=json"))
    ti = info["tileInfo"]; ox, oy = ti["origin"]["x"], ti["origin"]["y"]; ts = ti["rows"]
    sr = info["spatialReference"]; assert str(sr.get("latestWkid", sr.get("wkid"))) in ("104971", "104905"), sr
    lod = min((l for l in ti["lods"]), key=lambda l: abs(l["resolution"] - (n - s) / size)); res = lod["resolution"]; z = lod["level"]
    x0, y0 = (w - ox) / res, (oy - n) / res; x1, y1 = (e - ox) / res, (oy - s) / res
    tx, ty = range(int(x0) // ts, int(x1) // ts + 1), range(int(y0) // ts, int(y1) // ts + 1)
    big = Image.new("RGB", (len(tx) * ts, len(ty) * ts))
    def t(a): return a, picture(fetch(f"https://astro.arcgis.com/arcgis/rest/services/OnMars/CTX1/MapServer/tile/{z}/{ty[a[1]]}/{tx[a[0]]}"))
    for (i, j), im in io_pool.map(t, [(i, j) for i in range(len(tx)) for j in range(len(ty))]): big.paste(im, (i * ts, j * ts))
    return big.crop([round(v) for v in (x0 - tx[0] * ts, y0 - ty[0] * ts, x1 - tx[0] * ts, y1 - ty[0] * ts)]).resize((size, size), Image.LANCZOS)

def stretch(g, lo=1, hi=99.5, a=.06, b=.86):
    v = g[g > 4]; l, h = np.percentile(v, [lo, hi])
    return np.clip(a + (g - l) / (h - l) * (b - a), 0, 1)
gray = lambda im: np.asarray(im.convert("L"), np.float32)
def fill(g, other=None):
    """Patch black gaps in a mosaic."""
    bad = g < 6
    if not bad.any(): return g
    w = gaussian_filter((~bad).astype(np.float32), 12); soft = gaussian_filter(np.where(bad, 0, g), 12) / np.maximum(w, 1e-3)
    return np.where(bad, soft if other is None else other, g)

def image(p):
    b = p["body"]
    if b == "earth":
        a = np.asarray(wms("https://tiles.maps.eox.at/wms?", "s2cloudless", p, IMG), np.float32) / 255
        return np.clip(a * 1.12, 0, 1)
    if b == "moon":
        g = stretch(fill(gray(wms(umap(b), "KaguyaTC_Ortho", p, IMG))), .5, 99.8, .10, .80)
        return g[..., None] * np.array([1, .975, .94], np.float32)
    if b == "venus":
        g = stretch(median_filter(fill(gray(wms(umap(b), "MAGELLAN", p, IMG))), 3), .5, 99.7, .05, .95)[..., None]
        return np.clip(np.array([.22, .06, .02]) * (1 - g) + np.array([1.12, .70, .30]) * g, 0, 1) * (.45 + .6 * g)
    col = np.asarray(wms(umap(b), "MDIM21_color", p, 2048).resize((IMG, IMG), Image.BICUBIC), np.float32) / 255
    g = gray(ctx(p, IMG) if p["km"] <= 200 else wms(umap(b), "THEMIS", p, IMG))
    g = stretch(fill(g), .5, 99.6, .14, .82)
    blur = np.dstack([gaussian_filter(col[..., i], 24) for i in range(3)]); tone = blur / blur.mean(2, keepdims=True)
    return np.clip(g[..., None] * tone * np.array([1.12, .88, .70]), 0, 1)

def despike(z):
    """Remove data errors: spots over 700 m off their surroundings, with their skirts. Real ridges stay."""
    d = np.abs(z - median_filter(z, 11)); core = d > 700
    if not core.any(): return z
    bad = binary_dilation(binary_propagation(core, mask=d > 150), iterations=2)
    w = (~bad).astype(np.float32); near = gaussian_filter(z * w, 6) / np.maximum(gaussian_filter(w, 6), 1e-4)
    return np.where(bad, near, z)

def bake(p):
    t = time.time()
    h = despike(earth_height(p)) if p["body"] == "earth" else usgs_height(p)
    lo, hi = float(h.min()), float(h.max())
    v = np.round((h - lo) / (hi - lo) * 65535).astype(np.uint16)
    Image.fromarray(np.dstack([v >> 8, v & 255, np.zeros_like(v)]).astype(np.uint8)).save(f"{root}/public/terrain/{p['id']}.png", optimize=True)
    a = image(p)
    Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8)).save(f"{root}/public/terrain/{p['id']}.webp", quality=74, method=4)
    print(p["id"], f"{lo:.0f}..{hi:.0f} m", f"{time.time() - t:.0f}s", flush=True)
    return p["id"], [round(lo), round(hi)]

places = [p for p in json.load(open(f"{root}/src/places.json")) if not only or p["id"] in only]
def safe(p):
    try: return bake(p)
    except Exception as e: print("FAIL", p["id"], repr(e)[:300], flush=True)
with ThreadPoolExecutor(3) as ex: done = dict(r for r in ex.map(safe, places) if r)
path = f"{root}/src/terrain.json"
old = json.load(open(path)) if os.path.exists(path) else {}
json.dump({**old, **done}, open(path, "w"), indent=1)
print("DONE", len(done), "of", len(places))
