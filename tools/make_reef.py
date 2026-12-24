#!/usr/bin/env python3
"""Draw the ground textures of a coral reef: rippled white sand, coral rubble, living coral seen from above, and reef rock.
All of them tile, and nothing in them comes from a photograph.

Usage: python3 tools/make_reef.py [sand|rubble|garden|rock ...]        (pip install numpy scipy pillow)
"""
import sys
from concurrent.futures import ProcessPoolExecutor
import numpy as np
from scipy.ndimage import map_coordinates
from scipy.spatial import cKDTree
from make_snow_ice import N, blur, noise, normal_map, save, warp

Y, X = np.mgrid[0:N, 0:N].astype(np.float32)
step = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
rgb = lambda s: (np.array([int(s[i:i + 2], 16) for i in (1, 3, 5)]) / 255) ** 1.0


def sand():
    m = 2.6
    # Ripples that fork and fade, as a slow swell leaves them.
    phase = 2 * np.pi * (Y / N * 24 + X / N * 3) + 2.9 * noise(1, 7, 1.4, seed=1)
    crest = (0.5 + 0.5 * np.sin(phase)) ** 1.5
    h = 0.012 * blur(crest, 2) * (0.75 + 0.2 * np.clip(noise(1, 5, seed=2), -1.5, 1.5)) + 0.004 * noise(2, 14, 1.2, seed=3) + 0.0009 * noise(60, 300, 0.2, seed=4)
    r = np.random.default_rng(5)
    grain = noise(200, 512, 0, seed=6)
    t = 0.86 + 0.03 * (blur(crest, 3) - 0.5) + 0.014 * noise(2, 12, seed=7) + 0.028 * grain
    c = np.stack([t, t * 0.965, t * 0.885], -1)
    # Bits of shell, coral and dark weed collect in the troughs.
    p = r.uniform(0, N, (2600, 2)); size = r.uniform(0.8, 3.4, 2600) * (r.uniform(0, 1, 2600) ** 1.5 + 0.35)
    keep = crest[p[:, 1].astype(int), p[:, 0].astype(int)] < 0.45
    d, i = cKDTree(p[keep], boxsize=N).query(np.stack([X, Y], -1), distance_upper_bound=5, workers=1)
    i = np.where(np.isfinite(d), i, 0); on = np.clip((size[keep][i] - d) + 0.5, 0, 1) * np.isfinite(d)
    pal = np.array([rgb(s) for s in ("#f4efe2", "#d8c9ae", "#8a7a63", "#b59b94", "#e9dfcf", "#6e6a58")])[r.integers(0, 6, keep.sum())]
    c = c * (1 - on[..., None]) + pal[i] * on[..., None]
    h = h + 0.0022 * on
    save("reef-sand", c, normal_map(h, m), np.clip(0.93 + 0.1 * (crest - 0.5), 0, 1), np.full((N, N), 0.9))


def stamp(canvas, height, x, y, R, col, hgt, alpha):
    """Put a square patch on the tile where it stands higher than what is there."""
    k = col.shape[0]; ii = (np.arange(k) + int(x) - k // 2) % N; jj = (np.arange(k) + int(y) - k // 2) % N
    g = np.ix_(jj, ii); win = (alpha > 0.5) & (hgt > height[g])
    a = canvas[g]; a[win] = col[win]; canvas[g] = a
    b = height[g]; b[win] = hgt[win]; height[g] = b


def rubble():
    m, r = 2.2, np.random.default_rng(11)
    c = np.ones((N, N, 3)) * np.array([0.72, 0.68, 0.58]) * (1 + 0.05 * noise(2, 200, 0.5, seed=12))[..., None]
    h = 0.004 * noise(2, 30, 1, seed=13)
    pal = [rgb(s) for s in ("#b9ad95", "#a3987f", "#8d8169", "#c9bfa9", "#9c8a86", "#7d765c", "#ab8f93", "#d6cfbd")]
    for q in range(5200):
        L, w, a = r.uniform(8, 34) * (1.5 if r.random() < 0.08 else 1), r.uniform(2.2, 5.2), r.uniform(0, np.pi)
        k = int(L + 2 * w + 4); v, u = np.mgrid[0:k, 0:k] - k / 2.0
        s, t = u * np.cos(a) + v * np.sin(a), -u * np.sin(a) + v * np.cos(a)
        t = t + 0.035 * L * np.sin(s / L * 5 + q)
        d = np.hypot(np.maximum(np.abs(s) - L / 2, 0), t) / (w * (1 + 0.25 * np.sin(s * 0.8 + q)))
        z = np.sqrt(np.clip(1 - d * d, 0, 1)); lift = r.uniform(0, 0.012)
        tone = pal[r.integers(0, len(pal))] * r.uniform(0.75, 1.12)
        x, y = r.uniform(0, N, 2)
        stamp(c, h, x, y, L, tone * (0.72 + 0.3 * z[..., None]) * (1 + 0.09 * r.standard_normal((k, k, 1))), h[int(y) % N, int(x) % N] * 0.35 + z * w * m / N * 0.9 + lift * 0.4, (d < 1).astype(float))
    algae = step(0.2, 1.4, noise(2, 20, 0.8, seed=14))[..., None]
    c = c * (1 - 0.16 * algae * np.array([0.9, 0.55, 1.0]))
    cav = np.clip((h - blur(h, 9)) / 0.005, -1, 1)
    save("coral-rubble", c * (0.84 + 0.18 * cav)[..., None], normal_map(blur(h, 0.7), m), np.clip(0.78 + 0.25 * cav, 0.2, 1), np.full((N, N), 0.88))


# Living coral is mostly brown and olive, from the algae in it. Tips and rims that grow fast are pale.
LIVE = [("#8a6c3c", "#e6d3a0"), ("#6f6232", "#c9c07a"), ("#9a7742", "#f0dcae"), ("#5e6a3a", "#b7c878"), ("#7a5a4a", "#d9b7a4"), ("#6b5a6a", "#c4b0c8"), ("#8a6458", "#e6c4b2"),
        ("#566a50", "#b2cfa4"), ("#a58a4e", "#f4e6b4"), ("#5f6470", "#b4bcd6"), ("#7d6a3e", "#dcc890"), ("#86683e", "#e2cc98"), ("#84763f", "#ddd08a"), ("#6a4e34", "#c9a878")]


def garden():
    m, r = 3.4, np.random.default_rng(21)
    base = noise(3, 60, 0.9, seed=22)
    c = np.stack([0.33 + 0.05 * base, 0.27 + 0.045 * base, 0.215 + 0.035 * base], -1)
    c = c * (1 + 0.12 * noise(40, 300, 0.3, seed=23))[..., None]
    h = 0.02 * base * 0.4 - 0.05
    maze = noise(62, 92, 0, seed=24); fine = noise(120, 360, 0.2, seed=25); knob = noise(14, 34, 0.4, seed=26)
    todo = sorted(np.concatenate([r.uniform(60, 135, 34), r.uniform(26, 60, 190), r.uniform(10, 26, 520)]), reverse=True)
    for q, R in enumerate(todo):
        k = int(2.5 * R) // 2 * 2; v, u = (np.mgrid[0:k, 0:k] - k / 2.0) / R
        a = np.arctan2(v, u); ph = r.uniform(0, 6.28, 4)
        d = np.hypot(u, v) / (1 + 0.13 * np.sin(2 * a + ph[0]) + 0.08 * np.sin(3 * a + ph[1]) + 0.05 * np.sin(5 * a + ph[2]) + 0.03 * np.sin(9 * a + ph[3]))
        x, y = r.uniform(0, N, 2); jj = (np.arange(k) + int(x)) % N; g = np.ix_((np.arange(k) + int(y)) % N, jj)
        low, high = (rgb(s) for s in LIVE[r.integers(0, len(LIVE))]); tone = r.uniform(0.78, 1.15)
        dome = np.sqrt(np.clip(1 - d * d, 0, 1)); Rm = R * m / N; kind = r.random()
        if kind < 0.42:  # branching: a thicket of fingers with pale tips
            s = r.uniform(5.5, 9.5); cnt = max(4, int(np.pi * R * R * 1.3 / (s * s * 0.8))); p = r.uniform(-1.12, 1.12, (cnt, 2))
            dist, near = cKDTree(p).query(np.stack([u, v], -1), k=1); t = np.clip(1 - dist * R / s, 0, 1)
            lift = r.uniform(0.55, 1, cnt)[near]
            z = Rm * (0.42 * dome + 0.1) + 0.03 * t * lift; mixc = step(0.55, 0.95, t * lift)
            shade = 0.42 + 0.6 * step(0.0, 0.6, t)
        elif kind < 0.62:  # table: a flat plate with a pale rim and small upright fingers in rings
            s = 4.2; ring = 0.5 + 0.5 * np.sin(a * int(R / 3.2) + 3 * knob[g]); t = 0.5 + 0.5 * np.sin(d * R / s * 3.1 + ring * 2)
            z = np.full_like(d, 0.45 * Rm + 0.035) + 0.05 * Rm * d + 0.006 * t * ring; mixc = step(0.86, 0.98, d) * 0.9 + 0.35 * t * ring; shade = 0.72 + 0.28 * t
        elif kind < 0.84:  # brain and other round heads
            gr = step(0.0, 0.55, np.abs(maze[g])); z = Rm * 0.62 * dome + 0.007 * gr; mixc = 0.65 * gr; shade = (0.6 + 0.4 * gr) * (0.62 + 0.4 * dome)
        else:  # lumpy crusts
            z = Rm * 0.3 * dome + 0.014 * np.clip(knob[g], -1, 2); mixc = 0.5 * step(0.2, 1.8, knob[g] + 0.4 * fine[g]); shade = 0.75 + 0.12 * knob[g]
        mixc = np.clip(mixc, 0, 1)[..., None]
        col = (low * (1 - mixc) + high * mixc) * tone * np.clip(shade, 0.25, 1.15)[..., None] * (1 + 0.05 * fine[g])[..., None]
        stamp(c, h, x + k // 2, y + k // 2, R, col, z + r.uniform(-0.02, 0.02), (d < 1).astype(float))
    grey = c.mean(-1, keepdims=True); c = grey + (c - grey) * 0.82
    cav = np.clip((h - blur(h, 16)) / 0.035, -1.2, 0.8)
    save("coral-garden", np.clip(c * (0.9 + 0.26 * cav)[..., None], 0, 1), normal_map(blur(h, 1.0) * 0.8, m), np.clip(0.8 + 0.4 * cav, 0.15, 1), np.full((N, N), 0.86))


def rock():
    m = 2.8
    h = 0.03 * noise(2, 40, 1.0, seed=31) - 0.02 * np.clip(noise(8, 40, 0.5, seed=32) - 0.9, 0, 2) + 0.004 * noise(40, 220, 0.5, seed=33)
    a, b, p = noise(2, 16, 0.8, seed=34), noise(4, 40, 0.7, seed=35), noise(3, 26, 0.8, seed=36)
    c = np.ones((N, N, 3)) * np.array([0.47, 0.41, 0.32])
    for w, col in ((step(0.1, 1.2, a), (0.36, 0.36, 0.2)), (step(0.7, 1.3, b), (0.60, 0.42, 0.45)), (step(0.9, 1.6, p), (0.66, 0.62, 0.52)), (step(1.0, 1.7, -b), (0.30, 0.22, 0.16))):
        c = c * (1 - 0.8 * w[..., None]) + np.array(col) * 0.8 * w[..., None]
    cav = np.clip((h - blur(h, 12)) / 0.012, -1.2, 1)
    save("reef-rock", np.clip(c * (0.86 + 0.24 * cav + 0.06 * noise(100, 400, 0.2, seed=37))[..., None], 0, 1), normal_map(h, m), np.clip(0.8 + 0.3 * cav, 0.2, 1), np.full((N, N), 0.9))


if __name__ == "__main__":
    jobs = dict(sand=sand, rubble=rubble, garden=garden, rock=rock)
    with ProcessPoolExecutor(4) as ex:
        for f in [ex.submit(jobs[k]) for k in (sys.argv[1:] or jobs)]:
            f.result()
