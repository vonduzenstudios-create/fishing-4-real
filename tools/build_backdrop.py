#!/usr/bin/env python3
"""Build the real-world backdrop (elevation + satellite colour) of a location.

Usage:
  python3 tools/build_backdrop.py bow-river 51.2570 -115.9230 --month 2023-08

Writes public/assets/locations/<id>/
  height.bin     Uint16 little endian, size x size, row 0 = north, metres = v * scale + offset
  satellite.webp true-colour Sentinel-2 imagery on the same square
  backdrop.json  extent, scale, water elevation, provenance

Sources (AWS open data, no key needed):
  Elevation  Mapzen/Tilezen terrain tiles, https://registry.opendata.aws/terrain-tiles/
             or Copernicus GLO-30 with --dem copernicus, https://registry.opendata.aws/copernicus-dem/
  Imagery    Copernicus Sentinel-2 L2A COGs, https://registry.opendata.aws/sentinel-2-l2a-cogs/
"""
import argparse, io, json, math, re, urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import mgrs, numpy as np, rasterio
from PIL import Image
from pyproj import Transformer
from rasterio.enums import Resampling
from rasterio.transform import from_origin
from rasterio.vrt import WarpedVRT
from scipy.ndimage import distance_transform_edt, gaussian_filter, map_coordinates

S2 = "https://sentinel-cogs.s3.us-west-2.amazonaws.com"
GLO30 = "https://copernicus-dem-30m.s3.amazonaws.com"
DEM = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium"


def get(url):
    with urllib.request.urlopen(url, timeout=60) as r:
        return r.read()


def grid(lat, lon, extent, n):
    """lat/lon of every pixel centre on a local tangent square (metres)."""
    crs = f"+proj=aeqd +lat_0={lat} +lon_0={lon} +datum=WGS84 +units=m"
    c = (np.arange(n) + 0.5) / n * extent - extent / 2
    x, y = np.meshgrid(c, -c)
    lo, la = Transformer.from_crs(crs, 4326, always_xy=True).transform(x, y)
    return crs, la, lo


def elevation(lat, lon, extent, n, zoom=None):
    z = zoom or (12 if extent > 8000 else 14)
    _, la, lo = grid(lat, lon, extent, n)
    k = 2**z * 256
    px = (lo + 180) / 360 * k
    r = np.radians(la)
    py = (1 - np.log(np.tan(r) + 1 / np.cos(r)) / math.pi) / 2 * k
    x0, x1 = int(px.min() // 256), int((px.max() + 1) // 256)
    y0, y1 = int(py.min() // 256), int((py.max() + 1) // 256)
    mosaic = np.zeros(((y1 - y0 + 1) * 256, (x1 - x0 + 1) * 256), np.float32)

    def tile(t):
        x, y = t
        a = np.asarray(Image.open(io.BytesIO(get(f"{DEM}/{z}/{x}/{y}.png"))).convert("RGB"), np.float32)
        h = a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768
        mosaic[(y - y0) * 256:(y - y0 + 1) * 256, (x - x0) * 256:(x - x0 + 1) * 256] = h

    with ThreadPoolExecutor(8) as ex:
        list(ex.map(tile, [(x, y) for x in range(x0, x1 + 1) for y in range(y0, y1 + 1)]))
    return map_coordinates(mosaic, [py - y0 * 256 - 0.5, px - x0 * 256 - 0.5], order=1, mode="nearest")


def copernicus(lat, lon, extent, n):
    """Copernicus GLO-30. Newer and more even than the Tilezen mosaic, above all in high mountains."""
    _, la, lo = grid(lat, lon, extent, n)
    out = np.zeros(la.shape, np.float32)
    for y in range(math.floor(la.min()), math.floor(la.max()) + 1):
        for x in range(math.floor(lo.min()), math.floor(lo.max()) + 1):
            name = f"Copernicus_DSM_COG_10_{'N' if y >= 0 else 'S'}{abs(y):02d}_00_{'E' if x >= 0 else 'W'}{abs(x):03d}_00_DEM"
            with rasterio.open(f"{GLO30}/{name}/{name}.tif") as src:
                a, t = src.read(1), src.transform
            here = (np.floor(la) == y) & (np.floor(lo) == x)
            out[here] = map_coordinates(a, [(la[here] - t.f) / t.e - 0.5, (lo[here] - t.c) / t.a - 0.5], order=1, mode="nearest")
    return out


def sea_bed(h, cell, level=0.6):
    """The tiles are flat at sea level. Give the sea a bed that falls away from the shore, so that it lies under the water."""
    out = distance_transform_edt(h <= level) * cell
    return np.where(h <= level, -np.minimum(1.5 + 0.22 * out, 60), h)


def scenes(tile, month):
    y, m = month.split("-")
    p = f"sentinel-s2-l2a-cogs/{int(tile[:-3])}/{tile[-3]}/{tile[-2:]}/{y}/{int(m)}/"
    xml = get(f"{S2}/?list-type=2&prefix={p}&delimiter=/").decode()
    out = []
    for s in re.findall(r"<Prefix>([^<]+_L2A)/</Prefix>", xml):
        try:
            j = json.loads(get(f"{S2}/{s}/{s.rsplit('/', 1)[1]}.json"))["properties"]
            nodata = j.get("s2:nodata_pixel_percentage", j.get("sentinel:data_coverage") and 100 - j["sentinel:data_coverage"]) or 0
            out.append((j["eo:cloud_cover"] + nodata, s))
        except Exception:
            pass
    return [s for _, s in sorted(out)]


def bands(tile):
    """A satellite tile that straddles two latitude bands carries the name of only one, so try the neighbours too."""
    abc = "CDEFGHJKLMNPQRSTUVWX"
    i = abc.index(tile[-3])
    return [tile[:-3] + abc[k] + tile[-2:] for k in (i, i - 1, i + 1) if 0 <= k < len(abc)]


def imagery(lat, lon, extent, n, month):
    crs, la, lo = grid(lat, lon, extent, n)
    conv = mgrs.MGRS()
    pts = [(la[i, j], lo[i, j]) for i in (n // 2, 0, -1) for j in (n // 2, 0, -1)]
    tiles = [t for name in dict.fromkeys(conv.toMGRS(a, b, MGRSPrecision=0) for a, b in pts) for t in bands(name)]
    out = np.zeros((n, n, 3), np.uint8)
    used = []
    t = from_origin(-extent / 2, extent / 2, extent / n, extent / n)
    for tile in tiles:
        for s in scenes(tile, month)[:3]:
            hole = out.max(axis=2) == 0
            if hole.mean() < 0.001:
                return out, used
            with rasterio.open(f"{S2}/{s}/TCI.tif") as src, WarpedVRT(
                src, crs=crs, transform=t, width=n, height=n, resampling=Resampling.cubic
            ) as v:
                a = np.moveaxis(v.read(), 0, -1)
            out[hole] = a[hole]
            used.append(s.rsplit("/", 1)[1])
    return out, used


def shade(h, cell, az, el):
    """Light that reached each point when the picture was taken: sun by slope and cast shadow, plus the sky."""
    gy, gx = np.gradient(h, cell)
    a, e = math.radians(az), math.radians(el)
    sun = np.array([math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e)])  # east, south, up
    n = 1 / np.sqrt(gx**2 + gy**2 + 1)
    cosi = np.clip((-gx * sun[0] - gy * sun[1] + sun[2]) * n, 0, None)
    j, i = np.mgrid[0:h.shape[0], 0:h.shape[1]].astype(np.float32)
    clear = np.full(h.shape, 1e9, np.float32)
    for k in range(1, 200):
        d = k * 1.0
        rise = d * cell * math.tan(e)
        if rise > np.ptp(h):
            break
        o = map_coordinates(h, [j + d * sun[1] / math.cos(e), i + d * sun[0] / math.cos(e)], order=1, mode="nearest")
        clear = np.minimum(clear, h + rise - o)
    lit = np.clip(clear / 12 + 0.5, 0, 1)
    return gaussian_filter(0.84 * lit * cosi / sun[2] + 0.16 * (0.5 + 0.5 * n), 0.8)


def snow_imagery(lat, lon, extent, n, month, h, neutral=False):
    """Snow is far brighter than the true-colour product can show, and a low sun leaves long shadows in it. This reads the
    measured reflectance and takes the light of that day out again, so that the game can light the mountains itself."""
    crs, _, _ = grid(lat, lon, extent, n)
    tile = mgrs.MGRS().toMGRS(lat, lon, MGRSPrecision=0)
    s = scenes(tile, month)[0]
    name = s.rsplit("/", 1)[1]
    j = json.loads(get(f"{S2}/{s}/{name}.json"))["properties"]
    offset = 0 if j.get("earthsearch:boa_offset_applied", True) else 1000
    t = from_origin(-extent / 2, extent / 2, extent / n, extent / n)

    def band(b):
        with rasterio.open(f"{S2}/{s}/{b}.tif") as src, WarpedVRT(src, crs=crs, transform=t, width=n, height=n, resampling=Resampling.cubic) as v:
            return np.clip((v.read(1).astype(np.float32) - offset) / 1e4, 0, 1.6)

    rgb = np.stack([band(b) for b in ("B04", "B03", "B02")], -1)
    light = shade(h, extent / h.shape[0], j["view:sun_azimuth"], j["view:sun_elevation"])
    k = (np.arange(n) + 0.5) / n * h.shape[0] - 0.5
    light = map_coordinates(light, np.meshgrid(k, k, indexing="ij"), order=1, mode="nearest")
    if neutral:
        light = np.where(rgb[..., 0] > rgb[..., 2] * 1.1, np.maximum(light, rgb.mean(-1) / 0.3), light)  # bright ground was not in the shade, whatever the elevation data say
    out = 0.82 * rgb / np.maximum(light, 0.2)[..., None]
    if neutral:
        # Dark ground in the shade of a mountain sees only blue sky. Give it the colour and brightness of such ground in the sun.
        # The elevation data miss the edges of the shadows, but there the blue gives them away. Glacier water is green, not blue.
        sky = np.clip((rgb[..., 2] / np.maximum(rgb[..., 1], 1e-3) - 1.0) / 0.25, 0, 1) * (rgb.mean(-1) < 0.05)
        dark = gaussian_filter(np.maximum(np.clip((0.55 - light) / 0.3, 0, 1), sky), 0.7)
        ground = rgb.mean(-1) < 0.12
        want, have = (np.median(out[ground & m], 0) for m in ((light > 0.8) & (dark < 0.05), (dark > 0.95) & (rgb.mean(-1) < 0.03)))
        fixed = out * (want / have)
        grey = fixed.mean(-1, keepdims=True)
        blue = np.clip((fixed[..., 2:] / np.maximum(fixed[..., :1], 1e-3) - 1) * 2, 0, 1)  # what is still blue was sky, too
        fixed = fixed * (1 - blue) + grey * (want / want.mean()) * blue
        out = out + (np.where(ground[..., None], np.minimum(fixed, 0.25), fixed) - out) * dark[..., None]
    # Shadows are lit by blue sky. Snow is white, so bright ground loses its colour.
    lum = out.mean(-1, keepdims=True)
    white = np.clip((lum - 0.2) / 0.3, 0, 1)
    out = out * (1 - white) + lum * np.array([0.985, 1.0, 1.02]) * white
    out = np.minimum(out, 0.9)
    return (np.sqrt(out) * 255).round().astype(np.uint8), [name]


def lift_shadows(img, h, extent, floor):
    """Steep slopes that the sun did not reach are black or deep blue in the true-colour picture, and the game would light
    them a second time. Fill them with the colour of the lit ground around them, and make shaded snow white again."""
    n = img.shape[0]
    im = img.astype(np.float32)
    k = (np.arange(n) + 0.5) / n * h.shape[0] - 0.5
    h = map_coordinates(h.astype(np.float32), np.meshgrid(k, k, indexing="ij"), order=1, mode="nearest")
    gy, gx = np.gradient(gaussian_filter(h, 1), extent / n)
    slope = np.hypot(gx, gy)
    lum = im.mean(-1)
    # Lakes are dark too, but they are flat.
    steep = np.clip((h - floor - 4) / 6, 0, 1) * np.clip((gaussian_filter(slope, 2) - 0.18) / 0.12, 0, 1)
    blue = np.clip((im[..., 2] - im[..., 0]) / (im[..., 2] + 6) / 0.22, 0, 1)
    dark = np.clip((34 - lum) / 14, 0, 1) * (im[..., 2] >= im[..., 0] - 2)
    shade = np.clip(gaussian_filter(np.maximum(blue, dark) * steep, 1.2) * 1.5, 0, 1)
    lit = (1 - shade) * (h > floor + 3) * (lum > 25) * (lum < 170)

    def around(s):
        w = gaussian_filter(lit, s) + 1e-5
        return np.stack([gaussian_filter(im[..., i] * lit, s) / w for i in range(3)], -1), w

    (close, w), (wide, _) = around(10), around(45)
    t = np.clip(w / 0.15, 0, 1)[..., None]
    grain = gaussian_filter(np.random.default_rng(3).standard_normal((n, n)), 1.3)
    ground = (close * t + wide * (1 - t)) * (1 + 0.12 * grain / grain.std())[..., None] * 0.85
    snow = np.clip((lum - 70) / 60, 0, 1)[..., None]
    fill = ground * (1 - snow) + np.clip(lum * 1.35, 0, 235)[..., None] * np.array([0.97, 1.0, 1.03]) * snow
    m = shade[..., None]
    return np.clip(im * (1 - m) + fill * m, 0, 255).astype(np.uint8)


def main():
    p = argparse.ArgumentParser()
    p.add_argument("id"); p.add_argument("lat", type=float); p.add_argument("lon", type=float)
    p.add_argument("--month", default="2023-08", help="YYYY-MM of the imagery")
    p.add_argument("--extent", type=float, default=24000, help="side of the square, metres")
    p.add_argument("--height-size", type=int, default=768)
    p.add_argument("--image-size", type=int, default=2048)
    p.add_argument("--zoom", type=int, help="tile zoom of the elevation: 14 is sharper than the default 12 where the source is good (Norway, Alps, USA)")
    p.add_argument("--sea", action="store_true", help="the water is the sea: y = 0 is sea level, and the sea gets a bed")
    p.add_argument("--lift-shadows", action="store_true", help="take black mountain shadows out of the picture")
    p.add_argument("--snow", action="store_true", help="winter picture, stored as reflectance without shadows")
    p.add_argument("--neutral-shadows", action="store_true", help="with --snow: take the blue out of shaded ground")
    p.add_argument("--dem", choices=("tilezen", "copernicus"), default="tilezen")
    p.add_argument("--snow-peaks", action="store_true", help="like --snow for the white peaks, but keep the true colours of the forest below them")
    a = p.parse_args()
    out = Path(__file__).parent.parent / "public/assets/locations" / a.id
    out.mkdir(parents=True, exist_ok=True)

    def dem(extent, n, zoom=None):
        return copernicus(a.lat, a.lon, extent, n) if a.dem == "copernicus" else elevation(a.lat, a.lon, extent, n, zoom)

    h = dem(a.extent, a.height_size, a.zoom)
    if a.sea:
        h = sea_bed(h, a.extent / a.height_size)
    near = dem(200, 32)
    lo, hi = float(h.min()), float(h.max())
    scale = max(hi - lo, 1) / 65535
    ((h - lo) / scale).round().astype("<u2").tofile(out / "height.bin")
    snowy = a.snow or a.snow_peaks
    img, used = snow_imagery(a.lat, a.lon, a.extent, a.image_size, a.month, h, a.neutral_shadows) if snowy else imagery(a.lat, a.lon, a.extent, a.image_size, a.month)
    if a.snow_peaks:
        land = imagery(a.lat, a.lon, a.extent, a.image_size, a.month)[0] / 255 * 0.36  # what the game shows for a true-colour picture
        bright = (img / 255.0) ** 2
        k = np.clip((bright.mean(-1, keepdims=True) - 0.22) / 0.25, 0, 1)
        img = (np.sqrt(land * (1 - k) + bright * k) * 255).round().astype(np.uint8)
    if a.lift_shadows:
        img = lift_shadows(img, h, a.extent, 0.0 if a.sea else float(np.percentile(near, 10)))
    Image.fromarray(img).save(out / "satellite.webp", quality=82, method=6)
    meta = dict(lat=a.lat, lon=a.lon, extent=a.extent, heightSize=a.height_size, scale=scale, offset=lo,
                waterElevation=0.0 if a.sea else float(np.percentile(near, 10)), scenes=used,
                credit=f"Contains modified Copernicus Sentinel data {a.month[:4]}. Elevation: {'Copernicus GLO-30, (c) DLR e.V. 2010-2014 and (c) Airbus Defence and Space GmbH 2014-2018, provided under COPERNICUS by the European Union and ESA' if a.dem == 'copernicus' else 'Tilezen terrain tiles'}.", **(dict(reflectance=True) if snowy else {}))
    (out / "backdrop.json").write_text(json.dumps(meta, indent=2) + "\n")
    print(json.dumps(meta, indent=2))


if __name__ == "__main__":
    main()
