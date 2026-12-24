#!/usr/bin/env python3
"""Draw the ground of an Icelandic lava field: bare lava, the grey moss that covers it, and heath in autumn. All of them tile.

Usage: python3 tools/make_lava.py        (pip install numpy scipy pillow)
"""
import numpy as np
from PIL import Image, ImageDraw
from scipy.spatial import cKDTree
from make_snow_ice import N, blur, noise, normal_map, save, warp

rng = np.random.default_rng(11)


def cells(count, seed, k=2):
    """Distances to the nearest points of a random set that repeats at the edges, in tiles, and the index of the nearest."""
    p = np.random.default_rng(seed).random((count, 2))
    all_ = np.concatenate([p + (i, j) for i in (-1, 0, 1) for j in (-1, 0, 1)])
    c = (np.arange(N) + 0.5) / N
    q = np.stack(np.meshgrid(c, c, indexing="ij"), -1).reshape(-1, 2)
    d, i = cKDTree(all_).query(q, k=k, workers=-1)
    return d.reshape(N, N, k), i.reshape(N, N, k) % count


def mix(a, b, t):
    return a + (np.asarray(b) - a) * t[..., None]


def step(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def lava():
    m = 3.0
    d, i = cells(34, 3)
    dx, dy = 22 * noise(2, 12, 0.8), 22 * noise(2, 12, 0.8)
    crack = warp(d[..., 1] - d[..., 0], dx, dy)
    level = warp(np.random.default_rng(5).random(34)[i[..., 0]], dx, dy)
    slab = step(0.0, 0.035, crack)
    # Gas bubbles that the rock froze around: pits of many sizes.
    pits = np.zeros((N, N))
    for count, size, seed in ((900, 0.0065, 21), (5200, 0.0028, 22), (16000, 0.0016, 23)):
        e, j = cells(count, seed, 1)
        r = size * (0.35 + 0.9 * np.random.default_rng(seed).random(count))[j[..., 0]]
        pits += np.clip(1 - (e[..., 0] / r) ** 2, 0, 1) ** 0.5 * size * m * 0.55
    where = step(-0.6, 0.7, noise(2, 9, 0.8))
    h = 0.05 * slab + 0.045 * blur(level, 3) * slab + 0.018 * noise(3, 20, 1.0) + 0.0075 * noise(20, 90, 0.7) + 0.0022 * noise(90, 400, 0.3) - pits * (0.35 + 0.65 * where)
    cavity = np.clip((h - blur(h, 9)) / 0.02, -1, 1)
    tone = 0.225 + 0.022 * noise(2, 14, 0.8) + 0.012 * noise(60, 400, 0.2) + 0.05 * cavity
    color = tone[..., None] * np.array([1.03, 1.0, 0.985])
    color = mix(color, [0.31, 0.2, 0.135], 0.5 * step(0.7, 2.0, noise(2, 16, 0.7)))  # iron
    # Crusts of lichen: pale rosettes on the parts that stand out.
    e, j = cells(420, 31, 1)
    r = 0.004 + 0.02 * np.random.default_rng(32).random(420) ** 2.5
    rag = 0.006 * noise(30, 160, 0.4)
    crust = step(0.0035, -0.002, e[..., 0] - r[j[..., 0]] + rag) * step(-0.25, 0.15, cavity) * slab
    crust = np.maximum(crust, 0.75 * step(1.0, 1.7, noise(12, 160, 0.55)) * step(0, 0.4, cavity))
    kind = np.random.default_rng(33).random(420)[j[..., 0]]
    pale = np.where(kind[..., None] < 0.14, np.array([0.52, 0.5, 0.2]), np.array([0.53, 0.54, 0.49])) * (0.9 + 0.12 * noise(80, 400, 0.2))[..., None]
    color = mix(color, pale, crust * 0.8)
    # Moss begins in the cracks.
    green = step(0.035, 0.008, crack) * step(-0.5, 0.6, noise(2, 10, 0.8))
    color = mix(color, [0.33, 0.34, 0.2], green * 0.75)
    save("lava-rock", color, normal_map(h, m), np.clip(0.92 + 0.35 * np.minimum(cavity, 0) - 0.4 * (1 - slab), 0.15, 1), np.clip(0.86 - 0.08 * where + 0.08 * crust, 0, 1))


def moss():
    m = 2.4
    # Woolly fringe moss grows in cushions that run together.
    h = np.full((N, N), -1.0)
    for count, size, up, seed in ((46, 0.13, 0.085, 41), (190, 0.062, 0.05, 42), (700, 0.031, 0.026, 43)):
        d, j = cells(count, seed, 6)
        r = size * (0.6 + 0.8 * np.random.default_rng(seed).random(count))[j]
        dome = np.sqrt(np.clip(1 - (d / r) ** 2, 0, 1)) * up * r / size
        h = np.maximum(h, dome.max(-1) + (0 if seed == 41 else h.clip(0) * 0.6))
    h = blur(warp(h, 9 * noise(6, 40, 0.6), 9 * noise(6, 40, 0.6)), 2.2)
    fur = noise(120, 512, 0.0) * 0.6 + noise(40, 200, 0.3) * 0.6
    cavity = np.clip((h - blur(h, 16)) / 0.022, -1, 1)
    dry = step(-1.9, 0.9, 0.7 * noise(4, 22, 0.7) + 0.9 * cavity)
    color = mix(np.full((N, N, 3), (0.355, 0.365, 0.235)), [0.49, 0.495, 0.4], dry)
    color = mix(color, [0.17, 0.165, 0.11], step(-0.1, -0.9, cavity) * 0.85)
    color = mix(color, [0.42, 0.41, 0.17], 0.4 * step(0.9, 1.9, noise(3, 18, 0.7)))
    color *= (1 + 0.1 * fur + 0.07 * cavity)[..., None]
    save("woolly-moss", color, normal_map(h + 0.0013 * fur, m), np.clip(0.95 + 0.45 * np.minimum(cavity, 0), 0.2, 1), np.full((N, N), 0.96))


def heath():
    """Leaves of blueberry, bearberry and dwarf birch over crowberry and old stems, drawn one by one from the ground up."""
    m, S = 2.0, 2
    size = N * S
    img = Image.new("RGB", (size, size), (44, 33, 24)); top = Image.new("L", (size, size), 0)
    a, b = ImageDraw.Draw(img), ImageDraw.Draw(top)
    patch = np.stack([noise(3, 16, 0.7, seed=s) for s in (51, 52, 53)])
    KIND = [  # colours, length in mm, width/length
        ([(122, 36, 28), (140, 48, 32), (98, 30, 30), (142, 74, 44), (104, 66, 42)], 13, 0.62),   # blueberry and bearberry
        ([(168, 100, 44), (176, 128, 60), (140, 72, 38)], 11, 0.9),                    # dwarf birch
        ([(52, 66, 30), (66, 78, 34), (44, 54, 28)], 7, 0.36),                       # crowberry
    ]
    count = 105000
    for k in range(count):
        x, y = rng.integers(0, size, 2)
        p = patch[:, y // S, x // S] + (0.45, -0.75, 0.25) + rng.normal(0, 0.75, 3)
        colors, mm, wide = KIND[int(p.argmax())]
        level = k / count
        if level < 0.12 and rng.random() < 0.6: colors, mm, wide = [(92, 72, 52), (70, 54, 40)], 45, 0.05
        l = mm / 1000 / m * size * rng.uniform(0.75, 1.3) / 2; w = max(l * wide, 1.2); t = rng.uniform(0, 6.283)
        c = np.array(colors[rng.integers(len(colors))]) * (0.42 + 0.6 * level) * rng.uniform(0.85, 1.18)
        u, v = np.array([np.cos(t), np.sin(t)]) * l, np.array([-np.sin(t), np.cos(t)]) * w
        shape = [u, 0.45 * u + v, -0.5 * u + 0.9 * v, -u, -0.5 * u - 0.9 * v, 0.45 * u - v]
        for ox in ((0, size) if x < 60 else (0, -size) if x > size - 60 else (0,)):
            for oy in ((0, size) if y < 60 else (0, -size) if y > size - 60 else (0,)):
                q = [(x + ox + s[0], y + oy + s[1]) for s in shape]
                a.polygon(q, fill=tuple(int(min(z, 255)) for z in c)); b.polygon(q, fill=int(40 + 200 * level * rng.uniform(0.8, 1.05)))
    color = np.asarray(img.resize((N, N), Image.BOX), np.float32) / 255
    h = np.asarray(top.resize((N, N), Image.BOX), np.float32) / 255
    mound = 0.5 + 0.17 * noise(2, 14, 0.8)
    hollow = np.clip((h - blur(h, 5)) / 0.3, -1, 1)
    color = color * (0.8 + 0.25 * mound + 0.22 * hollow)[..., None]
    save("autumn-heath", color, normal_map(0.05 * mound + 0.012 * h, m), np.clip(0.85 + 0.5 * hollow, 0.2, 1), np.full((N, N), 0.82))


if __name__ == "__main__":
    lava(); moss(); heath()
