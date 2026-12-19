"""Bakes the raw NASA / USGS maps into web textures.
Usage: python textures.py RAW_DIR OUT_DIR   (needs numpy pillow scipy tifffile imagecodecs)
All maps are equirectangular, longitude -180..180. Sources are listed in README.md."""
import sys, numpy as np, tifffile
from PIL import Image
from scipy.ndimage import gaussian_filter
Image.MAX_IMAGE_PIXELS = None
raw, out = sys.argv[1], sys.argv[2]
def rd(f): return Image.open(f"{raw}/{f}").convert("RGB")
def save(im, n, q=82): im.save(f"{out}/{n}.webp", quality=q, method=5); print(n, im.size)

# Moon colour
m = tifffile.imread(f"{raw}/moon8k.tif")[..., :3]
if m.dtype != np.uint8: m = (m / 257).astype(np.uint8)
m = Image.fromarray(m)
save(m.resize((8192, 4096), Image.LANCZOS), "moon_8k", 78)
save(m.resize((4096, 2048), Image.LANCZOS), "moon_4k")
m.resize((128, 64)).save(f"{raw}/t_moon.png")

# Moon normals, from LOLA elevation (unsigned half-metres)
h = tifffile.imread(f"{raw}/ldem16.tif").astype(np.float32) * 0.5
H, W = h.shape
R = 1737400.0
lat = (0.5 - (np.arange(H) + .5) / H) * np.pi
dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / (2 * R * 2 * np.pi / W * np.maximum(np.cos(lat), .05))[:, None]
dy = -np.gradient(h, axis=0) / (R * np.pi / H)
n = np.dstack([-dx, -dy, np.ones_like(h)])
n /= np.linalg.norm(n, axis=2, keepdims=True)
nm = Image.fromarray(((n * .5 + .5) * 255).round().astype(np.uint8))
save(nm.resize((4096, 2048), Image.LANCZOS), "moon_normal", 90)

# Mars and Venus mosaics, two hemispheres each
for p in ("mars", "venus"):
    im = Image.new("RGB", (4096, 2048))
    im.paste(rd(p + "_w.jpg"), (0, 0)); im.paste(rd(p + "_e.jpg"), (2048, 0))
    save(im, p)

# Earth
day = rd("gibs_BlueMarble_ShadedRelief_Bathymetry.jpg"); save(day, "earth_day")
save(rd("gibs_VIIRS_Black_Marble.jpg"), "earth_night")
# Clouds: whiteness of a real VIIRS pass that the cloud-free map does not explain
a = np.asarray(rd("cloudsrc.jpg"), np.float32) / 255
b = np.asarray(day, np.float32) / 255
base = gaussian_filter(b.min(2), 2)
c = np.clip((a.min(2) - base * .85 - .30) / .62, 0, 1) ** 1.25
lat_deg = 90 - (np.arange(2048) + .5) / 2048 * 180
c *= np.clip((74 - np.abs(lat_deg)) / 16, 0, 1)[:, None]   # snow and polar night are not clouds
save(Image.fromarray((gaussian_filter(c, .6) * 255).astype(np.uint8)), "earth_clouds")

# Selector thumbnails: small orthographic renders
def thumb(name, tex, lon0, gain=(1, 1, 1), light=(-.45, .35, .82), S=256):
    y, x = np.mgrid[0:S, 0:S]
    x = (x + .5) / S * 2 - 1; y = 1 - (y + .5) / S * 2
    r2 = x * x + y * y; z = np.sqrt(np.clip(1 - r2, 0, 1))
    u = ((np.degrees(np.arctan2(x, z)) + lon0 + 180) % 360) / 360
    v = (90 - np.degrees(np.arcsin(np.clip(y, -1, 1)))) / 180
    t = np.asarray(tex.resize((1024, 512), Image.LANCZOS), np.float32) / 255
    col = t[(v * 511).astype(int), (u * 1023).astype(int)] * np.array(gain)
    sh = np.clip(x * light[0] + y * light[1] + z * light[2], 0, 1) ** .7 if light else .55 + .45 * z
    a = np.clip((1 - np.sqrt(r2)) * S / 2, 0, 1)
    im = np.dstack([np.clip(col * sh[..., None] * 1.15, 0, 1), a])
    Image.fromarray((im * 255).astype(np.uint8), "RGBA").resize((96, 96), Image.LANCZOS).save(f"{out}/../thumbs/{name}.webp", quality=90)
thumb("moon", m, 0)
thumb("earth", day, -60, (1.15, 1.1, 1))
thumb("mars", Image.open(f"{out}/mars.webp"), -75, (1.45, 1.05, .75))
rng = np.random.default_rng(4)
def noise(sy, sx):
    n = gaussian_filter(rng.standard_normal((512, 1024)), (sy, sx), mode="wrap"); return n / np.abs(n).max()
vn = (noise(9, 70) + .5 * noise(4, 30))[..., None]
thumb("venus", Image.fromarray((np.clip(np.array([.90, .77, .56]) + vn * .16, 0, 1) * 255).astype(np.uint8)), 0)
sn = (noise(7, 7) + .7 * noise(3, 3))[..., None]
thumb("sun", Image.fromarray((np.clip(np.array([.98, .58, .12]) + sn * np.array([.15, .28, .12]), 0, 1) * 255).astype(np.uint8)), 0, light=None)
