#!/usr/bin/env python3
"""Draw the world map of the menu: public/assets/ui/world.webp

  npm pack three-globe world-atlas, unpack both, then
  python3 tools/build_world_map.py <three-globe/package> <world-atlas/package> [--cache /tmp/tiles]

Miller projection, so that it fills a rectangle and keeps the north and the south in the picture. `src/ui/worldMap.ts` has the same formula.
Sources: relief of land and sea bed from the Tilezen terrain tiles, colour from NASA's Blue Marble, coasts from Natural Earth.
"""
import argparse, io, json, math, urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

WEST, NORTH, SOUTH = -168.0, 79.0, -57.0          # left edge, top, bottom in degrees
W = 4096
ZOOM = 5
Image.MAX_IMAGE_PIXELS = None
a = argparse.ArgumentParser(); a.add_argument("globe"); a.add_argument("atlas"); a.add_argument("--cache", default="/tmp/world-tiles"); a = a.parse_args()

miller = lambda lat: 1.25 * np.log(np.tan(np.pi / 4 + 0.4 * np.radians(lat)))
top, bottom = miller(NORTH), miller(SOUTH)
H = round(W * (top - bottom) / (2 * np.pi))
yy = top - (np.arange(H) + 0.5) / H * (top - bottom)
lat = np.degrees(2.5 * (np.arctan(np.exp(0.8 * yy)) - np.pi / 4)).astype(np.float32)
lon = (WEST + (np.arange(W) + 0.5) / W * 360 + 180) % 360 - 180

# Relief.
cache = Path(a.cache); cache.mkdir(exist_ok=True)
n = 2**ZOOM; full = n * 256
def tile(t):
    x, y = t; f = cache / f"{ZOOM}-{x}-{y}.png"
    if not f.exists():
        for k in range(4):
            try: f.write_bytes(urllib.request.urlopen(f"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{ZOOM}/{x}/{y}.png", timeout=60).read()); break
            except OSError:
                if k == 3: raise
    p = np.asarray(Image.open(f).convert("RGB")).astype(np.float32)
    return x, y, p[..., 0] * 256 + p[..., 1] + p[..., 2] / 256 - 32768
dem = np.zeros((full, full), np.float32)
with ThreadPoolExecutor(24) as pool:
    for x, y, e in pool.map(tile, [(x, y) for x in range(n) for y in range(n)]): dem[y * 256:(y + 1) * 256, x * 256:(x + 1) * 256] = e
# Two pixels of the tiles for each of the map: average them.
dem = dem.reshape(full // 2, 2, full // 2, 2).mean((1, 3)); size = full // 2
def sample(img, py, px):
    """Bilinear, wrapping around in x."""
    h, w = img.shape[:2]; py = np.clip(py, 0, h - 1.001); y0 = py.astype(int); fy = (py - y0).astype(np.float32); x0 = np.floor(px).astype(int); fx = (px - x0).astype(np.float32); x1 = (x0 + 1) % w; x0 %= w
    fy = fy[:, None]; fx = fx[None, :]
    if img.ndim == 3: fy, fx = fy[..., None], fx[..., None]
    r0, r1 = img[y0], img[y0 + 1]
    return (r0[:, x0] * (1 - fx) + r0[:, x1] * fx) * (1 - fy) + (r1[:, x0] * (1 - fx) + r1[:, x1] * fx) * fy
r = np.radians(lat); my = (1 - np.log(np.tan(r) + 1 / np.cos(r)) / math.pi) / 2 * size - 0.5
e = sample(dem, my, (lon + 180) / 360 * size - 0.5); del dem

# Land, drawn three times as large for smooth coasts.
topo = json.load(open(f"{a.atlas}/land-10m.json")); sx, sy = topo["transform"]["scale"]; tx, ty = topo["transform"]["translate"]
arcs = []
for arc in topo["arcs"]:
    p = np.cumsum(np.array(arc, dtype=np.int64), 0); arcs.append(np.stack([p[:, 0] * sx + tx, p[:, 1] * sy + ty], 1))
SS = 3
mask = Image.new("L", (W * SS, H * SS)); d = ImageDraw.Draw(mask)
def ring(ids):
    out = [arcs[i] if i >= 0 else arcs[~i][::-1] for i in ids]
    return np.concatenate([out[0]] + [o[1:] for o in out[1:]])
def draw(ids, fill):
    p = ring(ids); y = (top - miller(np.clip(p[:, 1], -89, 89))) / (top - bottom) * H * SS
    # A coast that crosses the date line goes on beyond 180 degrees.
    p = np.stack([np.unwrap(p[:, 0], period=360), p[:, 1]], 1)
    for shift in (-720, -360, 0, 360, 720):
        x = (p[:, 0] + shift - WEST) / 360 * W * SS
        if x.max() < 0 or x.min() > W * SS: continue
        d.polygon(list(zip(x.tolist(), y.tolist())), fill=fill)
geo = topo["objects"]["land"]; shapes = geo.get("geometries", [geo])
polys = [p for g in shapes for p in (g["arcs"] if g["type"] == "MultiPolygon" else [g["arcs"]])]
for p in polys: draw(p[0], 255)
for p in polys:
    for hole in p[1:]: draw(hole, 0)
mask = mask.resize((W, H), Image.LANCZOS); land = np.asarray(mask).astype(np.float32)[..., None] / 255

# Light from the north-west. Relief is exaggerated more in the lowlands, where it would not show.
def shade(z, strength):
    gy, gx = np.gradient(z); gx *= strength; gy *= strength
    k = 1 / np.sqrt(gx * gx + gy * gy + 1); return (gx * 0.55 + gy * 0.55 + 0.63) * k / 0.63
rough = np.sign(e) * np.abs(e) ** 0.8
hill = shade(np.where(land[..., 0] > 0.5, np.maximum(rough, 0), 0), 0.012)[..., None]
sea = shade(np.minimum(e, 0) ** 1, 0.0011)[..., None]

lin = lambda c: np.power(np.asarray(c, np.float32) / 255, 2.2)
hexc = lambda s: lin([int(s[i:i + 2], 16) for i in (1, 3, 5)])
marble = np.asarray(Image.open(f"{a.globe}/example/img/earth-blue-marble.jpg").convert("RGB")).astype(np.float32)
mh, mw = marble.shape[:2]
c = lin(sample(marble, (90 - lat) / 180 * mh - 0.5, (lon + 180) / 360 * mw - 0.5)); del marble
lum = c.sum(2); lake = np.clip((c[..., 2] / (c[..., 1] + 1e-4) - 0.95) * 3, 0, 1) * np.clip((0.06 - lum) / 0.03, 0, 1)
lake = np.asarray(Image.fromarray((lake * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(7)).filter(ImageFilter.GaussianBlur(1.2))).astype(np.float32)[..., None] / 255
grey = c @ np.array([0.3, 0.6, 0.1], np.float32); grey = grey[..., None]
c = grey + (c - grey) * 0.85
c = np.power(np.maximum(c, 0), 0.72) * np.array([0.60, 0.60, 0.55], np.float32)         # lift the forests, calm the deserts
c = c * np.clip(hill, 0.35, 1.7) * 1.12
c = c * (1 - lake) + hexc("#2f6d70") * lake
# The sea: light on the shelves, dark over the deep.
depth = np.clip(-e, 0, 7000)[..., None]
stops = [(0, "#4f8f8d"), (60, "#3f7f80"), (200, "#2c6468"), (1200, "#1c4a52"), (3500, "#12363f"), (5500, "#0c2831"), (7000, "#081e26")]
o = np.zeros((H, W, 3), np.float32)
for (d0, c0), (d1, c1) in zip(stops, stops[1:]):
    t = np.clip((depth - d0) / (d1 - d0), 0, 1); m = (depth >= d0) & (depth <= d1); o = np.where(m, hexc(c0) * (1 - t) + hexc(c1) * t, o)
o *= np.clip(sea, 0.55, 1.5)
rgb = o * (1 - land) + c * land
# A pale line along the coast, and a shadow of the land on the water.
edge = np.asarray(mask.filter(ImageFilter.GaussianBlur(1.1))).astype(np.float32) / 255; edge = np.clip(1 - np.abs(edge - 0.5) * 2.6, 0, 1)[..., None]
rgb = rgb * (1 - 0.28 * edge) + hexc("#d9e4d6") * 0.28 * edge
out = Image.fromarray((np.power(np.clip(rgb, 0, 1), 1 / 2.2) * 255 + 0.5).astype(np.uint8))
to = Path(__file__).resolve().parent.parent / "public/assets/ui"; to.mkdir(parents=True, exist_ok=True)
out.save(to / "world.webp", quality=82, method=6)
print(out.size, (to / "world.webp").stat().st_size // 1024, "KB")
