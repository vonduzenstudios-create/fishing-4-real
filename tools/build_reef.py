#!/usr/bin/env python3
"""Real reef, sand and islands around Lizard Island, for src/content/locations/great-barrier-reef.

  pip install rasterio mgrs pyproj scipy pillow numpy
  python3 tools/build_reef.py

The sea is so clear there that the satellite sees the bed. For each point this looks for the depth, and the mix of white sand and
coral, whose light through that much water comes closest to the measured blue, green and red. Writes the backdrop in
public/assets/locations/great-barrier-reef/ (land as measured, sea bed as it would look without the water) and land.ts next to
the location: depth and coral near the player. The depths are an estimate, not a chart.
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
import build_backdrop as bb

ID, LAT, LON = "great-barrier-reef", -14.68335, 145.44195
# Three passes without a cloud. Their median also takes out boats and foam.
SCENES = [f"sentinel-s2-l2a-cogs/55/L/CD/{p}" for p in ("2022/8/S2A_55LCD_20220819_0_L2A", "2023/7/S2B_55LCD_20230710_0_L2A", "2024/8/S2A_55LCD_20240818_0_L2A")]
EXTENT, NH, NI = 12000, 1200, 2048
NEAR, NN = 640, 128
ROOT = Path(__file__).parent.parent
NAMES = ["B02", "B03", "B04", "B08"]
# Light lost on the way down and up again, per metre of depth, and the reflectance of the two kinds of bed seen from above the water.
LOSS = np.array([0.125, 0.165, 0.72], np.float32)
SAND = np.array([0.205, 0.245, 0.25], np.float32)
CORAL = np.array([0.035, 0.055, 0.05], np.float32)
DEEPEST = 20.0


def bands(extent, n):
    crs, _, _ = bb.grid(LAT, LON, extent, 8)
    t = from_origin(-extent / 2, extent / 2, extent / n, extent / n)

    def read(job):
        s, k = job
        with rasterio.open(f"{bb.S2}/{s}/{k}.tif") as src, WarpedVRT(src, crs=crs, transform=t, width=n, height=n, resampling=Resampling.cubic) as v:
            return v.read(1).astype(np.float32) / 1e4

    with ThreadPoolExecutor(6) as ex:
        a = np.array(list(ex.map(read, [(s, k) for k in NAMES for s in SCENES]))).reshape(4, len(SCENES), n, n)
    return np.median(a, 1)


def bed(rgb, deep):
    """Depth (positive) and share of coral for each point under water."""
    z = np.concatenate([np.arange(0, 6, 0.25), np.arange(6, DEEPEST + 0.1, 0.5)]).astype(np.float32)
    best = np.full(rgb.shape[1:], 1e9, np.float32)
    depth, coral = np.zeros_like(best), np.zeros_like(best)
    for m in np.linspace(0, 1, 11):
        floor = SAND * (1 - m) + CORAL * m
        for d in z:
            see = deep + floor * np.exp(-LOSS * d)
            # Between two answers that fit equally well, take the plainer bed: all sand or all coral.
            err = sum(((rgb[i] - see[i]) / (see[i] + 0.012)) ** 2 for i in range(3)) + 0.02 * m * (1 - m)
            hit = err < best
            best[hit] = err[hit]; depth[hit] = d; coral[hit] = m
    return depth, coral


def resample(a, extent, keep, n):
    k = a.shape[0]
    c = ((np.arange(n) + 0.5) / n * keep - keep / 2 + extent / 2) / extent * k - 0.5
    y, x = np.meshgrid(c, c, indexing="ij")
    return nd.map_coordinates(a, [y, x], order=1, mode="nearest")


def b64(a):
    return base64.b64encode(a.tobytes()).decode()


def main():
    out = ROOT / "public/assets/locations" / ID
    out.mkdir(parents=True, exist_ok=True)
    with ThreadPoolExecutor(2) as ex:
        job = ex.submit(bands, EXTENT, NH)
        dem = bb.elevation(LAT, LON, EXTENT, NH, 14)
        b = job.result()
    cell = EXTENT / NH
    m = nd.median_filter(dem, 7)
    dem = np.clip(np.where(np.abs(dem - m) > 25, m, dem), 0, 400)  # the open data has a few wild points

    dry = b[3] > 0.075 + 0.35 * np.clip(b[1] - 0.14, 0, 1)
    lab, n = nd.label(dry)
    dry &= (nd.sum_labels(np.ones_like(lab), lab, np.arange(n + 1)) * cell**2 > 900)[lab]
    dry = nd.binary_fill_holes(dry)
    sd = (nd.distance_transform_edt(dry) - nd.distance_transform_edt(~dry)) * cell  # positive on land

    # Ripples and haze of the open sea, taken off everywhere.
    open_sea = (sd < -1500)
    deep = np.array([np.median(b[i][open_sea]) for i in range(3)], np.float32)
    rgb = np.array([nd.gaussian_filter(b[i], 0.6) for i in range(3)])
    depth, coral = bed(rgb, deep)
    depth = np.where(rgb[1] - deep[1] < 0.004, DEEPEST, depth)
    depth = nd.gaussian_filter(nd.median_filter(depth, 3), 0.7)
    coral = nd.gaussian_filter(coral, 0.5)
    print("deep", deep, "shallow share", float((depth < 15).mean()))

    # The shore rises evenly out of the water, and the hills of the elevation data take over inland.
    beach = 0.09 * np.clip(sd, 0, 30)
    land = np.maximum(beach, dem * np.clip(sd / 45, 0, 1))
    h = np.where(sd > 0, land, -np.minimum(depth, 0.12 * np.maximum(-sd, 0) + 0.1))
    lo, hi = float(h.min()), float(h.max())
    scale = (hi - lo) / 65535
    ((h - lo) / scale).round().astype("<u2").tofile(out / "height.bin")

    # Colour as reflectance. Under water it is the bed alone, because the game adds the water itself.
    b2 = bands(EXTENT, NI)
    s, c, d = (resample(a, EXTENT, EXTENT, NI) for a in (sd, coral, depth))
    grain = nd.gaussian_filter(np.random.default_rng(4).standard_normal((NI, NI)), 0.8); grain = 1 + 0.16 * grain / grain.std()
    sand, reef = np.array([0.52, 0.48, 0.39]), np.array([0.17, 0.145, 0.085])
    c = np.clip(c * 1.15 - 0.05, 0, 1)[..., None]
    floor = (sand * (1 - c) + reef * c) * (1 + (grain[..., None] - 1) * (0.3 + 0.7 * c))
    # The shore takes the colour of the land behind it, not of the wet edge.
    k = nd.distance_transform_edt(s < 7, return_distances=False, return_indices=True)
    b2 = b2[:, k[0], k[1]]
    ground = np.clip(np.stack([b2[2], b2[1], b2[0]], -1), 0.004, 0.75) * 1.12
    wet = np.clip(0.3 - s / 5, 0, 1)[..., None]
    img = floor * wet + ground * (1 - wet)
    Image.fromarray((np.sqrt(np.clip(img, 0, 1)) * 255).round().astype(np.uint8)).save(out / "satellite.webp", quality=82, method=6)
    meta = dict(lat=LAT, lon=LON, extent=EXTENT, heightSize=NH, scale=scale, offset=lo, waterElevation=0.0, reflectance=True, scenes=[s.rsplit("/", 1)[1] for s in SCENES],
                credit="Contains modified Copernicus Sentinel data 2022-2024. Elevation: Tilezen terrain tiles.")
    (out / "backdrop.json").write_text(json.dumps(meta, indent=2) + "\n")

    near_d = resample(-h, EXTENT, NEAR, NN)
    near_c = resample(coral, EXTENT, NEAR, NN)
    ts = f"""// Made by tools/build_reef.py from Copernicus Sentinel-2 images (2022 to 2024). Do not edit.
/** Square grids around the origin, row 0 = north. `size` in metres, `n` points a side. */
export const DEPTH = {{ size: {NEAR}, n: {NN}, step: 0.1, data: '{b64((np.clip(near_d, 0, 25) * 10).round().astype(np.uint8))}' }};
export const CORAL = {{ size: {NEAR}, n: {NN}, step: 1 / 255, data: '{b64((np.clip(near_c, 0, 1) * 255).round().astype(np.uint8))}' }};
"""
    dst = ROOT / "src/content/locations" / ID
    dst.mkdir(parents=True, exist_ok=True)
    (dst / "land.ts").write_text(ts)
    print("land", float(h.max()), "depth near", float(near_d.min()), float(near_d.max()))


if __name__ == "__main__":
    main()
