#!/usr/bin/env python3
"""Real mountains, forest colour and shoreline of Milford Sound, for src/content/locations/milford-sound.

  pip install rasterio mgrs pyproj scipy pillow numpy
  python3 tools/build_fiordland.py

Writes the backdrop in public/assets/locations/milford-sound/ and land.ts next to the location. It differs from
build_backdrop.py in three ways. The walls here are too steep for the usual open elevation, which also has a hole in the
inner sound, so this reads the 30 m Copernicus model. Cliffs shade each other and catch cloud, so the colour is the middle of
several days, each with its own light taken out. And the sea is cut into the land along the shore that the satellite sees.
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

ID, LAT, LON = "milford-sound", -44.67007, 167.92358
EXTENT, NH, NI = 24000, 1024, 2048
SCENES = [f"sentinel-s2-l2a-cogs/58/G/GR/{s}" for s in (
    "2021/1/S2B_58GGR_20210111_1_L2A", "2023/3/S2B_58GGR_20230322_0_L2A", "2023/2/S2B_58GGR_20230223_0_L2A",
    "2023/2/S2B_58GGR_20230210_0_L2A", "2023/12/S2B_58GGR_20231217_0_L2A")]
DEM = "https://copernicus-dem-30m.s3.amazonaws.com/Copernicus_DSM_COG_10_{0}_00_DEM/Copernicus_DSM_COG_10_{0}_00_DEM.tif"
ROOT = Path(__file__).parent.parent


def read(url, extent, n):
    crs, _, _ = bb.grid(LAT, LON, extent, 8)
    t = from_origin(-extent / 2, extent / 2, extent / n, extent / n)
    with rasterio.open(url) as src, WarpedVRT(src, crs=crs, transform=t, width=n, height=n, resampling=Resampling.cubic) as v:
        return v.read(1).astype(np.float32)


def shore(water, cell, smallest, soft):
    """Signed distance to the shore in metres, positive in the sound. Boats, jetties and pools are left out."""
    for value in (False, True):
        lab, n = nd.label(water == value)
        size = nd.sum_labels(np.ones_like(lab), lab, np.arange(n + 1)) * cell**2
        water[(size < smallest)[lab] & (water == value)] = not value
    lab, _ = nd.label(water)
    water = nd.gaussian_filter((lab == np.bincount(lab[water]).argmax()).astype(np.float32), soft / cell) > 0.5
    return (nd.distance_transform_edt(water) - nd.distance_transform_edt(~water)) * cell


def resize(a, n):
    k = (np.arange(n) + 0.5) / n * a.shape[0] - 0.5
    return nd.map_coordinates(a, np.meshgrid(k, k, indexing="ij"), order=1, mode="nearest")


def colour(h):
    """Reflectance without the light of the day, cloud or shadow."""
    def one(s):
        name = s.rsplit("/", 1)[1]
        p = json.loads(bb.get(f"{bb.S2}/{s}/{name}.json"))["properties"]
        offset = 0 if p.get("earthsearch:boa_offset_applied", True) else 0.1
        with ThreadPoolExecutor(4) as ex:
            r, g, b, i = ex.map(lambda k: read(f"{bb.S2}/{s}/{k}.tif", EXTENT, NI) / 1e4 - offset, ("B04", "B03", "B02", "B08"))
        light = resize(bb.shade(h, EXTENT / h.shape[0], p["view:sun_azimuth"], p["view:sun_elevation"]), NI)
        rgb = np.stack([r, g, b], -1)
        dark = np.clip((0.42 - light) / 0.2, 0, 1)[..., None]
        # What little light is left in shadow is blue from the sky.
        rgb = rgb * (1 - dark) + rgb * np.array([1.25, 1.0, 0.62]) * dark
        return np.maximum(rgb, 0) / np.maximum(light, 0.22)[..., None], light, i

    with ThreadPoolExecutor(3) as ex:
        got = list(ex.map(one, SCENES))
    rgb, light, nir = (np.stack([g[k] for g in got]) for k in range(3))
    # Cloud is bright and shadow is uncertain, so take the darker half of the days that had light.
    none = rgb.max(-1) < 0.002
    lum = rgb.mean(-1) + np.where(light < 0.35, 0.25, 0) + none * 9
    order = np.argsort(lum, 0)
    a, b = (np.take_along_axis(rgb, order[k][None, ..., None], 0)[0] for k in (1, 2))
    pic = 0.5 * (a + b)
    # Walls that no day lit: how green they are still shows, so paint them with the forest and the rock from around the sound.
    green = np.median((nir - rgb[..., 0] * np.maximum(light, 0.22)) / (nir + rgb[..., 0] * np.maximum(light, 0.22) + 1e-3), 0)
    lit = np.sort(light, 0)[-2]
    trees = (green > 0.75) & (lit > 0.7)
    forest, rock = np.median(pic[trees], 0), np.array([0.092, 0.088, 0.078])
    veg = np.where(none.all(0), 1, np.clip((nd.gaussian_filter(green, 1) - 0.25) / 0.35, 0, 1))[..., None]
    grey = np.minimum(pic, 0.5).mean(-1)
    detail = np.clip(grey / (nd.gaussian_filter(grey, 12) + 1e-3), 0.55, 1.6)[..., None]
    k = nd.gaussian_filter(np.clip((0.62 - nd.minimum_filter(lit, 5)) / 0.2, 0, 1), 1.5)[..., None]
    k = np.maximum(k, nd.gaussian_filter(none.all(0).astype(np.float32), 2)[..., None])
    print("forest colour", forest)
    return pic * (1 - k) + (forest * veg + rock * (1 - veg)) * detail * k, nir


def main():
    out = ROOT / "public/assets/locations" / ID
    out.mkdir(parents=True, exist_ok=True)
    with ThreadPoolExecutor(2) as ex:
        dem = np.maximum(*ex.map(lambda q: read(DEM.format(q), EXTENT, NH), ("S45_00_E167", "S45_00_E168")))
    rgb, nir = colour(dem)

    level = resize(dem, NI)
    sd = shore((np.median(nir, 0) < 0.07) & (level < 12), EXTENT / NI, 60000, 14)
    s = resize(sd, NH)
    # The model stands on the tree tops. On the flat delta that would be a step, so take the trees off it.
    land = np.maximum(dem - 16 * np.clip((60 - dem) / 40, 0, 1), 1.2) * np.clip(0.2 - s / 45, 0, 1) + np.clip(-s * 0.04, 0, 0.8)
    # Bowen Falls drops from a hanging valley 540 m from the player. At 30 m the model turns that cliff into a slope, so stand it up again.
    c = (np.arange(NH) + 0.5) / NH * EXTENT - EXTENT / 2
    x, z = np.meshgrid(c, c)
    cliff = np.exp(-(np.maximum(np.hypot(x - 150, z + 545) - 60, 0) / 45) ** 2)
    land += cliff * (np.where(land < 132, 132 * np.clip(land / 132, 0, 1) ** 4 + 0.6, land) - land)
    far = np.where(s > 0, -np.minimum(0.5 + s * 0.5, 40), land)
    lo, hi = float(far.min()), float(far.max())
    scale = (hi - lo) / 65535
    ((far - lo) / scale).round().astype("<u2").tofile(out / "height.bin")

    # The game takes 1.0 in the picture as 0.36. The shore takes the colour of the land behind it.
    near = nd.distance_transform_edt(sd > -34, return_distances=False, return_indices=True)
    pic = np.clip(rgb[near[0], near[1]] / 0.36, 0, 1)
    Image.fromarray((pic * 255).round().astype(np.uint8)).save(out / "satellite.webp", quality=88, method=6)
    meta = dict(lat=LAT, lon=LON, extent=EXTENT, heightSize=NH, scale=scale, offset=lo, waterElevation=0.0, scenes=[x.rsplit("/", 1)[1] for x in SCENES],
                credit="Contains modified Copernicus Sentinel data 2021-2023. Elevation: Copernicus DEM GLO-30, © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018, provided under COPERNICUS by the European Union and ESA.")
    (out / "backdrop.json").write_text(json.dumps(meta, indent=2, ensure_ascii=False) + "\n")

    e, n = 1600, 640
    with ThreadPoolExecutor(3) as ex:
        b8 = np.median(list(ex.map(lambda q: read(f"{bb.S2}/{q}/B08.tif", e, n) / 1e4, SCENES[:3])), 0)
    fine = shore(b8 < 0.075, e / n, 900, 7)
    k = 120
    c = ((np.arange(k) + 0.5) * 10 - 600 + e / 2) / e * n - 0.5
    grid = nd.map_coordinates(nd.gaussian_filter(fine, 1.2), np.meshgrid(c, c, indexing="ij"), order=1)
    data = base64.b64encode(np.clip(np.round(grid / 0.75), -127, 127).astype(np.int8).tobytes()).decode()
    d = ROOT / "src/content/locations" / ID
    d.mkdir(parents=True, exist_ok=True)
    (d / "land.ts").write_text(f"""// Made by tools/build_fiordland.py from Copernicus Sentinel-2 images (2021-2023). Do not edit.
/** Metres from the shore, positive in the water. A square grid around the origin, row 0 = north. `size` in metres, `n` points a side. */
export const SHORE = {{ size: 1200, n: {k}, step: 0.75, data: '{data}' }};
""")
    print("highest", hi, "lowest", lo, (out / "satellite.webp").stat().st_size)


if __name__ == "__main__":
    main()
