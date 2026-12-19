"""Bakes the launch area imagery and finds flat landing spots for the Launch tab.
Usage: python launch.py PROJECT_DIR   (needs numpy pillow scipy requests; run terrain.py first)"""
import sys, io, json, math, numpy as np, requests
from PIL import Image
from scipy.ndimage import gaussian_filter
root = sys.argv[1]
LAT, LON = 28.6083, -80.6041  # Launch Complex 39A
def patch(km, size, name):
    dy = math.degrees(km / 2 / 6371); dx = dy / math.cos(math.radians(LAT)); k = size // 2048; out = Image.new("RGB", (size, size))
    w, n = LON - dx, LAT + dy
    for i in range(k):
        for j in range(k):
            bb = (w + 2 * dx * i / k, n - 2 * dy * (j + 1) / k, w + 2 * dx * (i + 1) / k, n - 2 * dy * j / k)
            r = requests.get("https://tiles.maps.eox.at/wms?SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap&SRS=EPSG:4326&STYLES=&FORMAT=image/jpeg&WIDTH=2048&HEIGHT=2048&LAYERS=s2cloudless&BBOX=" + ",".join(f"{v:.6f}" for v in bb), timeout=120)
            r.raise_for_status(); out.paste(Image.open(io.BytesIO(r.content)).convert("RGB"), (i * 2048, j * 2048))
    out.save(f"{root}/public/textures/{name}.webp", quality=78, method=4); print(name, km, "km")
patch(36, 4096, "cape_near"); patch(900, 2048, "cape_wide")
info = json.load(open(f"{root}/src/terrain.json"))
for p in json.load(open(f"{root}/src/places.json")):
    if p["id"] not in ("apollo-11", "apollo-15", "apollo-17", "copernicus", "theophilus", "tycho", "aristarchus", "tsiolkovskiy", "vallis-alpes"): continue
    a = np.asarray(Image.open(f"{root}/public/terrain/{p['id']}.png"), np.float32); lo, hi = info[p["id"]]
    z = lo + (a[..., 0] * 256 + a[..., 1]) / 65535 * (hi - lo); n = len(z); m = p["km"] * 1000 / n
    gy, gx = np.gradient(gaussian_filter(z, 1), m); slope = gaussian_filter(np.hypot(gx, gy), 3)
    y, x = np.mgrid[0:n, 0:n]; d = np.hypot(x - n / 2, y - n / 2) * m / 1000
    slope[(d < 4) | (d > 11)] = 9; j, i = np.unravel_index(slope.argmin(), slope.shape)
    kx, kz = ((i + .5) / n - .5) * p["km"], ((j + .5) / n - .5) * p["km"]
    print(json.dumps(dict(id=p["id"], x=round(kx, 3), z=round(kz, 3), h=round(float(z[j, i])), slope=round(math.degrees(math.atan(float(slope[j, i]))), 2))))
