#!/usr/bin/env python3
"""Real shorelines and trees of a bayou in Buffalo Cove, Atchafalaya Basin, for src/content/locations/atchafalaya-bayou.

  pip install rasterio mgrs pyproj scipy pillow numpy
  python3 tools/build_bayou.py

Writes the backdrop in public/assets/locations/atchafalaya-bayou/ and land.ts next to the location: distance to the shore, and
how much of the forest is cypress. In the middle of November cypress has turned red, and the hardwoods are still green.
The land is as flat as the water, so its height is made here from the distance to the shore.
"""
import json
from pathlib import Path
import numpy as np
from PIL import Image
from scipy import ndimage as nd
import build_backdrop as bb
import build_nile as river

ID, LAT, LON, MONTH, TILE = "atchafalaya-bayou", 30.01997, -91.5458, "2022-11", "15RXP"
EXTENT, NH, NI = 8000, 384, 1024
ROOT = Path(__file__).parent.parent
river.LAT, river.LON = LAT, LON  # its functions read the place from there


def shore(b, cell):
    """Signed distance to the shore of the bayou in metres, positive in the water."""
    ndwi = (b["B03"] - b["B08"]) / (b["B03"] + b["B08"] + 1e-3)
    lab, _ = nd.label(ndwi > 0.02)
    n = lab.shape[0]
    d = nd.distance_transform_edt(lab == 0, return_distances=False, return_indices=True)
    water = nd.binary_fill_holes(lab == lab[d[0][n // 2, n // 2], d[1][n // 2, n // 2]])  # the water next to the origin, without specks
    soft = nd.gaussian_filter(water.astype(np.float32), 5 / cell) > 0.5
    return (nd.distance_transform_edt(soft) - nd.distance_transform_edt(~soft)) * cell


def main():
    scenes = bb.scenes(TILE, MONTH)[:2]
    out = ROOT / "public/assets/locations" / ID
    out.mkdir(parents=True, exist_ok=True)
    wide = river.bands(EXTENT, NI, scenes[:1], ["B02", "B03", "B04", "B08"])
    s = river.centre(shore(wide, EXTENT / NI), EXTENT, EXTENT, EXTENT / NH)
    far = np.where(s > 0, -np.minimum(0.4 + s * 0.06, 3), np.minimum(0.25 - s * 0.01, 0.9))
    lo, hi = float(far.min()), float(far.max())
    scale = (hi - lo) / 65535
    ((far - lo) / scale).round().astype("<u2").tofile(out / "height.bin")
    rgb = np.clip(np.stack([wide["B04"], wide["B03"], wide["B02"]], -1) / 0.36, 0, 1)
    Image.fromarray((rgb * 255).round().astype(np.uint8)).save(out / "satellite.webp", quality=82, method=6)
    meta = dict(lat=LAT, lon=LON, extent=EXTENT, heightSize=NH, scale=scale, offset=lo, waterElevation=0.0, scenes=[x.rsplit("/", 1)[1] for x in scenes],
                credit=f"Contains modified Copernicus Sentinel data {MONTH[:4]}.")
    (out / "backdrop.json").write_text(json.dumps(meta, indent=2) + "\n")

    e, n = 1800, 720
    b = river.bands(e, n, scenes[:1], ["B03", "B04", "B08"])
    sdf = river.centre(shore(b, e / n), e, 1600, 10)
    red = (b["B04"] - b["B03"]) / (b["B04"] + b["B03"] + 1e-3)
    rust = river.centre(np.clip((red + 0.12) / 0.3, 0, 1), e, 1600, 20)
    ts = f'''// Made by tools/build_bayou.py from a Copernicus Sentinel-2 image ({MONTH[:4]}). Do not edit.
/** Square grids around the origin, row 0 = north. `size` in metres, `n` points a side. */
export const SHORE = {{ size: 1600, n: {sdf.shape[0]}, step: 1, data: '{river.b64(np.clip(np.round(sdf), -127, 127).astype(np.int8))}' }};
export const CYPRESS = {{ size: 1600, n: {rust.shape[0]}, step: 1 / 255, data: '{river.b64(np.round(rust * 255).astype(np.uint8))}' }};
'''
    d = ROOT / "src/content/locations" / ID
    d.mkdir(parents=True, exist_ok=True)
    (d / "land.ts").write_text(ts)
    print(json.dumps(meta), "land.ts", len(ts), "distance to the shore at the origin", sdf[80, 80])
    view = np.stack([rust.repeat(2, 0).repeat(2, 1) * 255, np.clip(sdf * 2 + 128, 0, 255), (sdf > 0) * 255.0], -1).astype(np.uint8)
    (ROOT / "shots").mkdir(exist_ok=True)
    Image.fromarray(view).resize((960, 960), Image.NEAREST).save(ROOT / "shots/bayou-land.png")


if __name__ == "__main__":
    main()
