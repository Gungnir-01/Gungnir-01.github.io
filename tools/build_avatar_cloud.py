#!/usr/bin/env python3
"""Build the interactive avatar point cloud used by js/avatar-cloud.js.

The supplied point-cloud reference samples a square artwork on a regular grid,
keeps only foreground pixels and turns each kept sample into a coloured 3D
point whose depth/radius follow the brightness of that pixel. This script does
the same for the site avatar and writes a plain JS data file that also works
when index.html is opened directly from disk (no fetch / server required).

Usage:
    python tools/build_avatar_cloud.py [source.jpg] [output.js]

Requires Pillow and numpy. The generated data is committed to the repository,
so the website itself has no Python or third-party dependency.
"""
from __future__ import annotations

import json
import sys
from collections import deque
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / "assets" / "avatar.jpg"
OUTPUT = ROOT / "js" / "avatar-cloud-data.js"

# ---- Sampling / look development -------------------------------------------
GRID = 104              # samples per axis (104 x 104); 9.85 source pixels apart
SCENE_SIZE = 800        # logical scene size, same convention as the reference
EXTENT = 396            # outermost sample centre: -396 ... 396
R_MIN, R_MAX = 0.94, 3.62   # dot radius in scene units (before projection)
R_GAMMA = 0.78          # how quickly dots grow from shadows to highlights
Z_GAIN, Z_GAMMA, Z_BIAS = 68.0, 1.08, -9.0  # luminance -> relief depth
TONE_CURVE = 0.84       # gentle shadow lift so dark line-art survives on navy
SATURATION = 1.10       # compensate for the dark backdrop eating colour
VIEW = {"yaw": 0.075, "pitch": -0.04, "zoom": 1.0}

# ---- Background matte ------------------------------------------------------
# The illustration sits on a near-white (252,252,252) JPEG background. Simply
# thresholding white would also delete enclosed highlights (hair shine, skin,
# tears), so only near-white pixels CONNECTED TO THE BORDER count as background.
BG_MIN_CHANNEL = 232
BG_MAX_CHROMA = 22
MIN_COMPONENT_AREA = 50   # drops 1-2px JPEG specks, keeps the two little marks


def foreground_mask(rgb: np.ndarray) -> np.ndarray:
    """Return a boolean mask of the character, including enclosed highlights."""
    height, width = rgb.shape[:2]
    lo = rgb.min(axis=2)
    hi = rgb.max(axis=2)
    pale = (lo >= BG_MIN_CHANNEL) & ((hi - lo) <= BG_MAX_CHROMA)

    background = np.zeros((height, width), dtype=bool)
    queue: deque[tuple[int, int]] = deque()

    def seed(y: int, x: int) -> None:
        if pale[y, x] and not background[y, x]:
            background[y, x] = True
            queue.append((y, x))

    for x in range(width):
        seed(0, x)
        seed(height - 1, x)
    for y in range(height):
        seed(y, 0)
        seed(y, width - 1)

    while queue:
        y, x = queue.popleft()
        if y > 0:
            seed(y - 1, x)
        if y < height - 1:
            seed(y + 1, x)
        if x > 0:
            seed(y, x - 1)
        if x < width - 1:
            seed(y, x + 1)

    foreground = ~background

    # Connected components of the foreground; discard tiny compression noise.
    labels = np.zeros((height, width), dtype=np.int32)
    keep = np.zeros((height, width), dtype=bool)
    current = 0
    ys, xs = np.nonzero(foreground)
    for y0, x0 in zip(ys.tolist(), xs.tolist()):
        if labels[y0, x0]:
            continue
        current += 1
        labels[y0, x0] = current
        queue.append((y0, x0))
        pixels: list[tuple[int, int]] = []
        while queue:
            y, x = queue.popleft()
            pixels.append((y, x))
            for dy in (-1, 0, 1):
                yy = y + dy
                if yy < 0 or yy >= height:
                    continue
                for dx in (-1, 0, 1):
                    xx = x + dx
                    if (dx or dy) and 0 <= xx < width and foreground[yy, xx] and not labels[yy, xx]:
                        labels[yy, xx] = current
                        queue.append((yy, xx))
        if len(pixels) >= MIN_COMPONENT_AREA:
            for y, x in pixels:
                keep[y, x] = True
    return keep


def grade(srgb: np.ndarray) -> tuple[int, int, int, float]:
    """Return the display colour for a dot plus its original luminance."""
    rgb = srgb.astype(np.float32) / 255.0
    luminance = float(rgb @ np.array([0.2126, 0.7152, 0.0722], dtype=np.float32))
    lifted = np.power(np.clip(rgb, 1e-4, 1.0), TONE_CURVE).astype(np.float32)
    grey = float(lifted @ np.array([0.2126, 0.7152, 0.0722], dtype=np.float32))
    lifted = np.clip(grey + (lifted - grey) * SATURATION, 0.0, 1.0)
    r, g, b = (int(round(float(v) * 255.0)) for v in lifted)
    return r, g, b, luminance


def build(source: Path) -> dict:
    image = Image.open(source).convert("RGB")
    width, height = image.size
    pixels = np.asarray(image)
    mask = foreground_mask(pixels)

    points = []
    step = (EXTENT * 2) / (GRID - 1)
    for row in range(GRID):
        py = int((row + 0.5) * height / GRID)
        y = round(-EXTENT + row * step, 2)
        for column in range(GRID):
            px = int((column + 0.5) * width / GRID)
            if not mask[py, px]:
                continue
            r, g, b, luminance = grade(pixels[py, px])
            x = round(-EXTENT + column * step, 2)
            radius = round(R_MIN + (R_MAX - R_MIN) * max(0.0, luminance) ** R_GAMMA, 3)
            z = round(Z_GAIN * max(0.0, luminance) ** Z_GAMMA + Z_BIAS, 2)
            points.append([x, y, z, radius, f"#{r:02x}{g:02x}{b:02x}"])

    return {
        "width": SCENE_SIZE,
        "height": SCENE_SIZE,
        "source": "assets/avatar.jpg",
        "points": points,
        "threeD": True,
        "interactive": True,
        "foreground": "#f4efe3",
        "view": dict(VIEW),
    }


def main() -> None:
    source = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else SOURCE
    output = Path(sys.argv[2]).resolve() if len(sys.argv) > 2 else OUTPUT
    scene = build(source)
    text = json.dumps(scene, ensure_ascii=False, separators=(",", ":"))
    banner = (
        "/* Generated by tools/build_avatar_cloud.py from assets/avatar.jpg.\n"
        f" * {len(scene['points'])} points on a {GRID}x{GRID} grid; do not edit by hand. */\n"
        "window.AVATAR_CLOUD = "
    )
    output.write_text(banner + text + ";\n", encoding="utf-8", newline="\n")
    colours = {p[4] for p in scene["points"]}
    shown = output.relative_to(ROOT) if output.is_relative_to(ROOT) else output
    print(f"wrote {shown}: {len(scene['points'])} points, {len(colours)} colours, {output.stat().st_size} bytes")


if __name__ == "__main__":
    main()
