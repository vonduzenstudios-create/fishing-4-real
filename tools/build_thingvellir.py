#!/usr/bin/env python3
"""Build the land of Thorsteinsvik on Thingvallavatn (Iceland) from open data.

  python3 tools/build_thingvellir.py [land|near|horizon]   (no argument: all three)

Writes
  public/assets/locations/thingvallavatn/{height.bin,satellite.webp,backdrop.json}  the 24 km around the bay
  public/assets/locations/thingvallavatn/horizon.bin                                the mountains beyond, seen from the bay
  src/content/locations/thingvallavatn/land.ts                                      shoreline and lava within 700 m

The elevation (ArcticDEM, in the Tilezen tiles) has holes on the lake, and no bed. Both are repaired here.
"""
import base64, json, math, sys
from pathlib import Path
import mgrs, numpy as np, rasterio
from PIL import Image
from rasterio.enums import Resampling
from rasterio.transform import from_origin
from rasterio.vrt import WarpedVRT
from scipy import ndimage as nd
import build_backdrop as bb

ROOT = Path(__file__).parent.parent
ID, LAT, LON = "thingvallavatn", 64.15052, -21.20159
MONTH, LEVEL = "2019-09", 166.2  # height of the lake in the ellipsoidal heights of this data
OUT = ROOT / "public/assets/locations" / ID
HOLE = 83.0


def infrared(extent, n):
    """Reflectance at 842 nm. Water is black there, whatever the light."""
    tile = mgrs.MGRS().toMGRS(LAT, LON, MGRSPrecision=0)
    scene = bb.scenes(tile, MONTH)[0]
    crs, _, _ = bb.grid(LAT, LON, extent, 2)
    t = from_origin(-extent / 2, extent / 2, extent / n, extent / n)
    with rasterio.open(f"{bb.S2}/{scene}/B08.tif") as src, WarpedVRT(src, crs=crs, transform=t, width=n, height=n, resampling=Resampling.cubic) as v:
        return v.read(1).astype(np.float32) / 1e4


def terrain(extent, n, zoom):
    """Heights above the lake, and which cells belong to it."""
    h = bb.elevation(LAT, LON, extent, n, zoom)
    hole = nd.binary_dilation((np.abs(h - HOLE) < 1) | ((nd.grey_closing(h, 7) - h > 6) & (h < LEVEL - 1)), iterations=1 if extent > 5000 else 3)
    wet = nd.gaussian_filter(infrared(extent, n), 0.5) < 0.06
    label, _ = nd.label(wet & (hole | (h < LEVEL + 2.5)))
    lake = nd.binary_fill_holes(nd.binary_opening(label == np.bincount(label[label > 0]).argmax())) & (wet | hole | (h < LEVEL + 1))
    # Holes on land take the heights around them.
    bad = hole & ~lake
    k = nd.distance_transform_edt(bad | lake, return_distances=False, return_indices=True)
    return np.where(bad, nd.gaussian_filter(h[k[0], k[1]], 2), h) - LEVEL, lake


def without_spikes(h, cell):
    """A few cells of the source stand hundreds of metres above their neighbours."""
    flat = nd.grey_opening(h, 11)
    steep = np.hypot(*np.gradient(h, cell)) > 2.2
    label, _ = nd.label(h - flat > 40)
    out = h.copy()
    for i, box in enumerate(nd.find_objects(label), 1):
        spot = label[box] == i
        if spot.sum() < 60 and (h - flat)[box][spot].max() > 100 and steep[box][spot].any():
            m = nd.binary_dilation(label == i, iterations=3)
            out[m] = nd.gaussian_filter(flat, 1.5)[m]
    return out


def signed(lake, cell):
    """Metres from the shore, positive in the water."""
    return (nd.distance_transform_edt(lake) - nd.distance_transform_edt(~lake)) * cell


def land():
    OUT.mkdir(parents=True, exist_ok=True)
    extent, n, m = 24000, 1024, 2048
    h, lake = terrain(extent, n, 13)
    d = signed(lake, extent / n)
    h = without_spikes(h, extent / n)
    h = np.where(lake, -np.minimum(2 + 0.12 * d, 60), np.maximum(h, 1.2))
    lo, hi = float(h.min()), float(h.max()); scale = (hi - lo) / 65535
    ((h - lo) / scale).round().astype("<u2").tofile(OUT / "height.bin")
    img, used = bb.imagery(LAT, LON, extent, m, MONTH)
    img = bb.lift_shadows(img, h, extent, 0.0)
    # The dark of the lake must not show on its shores.
    wet = nd.binary_dilation(np.asarray(Image.fromarray(lake).resize((m, m), 0)), iterations=2)
    k = nd.distance_transform_edt(wet, return_distances=False, return_indices=True)
    Image.fromarray(img[k[0], k[1]]).save(OUT / "satellite.webp", quality=90, method=6)
    meta = dict(lat=LAT, lon=LON, extent=extent, heightSize=n, scale=scale, offset=lo, waterElevation=0.0, scenes=used,
                credit=f"Contains modified Copernicus Sentinel data {MONTH[:4]}. Elevation: Tilezen terrain tiles (ArcticDEM).")
    (OUT / "backdrop.json").write_text(json.dumps(meta, indent=2) + "\n")
    print("land", lo, hi, used, "lake km2", lake.sum() * (extent / n) ** 2 / 1e6)


def near():
    b64 = lambda a: base64.b64encode(a.tobytes()).decode()
    extent, n, cell = 1800, 720, 2.5
    h, lake = terrain(extent, n, 15)
    d = nd.gaussian_filter(signed(lake, cell), 1.2)
    shore = np.maximum(h, 0.1)
    k = nd.distance_transform_edt(lake, return_distances=False, return_indices=True)
    shore = nd.gaussian_filter(np.where(lake, shore[k[0], k[1]], shore), 1)
    keep, step = 1400, 6
    m = keep // step
    c = ((np.arange(m) + 0.5) * keep / m - keep / 2 + extent / 2) / cell - 0.5
    at = np.meshgrid(c, c, indexing="ij")
    s, e = (nd.map_coordinates(a, at, order=1) for a in (d, shore))
    ts = f"""// Made by tools/build_thingvellir.py from Tilezen elevation (ArcticDEM). Do not edit.
/** Square grids around the origin, row 0 = north. `size` in metres, `n` points a side. */
export const SHORE = {{ size: {keep}, n: {m}, step: 0.75, data: '{b64(np.clip(np.round(s / 0.75), -127, 127).astype(np.int8))}' }};
export const LAND = {{ size: {keep}, n: {m}, step: 0.25, data: '{b64(np.clip(np.round(e / 0.25), 0, 255).astype(np.uint8))}' }};
"""
    out = ROOT / "src/content/locations" / ID
    out.mkdir(parents=True, exist_ok=True)
    (out / "land.ts").write_text(ts)
    print("near", m, len(ts), "highest", e.max())


def quick(size, n, x, y):
    """The satellite picture from its small copies: 80 m a pixel are enough beyond 12 km."""
    crs, _, _ = bb.grid(LAT, LON, size, 2)
    t = from_origin(-size / 2, size / 2, size / n, size / n)
    out, used = np.zeros((n, n, 3), np.float32), []
    def one(tile):
        got = []
        for s in [s for s in bb.scenes(tile, MONTH) if "20190930" in s]:  # one pass, so one light and one season
            with rasterio.open(f"{bb.S2}/{s}/TCI.tif", overview_level=2) as src, WarpedVRT(src, crs=crs, transform=t, width=n, height=n, resampling=Resampling.bilinear) as v:
                got.append((s, np.moveaxis(v.read(), 0, -1)))
        return got
    with bb.ThreadPoolExecutor(4) as ex:
        for got in ex.map(one, ["27WVN", "27WVM", "27WWN", "27WWM"]):
            for s, a in got:
                gap = out.max(-1) == 0
                out[gap] = a[gap]; used.append(s.rsplit("/", 1)[1])
    return out, used


# The view from the bay: from the south-west headland round to the east.
AZ0, AZ1, NAZ, NR, REACH = -45.0, 135.0, 1201, 44, 62000.0


def horizon():
    """Rays from the bay outwards, from the edge of the backdrop to 62 km: height, colour."""
    az = np.radians(np.linspace(AZ0, AZ1, NAZ))
    start = 11700 / np.maximum(np.abs(np.sin(az)), np.abs(np.cos(az)))
    t = np.linspace(0, 1, NR) ** 1.35
    r = start[:, None] + (REACH - start[:, None]) * t
    x, y = np.sin(az)[:, None] * r, np.cos(az)[:, None] * r
    size, n = 128000, 2048
    h = bb.elevation(LAT, LON, size, n, 10) - LEVEL
    h = np.where(h < -60, 0, h)
    px = [(size / 2 - y) / size * n - 0.5, (x + size / 2) / size * n - 0.5]
    H = nd.map_coordinates(h, px, order=1, mode="nearest")
    gy, gx = np.gradient(h, size / n)
    N = [nd.map_coordinates(g, px, order=1) for g in (-gx, -gy)]
    img, used = quick(size, n, x, y)
    C = np.stack([nd.map_coordinates(img[..., i], px, order=1) for i in range(3)], -1)
    H16 = np.clip(np.round(H + 100), 0, 65535).astype("<u2")
    nrm = np.stack([np.clip(np.round(g * 80), -127, 127) for g in N], -1).astype(np.int8)
    with open(OUT / "horizon.bin", "wb") as f:
        f.write(np.array([NAZ, NR], "<u2").tobytes()); f.write(H16.tobytes()); f.write(nrm.tobytes()); f.write(np.clip(C, 0, 255).astype(np.uint8).tobytes())
    print("horizon", H.min(), H.max(), used, (OUT / "horizon.bin").stat().st_size)


if __name__ == "__main__":
    for job in sys.argv[1:] or ["land", "near", "horizon"]:
        dict(land=land, near=near, horizon=horizon)[job]()
