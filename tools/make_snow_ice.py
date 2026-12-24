#!/usr/bin/env python3
"""Draw the winter ground textures: wind-packed snow, soft snow and clear lake ice. All of them tile.

Usage: python3 tools/make_snow_ice.py        (pip install numpy scipy pillow)

lake-ice/color.webp is not a colour. It holds cracks (red), trapped bubbles (green) and frost on the surface (blue). The
terrain shader looks at the first two at several depths, which gives the ice its thickness.
"""
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter, map_coordinates

N = 1024
OUT = Path(__file__).parent.parent / "public/assets/textures"
rng = np.random.default_rng(7)
fx = np.fft.fftfreq(N)[None, :] * N
fy = np.fft.fftfreq(N)[:, None] * N


def noise(lo, hi, slope=1.0, stretch=1.0, seed=None):
    """Periodic noise with waves between lo and hi per tile. stretch > 1 draws it out along v (north to south)."""
    r = np.random.default_rng(seed) if seed is not None else rng
    k = np.hypot(fx, fy * stretch)
    amp = np.where((k >= lo) & (k <= hi), 1 / np.maximum(k, 1) ** (slope + 0.5), 0)
    a = np.fft.ifft2(np.fft.fft2(r.standard_normal((N, N))) * amp).real
    return a / a.std()


def blur(a, s):
    return gaussian_filter(a, s, mode="wrap")


def warp(a, dx, dy):
    j, i = np.mgrid[0:N, 0:N].astype(float)
    return map_coordinates(a, [j + dy, i + dx], order=1, mode="grid-wrap")


def normal_map(h, metres):
    """h in metres over a tile of the given size."""
    c = metres / N
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / (2 * c)
    dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) / (2 * c)
    n = np.stack([-dx, dy, np.ones_like(h)], -1)
    return n / np.linalg.norm(n, axis=-1, keepdims=True)


def save(name, color, normal, ao, rough):
    d = OUT / name
    d.mkdir(parents=True, exist_ok=True)
    img = lambda a: Image.fromarray((np.clip(a, 0, 1) * 255).round().astype(np.uint8))
    img(color).save(d / "color.webp", quality=84, method=5)
    img(normal * 0.5 + 0.5).save(d / "normal.webp", quality=90, method=5)
    img(np.stack([ao, rough, np.zeros_like(ao)], -1)).save(d / "arm.webp", quality=80, method=5)


def snow(name, metres, h, grain, tone):
    cavity = np.clip((h - blur(h, 14)) / 0.006, -1, 1)
    t = 0.93 + 0.018 * tone + 0.02 * cavity + 0.012 * noise(150, 500, 0)
    color = np.stack([t * 0.995, t, t * 1.006], -1)
    save(name, color, normal_map(h + grain, metres), np.clip(0.95 + 0.12 * cavity, 0, 1), np.clip(0.82 + 0.05 * tone, 0, 1))


def wind_snow():
    m = 3.4
    # Sastrugi: long tongues with a steep side to the wind and a smooth tail.
    base = warp(noise(2, 14, 1.0, 2.6), 26 * noise(1, 4), 14 * noise(1, 4))
    ridge = np.tanh(base * 1.4)
    steep = np.clip(ridge - np.roll(blur(ridge, 5), 16, 0), -0.4, 1)
    ripples = np.sin(2 * np.pi * (np.mgrid[0:N, 0:N][0] / N * 26) + 2.4 * noise(2, 9, 1.2)) * np.clip(noise(1, 5) * 0.6 + 0.3, 0, 1)
    h = 0.011 * ridge + 0.009 * blur(steep, 1.5) + 0.0022 * blur(ripples, 2) + 0.0016 * noise(20, 120, 0.8)
    snow("snow-wind", m, h, 0.00035 * noise(200, 512, 0), noise(1, 8))


def soft_snow():
    h = 0.016 * noise(1, 10, 1.4) + 0.0035 * noise(10, 60, 1.0) + 0.0007 * noise(60, 260, 0.4)
    # Dimples where lumps fell from the trees.
    pits = np.zeros((N, N))
    for _ in range(46):
        x, y, r, a = rng.uniform(0, N), rng.uniform(0, N), rng.uniform(4, 16), rng.uniform(0.2, 1)
        d = np.hypot((np.arange(N)[None] - x + N / 2) % N - N / 2, (np.arange(N)[:, None] - y + N / 2) % N - N / 2) / r
        pits += a * (-np.exp(-d * d) + 0.45 * np.exp(-((d - 1.5) ** 2) * 4))
    snow("snow-soft", 2.6, h + 0.006 * pits, 0.0003 * noise(200, 512, 0), noise(1, 6))


def ice():
    k = 2
    M = N * k
    img = Image.new("L", (M, M))
    d = ImageDraw.Draw(img)

    def line(pts, w, v):
        for ox in (-M, 0, M):
            for oy in (-M, 0, M):
                q = [(x + ox, y + oy) for x, y in pts]
                if max(p[0] for p in q) > 0 and min(p[0] for p in q) < M and max(p[1] for p in q) > 0 and min(p[1] for p in q) < M:
                    d.line(q, fill=int(v), width=max(1, int(w)))

    def crack(x, y, a, length, w, v, depth=0):
        pts, bend = [(x, y)], rng.normal(0, 0.0012)
        for i in range(int(length / 9)):
            bend = bend * 0.96 + rng.normal(0, 0.004)
            a += bend + rng.normal(0, 0.035)
            x += 9 * np.cos(a); y += 9 * np.sin(a)
            pts.append((x, y))
            if depth < 3 and rng.random() < 0.012:
                crack(x, y, a + rng.choice([-1, 1]) * rng.uniform(0.5, 1.3), length * rng.uniform(0.15, 0.5), w * 0.6, v * 0.8, depth + 1)
        line(pts, w, v)

    for _ in range(5):
        crack(rng.uniform(0, M), rng.uniform(0, M), rng.uniform(0, 6.3), rng.uniform(1800, 4200), 5, 250)
    for _ in range(16):
        crack(rng.uniform(0, M), rng.uniform(0, M), rng.uniform(0, 6.3), rng.uniform(200, 1100), 2, rng.uniform(110, 200))
    lines = np.asarray(img.resize((N, N), Image.LANCZOS), float) / 255
    # A crack is a sheet of tiny feathers: bright at the line, with a faint veil on one side.
    veil = blur(lines, 9) * 2.4 * np.clip(0.5 + 0.6 * noise(3, 40, 0.6), 0, 1.2)
    cracks = np.clip(lines * (0.75 + 0.3 * noise(20, 200, 0.4)) + 0.5 * veil, 0, 1)

    bubbles = np.zeros((N, N))
    ii, jj = np.arange(N)[None], np.arange(N)[:, None]
    for _ in range(15):
        cx, cy, spread = rng.uniform(0, N), rng.uniform(0, N), rng.uniform(15, 80)
        for _ in range(rng.integers(4, 26)):
            x, y, r = cx + rng.normal(0, spread), cy + rng.normal(0, spread), rng.lognormal(0.95, 0.65)
            q = np.hypot((ii - x + N / 2) % N - N / 2, (jj - y + N / 2) % N - N / 2) / min(r, 22)
            bubbles = np.maximum(bubbles, np.clip((1.05 - q) * 6, 0, 1) * (0.55 + 0.45 * np.clip(q, 0, 1) ** 2) * rng.uniform(0.6, 1))
    for _ in range(420): # fine ones everywhere
        x, y = rng.integers(0, N, 2)
        bubbles[y, x] = max(bubbles[y, x], 0.9)
    bubbles = np.clip(blur(bubbles, 0.7) * 1.15, 0, 1)

    frost = np.clip(0.32 * noise(2, 60, 1.1, 1.7) - 0.3 + 0.07 * noise(60, 300, 0.4), 0, 0.75)
    scratch = Image.new("L", (N, N))
    s = ImageDraw.Draw(scratch)
    for _ in range(170):
        x, y, a, l = rng.uniform(0, N), rng.uniform(0, N), rng.normal(1.45, 0.35), rng.uniform(15, 160)
        for ox in (-N, 0, N):
            for oy in (-N, 0, N):
                s.line([(x + ox, y + oy), (x + ox + l * np.cos(a), y + oy + l * np.sin(a))], fill=int(rng.uniform(25, 120)))
    frost = np.clip(frost + np.asarray(scratch, float) / 255 * 0.5, 0, 1)
    h = 0.0022 * noise(1, 9, 1.3) + 0.0003 * noise(12, 60, 0.8) - 0.0007 * np.clip(lines, 0, 1) + 0.0002 * frost
    save("lake-ice", np.stack([cracks, bubbles, frost], -1), normal_map(h, 4.2), np.ones((N, N)), np.clip(0.07 + 0.55 * frost + 0.03 * noise(2, 12), 0.03, 1))


if __name__ == "__main__":
    wind_snow(); soft_snow(); ice()
