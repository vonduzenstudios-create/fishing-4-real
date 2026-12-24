#!/usr/bin/env python3
"""Real shorelines, land and current of the Nile at Aswan, for src/content/locations/nile-aswan.

  pip install rasterio mgrs pyproj scipy pillow numpy
  python3 tools/build_nile.py

Writes the backdrop in public/assets/locations/nile-aswan/ (like build_backdrop.py, but with the river cut into the land and
the sand not blown out) and land.ts next to the location: distance to the shore, height, vegetation and current near the player.
The mean of several satellite passes shows the shore sharper than one pass does.
"""
import base64, json
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import numpy as np, rasterio
from PIL import Image
from rasterio.enums import Resampling
from rasterio.transform import from_origin
from rasterio.vrt import WarpedVRT
from scipy import ndimage as nd
from scipy.sparse import coo_matrix
from scipy.sparse.linalg import spsolve
import build_backdrop as bb

ID, LAT, LON, MONTH, TILE = "nile-aswan", 24.08557, 32.88026, "2023-03", "36QVM"
EXTENT, NH, NI = 10000, 768, 2048
ROOT = Path(__file__).parent.parent


def bands(extent, n, scenes, names):
    crs, _, _ = bb.grid(LAT, LON, extent, 8)
    t = from_origin(-extent / 2, extent / 2, extent / n, extent / n)

    def read(job):
        s, k = job
        with rasterio.open(f"{bb.S2}/{s}/{k}.tif") as src, WarpedVRT(src, crs=crs, transform=t, width=n, height=n, resampling=Resampling.cubic) as v:
            return k, v.read(1).astype(np.float32) / 10000

    out = {k: np.zeros((n, n), np.float32) for k in names}
    with ThreadPoolExecutor(8) as ex:
        for k, a in ex.map(read, [(s, k) for s in scenes for k in names]):
            out[k] += a / len(scenes)
    return out


def shore(b, cell, smallest):
    """Signed distance to the shore in metres, positive in the water. Boats and other specks are left out."""
    water = b["B08"] < 0.1
    for value in (False, True):
        lab, n = nd.label(water == value)
        size = nd.sum_labels(np.ones_like(lab), lab, np.arange(n + 1)) * cell**2
        water[(size < smallest)[lab] & (water == value)] = not value
    lab, _ = nd.label(water)  # the river only, no pools
    water = lab == np.bincount(lab[water]).argmax()
    soft = nd.gaussian_filter(water.astype(np.float32), 5 / cell) > 0.5
    return (nd.distance_transform_edt(soft) - nd.distance_transform_edt(~soft)) * cell


def land(extent, n):
    h = bb.elevation(LAT, LON, extent, n)
    m = nd.median_filter(h, 9)
    return np.where(np.abs(h - m) > 12, m, h)  # the open data has a few wild points


def centre(a, extent, keep, cell):
    """Resample the middle of a square to points at the centres of cells."""
    n, k = a.shape[0], round(keep / cell)
    c = ((np.arange(k) + 0.5) * cell - keep / 2 + extent / 2) / extent * n - 0.5
    y, x = np.meshgrid(c, c, indexing="ij")
    return nd.map_coordinates(nd.gaussian_filter(a, max(cell / (extent / n) / 3, 0.01)), [y, x], order=1, mode="nearest")


def current(sd, cell):
    """Depth-averaged flow without friction: water that finds its way between the islands from south to north."""
    n = sd.shape[0]
    wet = sd > 0
    k = np.where(wet, np.clip(sd, 0, 40) ** 0.6 + 0.3, 0)
    idx = np.arange(n * n).reshape(n, n)
    r, c, v, rhs = [], [], [], np.zeros(n * n)
    diag = np.full(n * n, 1e-9)
    for dy, dx in ((0, 1), (1, 0)):
        a, b = idx[: n - dy, : n - dx].ravel(), idx[dy:, dx:].ravel()
        g = 2 * k.ravel()[a] * k.ravel()[b] / np.maximum(k.ravel()[a] + k.ravel()[b], 1e-9)
        r += [a, b]; c += [b, a]; v += [-g, -g]
        np.add.at(diag, a, g); np.add.at(diag, b, g)
    for row, p in ((-1, 1.0), (0, 0.0)):
        diag[idx[row]] += 1e3; rhs[idx[row]] += 1e3 * p
    m = coo_matrix((np.concatenate(v + [diag]), (np.concatenate(r + [idx.ravel()]), np.concatenate(c + [idx.ravel()]))), shape=(n * n, n * n)).tocsr()
    phi = spsolve(m, rhs).reshape(n, n)
    # Slopes only between wet cells.
    def grad(axis):
        f = np.diff(phi, axis=axis); ok = (np.diff(wet.astype(int), axis=axis) == 0) & np.take(wet, np.arange(n - 1), axis=axis)
        f = np.where(ok, f, 0); pad = [(0, 0), (0, 0)]
        pad[axis] = (1, 0); lo = np.pad(f, pad); w0 = np.pad(ok.astype(float), pad)
        pad[axis] = (0, 1); hi = np.pad(f, pad); w1 = np.pad(ok.astype(float), pad)
        return -(lo + hi) / np.maximum(w0 + w1, 1)
    u, w = grad(1) * wet, grad(0) * wet
    return nd.gaussian_filter(u, 0.7), nd.gaussian_filter(w, 0.7)


def b64(a):
    return base64.b64encode(a.tobytes()).decode()


def main():
    scenes = bb.scenes(TILE, MONTH)[:6]
    out = ROOT / "public/assets/locations" / ID
    out.mkdir(parents=True, exist_ok=True)

    wide = bands(EXTENT, NI, scenes[:2], ["B02", "B03", "B04", "B08"])
    cell = EXTENT / NI
    sd = shore(wide, cell, 400)
    dem = land(EXTENT, NH)
    level = float(np.median(dem[centre(sd, EXTENT, EXTENT, EXTENT / NH) > 40]))
    far = np.maximum(dem - level, 1.5)
    s = centre(sd, EXTENT, EXTENT, EXTENT / NH)
    far = np.where(s > 0, -np.minimum(0.5 + s * 0.12, 6), far * np.clip(0.25 - s / 60, 0, 1) + np.clip(-s * 0.05, 0, 1))
    lo, hi = float(far.min()), float(far.max())
    scale = (hi - lo) / 65535
    ((far - lo) / scale).round().astype("<u2").tofile(out / "height.bin")

    # Reflectance, so that 1.0 in the picture is 0.42: bright sand keeps its colour. The shore takes the colour of the land behind it.
    rgb = np.clip(np.stack([wide["B04"], wide["B03"], wide["B02"]], -1) / 0.42, 0, 1)
    grey = rgb.mean(-1, keepdims=True)
    rgb = np.clip(grey + (rgb - grey) * 1.15, 0, 1)
    near = nd.distance_transform_edt(sd > -12, return_distances=False, return_indices=True)
    rgb = rgb[near[0], near[1]]
    Image.fromarray((rgb * 255).round().astype(np.uint8)).save(out / "satellite.webp", quality=84, method=6)
    meta = dict(lat=LAT, lon=LON, extent=EXTENT, heightSize=NH, scale=scale, offset=lo, waterElevation=0.0, scenes=[x.rsplit("/", 1)[1] for x in scenes],
                credit=f"Contains modified Copernicus Sentinel data {MONTH[:4]}. Elevation: Tilezen terrain tiles.")
    (out / "backdrop.json").write_text(json.dumps(meta, indent=2) + "\n")

    e, n = 1600, 640
    b = bands(e, n, scenes, ["B03", "B04", "B08"])
    fine = shore(b, e / n, 120)
    veg = np.clip((b["B08"] - b["B04"]) / (b["B08"] + b["B04"] + 1e-3) * 2.2 - 0.25, 0, 1)
    sdf = centre(fine, e, 1400, 10)
    h = centre(np.maximum(land(e, 160) - level, 0), e, 1600, 20)
    v = centre(veg, e, 1600, 20)
    u, w = current(centre(fine, e, 1400, 10), 10)
    k = round((1400 - 560) / 2 / 10)
    u, w = u[k:-k, k:-k], w[k:-k, k:-k]
    top = np.percentile(np.hypot(u, w), 99)
    ts = f'''// Made by tools/build_nile.py from Copernicus Sentinel-2 images ({MONTH[:4]}) and Tilezen elevation. Do not edit.
/** Square grids around the origin, row 0 = north. `size` in metres, `n` points a side. */
export const SHORE = {{ size: 1400, n: {sdf.shape[0]}, step: 0.5, data: '{b64(np.clip(np.round(sdf / 0.5), -127, 127).astype(np.int8))}' }};
export const LAND = {{ size: 1600, n: {h.shape[0]}, step: 0.5, data: '{b64(np.clip(np.round(h / 0.5), 0, 255).astype(np.uint8))}' }};
export const GREEN = {{ size: 1600, n: {v.shape[0]}, step: 1 / 255, data: '{b64(np.round(v * 255).astype(np.uint8))}' }};
export const EAST = {{ size: 560, n: {u.shape[0]}, step: 1 / 100, data: '{b64(np.clip(np.round(u / top * 100), -127, 127).astype(np.int8))}' }};
export const SOUTH = {{ size: 560, n: {w.shape[0]}, step: 1 / 100, data: '{b64(np.clip(np.round(w / top * 100), -127, 127).astype(np.int8))}' }};
'''
    d = ROOT / "src/content/locations" / ID
    d.mkdir(parents=True, exist_ok=True)
    (d / "land.ts").write_text(ts)
    print(json.dumps(meta), "river level", level, "highest", hi, "land.ts", len(ts))


if __name__ == "__main__":
    main()
