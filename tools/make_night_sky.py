#!/usr/bin/env python3
"""
Pack the bright stars and the face of the moon for render/nightSky.ts.
  python3 tools/make_night_sky.py bsc5-short.json moon_1024.jpg
Stars: https://github.com/brettonw/YaleBrightStarCatalog (MIT). Moon: examples/textures/planets/moon_1024.jpg of three.js (MIT).
Each star takes 8 bytes: its direction (3 x int16; x to the spring point, z to the celestial pole), its magnitude and its colour temperature.
"""
import json, math, re, struct, sys
from PIL import Image

out = 'public/assets/sky/'
rows = []
for s in json.load(open(sys.argv[1], encoding='utf-8')):
    if 'RA' not in s or 'V' not in s or float(s['V']) > 6.6:
        continue
    h, m, sec = (float(x) for x in re.findall(r'[\d.]+', s['RA']))
    d, dm, ds = (float(x) for x in re.findall(r'[\d.]+', s['Dec']))
    ra = math.radians((h + m / 60 + sec / 3600) * 15)
    dec = math.radians(d + dm / 60 + ds / 3600) * (-1 if s['Dec'].strip()[0] in '-\u2212' else 1)
    rows.append((float(s['V']), math.cos(dec) * math.cos(ra), math.cos(dec) * math.sin(ra), math.sin(dec), float(s.get('K', 6500))))
rows.sort()
with open(out + 'stars.bin', 'wb') as f:
    for v, x, y, z, k in rows:
        f.write(struct.pack('<hhhBB', *(round(c * 32767) for c in (x, y, z)), round((v + 2) * 28), max(0, min(255, round((k - 2000) / 80)))))
print(len(rows), 'stars, the brightest', rows[0])
Image.open(sys.argv[2]).convert('L').resize((512, 256), Image.LANCZOS).save(out + 'moon.webp', quality=82)
