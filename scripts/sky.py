"""Bakes stars, constellation lines, cities and three planet thumbnails for Tonight.
Usage: python sky.py RAW_DIR PROJECT_DIR   (needs numpy pillow requests)
RAW_DIR holds stars.6.json, starnames.json, constellations.lines.json (d3-celestial) and cities15000.txt (GeoNames)."""
import sys, json, io, unicodedata, numpy as np, requests
from PIL import Image
raw, root = sys.argv[1:3]
load = lambda f: json.load(open(f"{raw}/{f}", encoding="utf8"))
names = load("starnames.json")
stars = []
for f in load("stars.6.json")["features"]:
    m = f["properties"]["mag"]
    if m > 5.6: continue
    ra, dec = f["geometry"]["coordinates"]
    row = [round(ra % 360, 2), round(dec, 2), m, round(float(f["properties"]["bv"] or 0.5), 1)]
    n = names.get(str(f["id"]), {}).get("name", "")
    if n and m < 1.7: row.append(n)
    stars.append(row)
stars.sort(key=lambda s: s[2])
lines = [[[round(a % 360, 2), round(d, 2)] for a, d in part] for f in load("constellations.lines.json")["features"] for part in f["geometry"]["coordinates"]]
dump = lambda o, f: open(f"{root}/public/sky/{f}", "w", encoding="utf8").write(json.dumps(o, ensure_ascii=False, separators=(",", ":")))
dump({"stars": stars, "lines": lines}, "stars.json")

fold = lambda s: "".join(c for c in unicodedata.normalize("NFD", s.lower()) if not unicodedata.combining(c))
zones, cities = {}, []
for line in open(f"{raw}/cities15000.txt", encoding="utf8"):
    c = line.rstrip("\n").split("\t"); pop = int(c[14])
    if pop < 30000 or c[7] == "PPLX": continue
    alt = []
    if pop > 100000:  # other spellings, so that Roma or Firenze work
        seen = {fold(c[1]), fold(c[2])}
        for a in c[3].split(","):
            f = fold(a)
            if 3 <= len(a) <= 20 and all(ch.isascii() and (ch.isalpha() or ch in " -'") for ch in f) and f not in seen and not a.isupper(): seen.add(f); alt.append(f)
    cities.append((pop, [c[1], c[8], round(float(c[4]), 2), round(float(c[5]), 2), zones.setdefault(c[17], len(zones)), "|".join(alt[:24])]))
cities.sort(key=lambda c: -c[0])
dump({"zones": list(zones), "cities": [c for _, c in cities]}, "cities.json")
print(len(stars), "stars", len(lines), "lines", len(cities), "cities")

def globe(name, layer, lon0, gain, ring=False, S=384):
    u = f"https://planetarymaps.usgs.gov/cgi-bin/mapserv?map=/maps/{name}/{name}_simp_cyl.map&SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap&SRS=EPSG:4326&STYLES=&FORMAT=image/jpeg&WIDTH=1024&HEIGHT=512&LAYERS={layer}&BBOX=-180,-90,180,90"
    if ring:  # Saturn's own map is a grey infrared mosaic, so draw soft bands
        v = np.linspace(-1, 1, 512)[:, None, None]; band = .5 + .18 * np.sin(v * 17) + .1 * np.sin(v * 41 + 1)
        t = np.broadcast_to(np.array([.78, .66, .44]) + band * np.array([.2, .2, .2]), (512, 1024, 3))
    else: t = np.asarray(Image.open(io.BytesIO(requests.get(u, timeout=60).content)).convert("RGB"), np.float32) / 255
    R = .62 if ring else 1
    y, x = np.mgrid[0:S, 0:S]; x = (x + .5) / S * 2 - 1; y = 1 - (y + .5) / S * 2
    X, Y = x / R, y / R; r2 = X * X + Y * Y; z = np.sqrt(np.clip(1 - r2, 0, 1))
    col = t[((90 - np.degrees(np.arcsin(np.clip(Y, -1, 1)))) / 180 * 511).astype(int), (((np.degrees(np.arctan2(X, z)) + lon0 + 180) % 360) / 360 * 1023).astype(int)] * np.array(gain)
    sh = np.clip(X * -.45 + Y * .35 + z * .82, 0, 1) ** .7
    a = np.clip((1 - np.sqrt(r2)) * S * R / 2, 0, 1); rgb = np.clip(col * sh[..., None] * 1.15, 0, 1)
    if ring:
        rr = np.hypot(x, y / .3); ra = np.clip((rr - .72) * 60, 0, 1) * np.clip((.98 - rr) * 60, 0, 1) * np.where(np.abs(rr - .88) < .012, .2, .85)
        front = (y < 0) | (a < .5); ra = np.where(front, ra, 0); rc = np.array([.82, .72, .54]) * (.75 + .25 * np.cos(rr * 60))[..., None]
        rgb = rgb * (1 - ra[..., None]) + rc * ra[..., None]; a = np.maximum(a, ra)
    Image.fromarray((np.dstack([rgb, a]) * 255).astype(np.uint8), "RGBA").resize((96, 96), Image.LANCZOS).save(f"{root}/public/thumbs/{name}.webp", quality=90)
globe("mercury", "MESSENGER", 0, (1.05, 1, .95)); globe("jupiter", "CASSINI", 40, (1.1, 1.05, 1)); globe("saturn", "", 0, (1, 1, 1), True)
