"""Shared colour and coordinate math, using pixel centres on the 1920 × 804 source."""

# ruff: noqa: E402
from pathlib import Path
from functools import lru_cache
import os
import sys
import math

# These scripts run from a checkout without pip-installing the film tools.
MOTION = Path(__file__).resolve().parents[1]
sys.path[1:1] = [str(MOTION), str(MOTION.parent)]
for name in (
    "OPENBLAS_NUM_THREADS",
    "OMP_NUM_THREADS",
    "MKL_NUM_THREADS",
    "VECLIB_MAXIMUM_THREADS",
):
    os.environ[name] = "1"
# The skeleton reads its switches once at import time. Always use the V17.5 costume and gait.
os.environ["V175_OFF"] = "0"
os.environ.pop("V175_WALK", None)

import numpy as np
from scipy import ndimage as ndi
from scipy.interpolate import PchipInterpolator
from PIL import Image
from PIL.Image import Resampling as Filter
from actors import s
from composite import half
from media import W, H

__all__ = ["W", "H", "Filter", "Image", "math", "s", "np", "ndi", "lru_cache", "PchipInterpolator"]


def real(y):
    return np.asarray(y, dtype=np.float32)


def rgb(a):
    y, u, v = a
    h, w = y.shape
    uu, vv = [
        (real(Image.fromarray(p).resize((w, h), Filter.BICUBIC)) - 128.0) * (255.0 / 224.0)
        for p in (u, v)
    ]
    z = (real(y) - 16.0) * (255.0 / 219.0)
    return np.stack((z + 1.5748 * vv, z - 0.187324 * uu - 0.468124 * vv, z + 1.8556 * uu), axis=-1)


def lum(a):
    return 0.2126 * a[..., 0] + 0.7152 * a[..., 1] + 0.0722 * a[..., 2]


def byte(v):
    return np.clip(v + 0.5, 0, 255).astype(np.uint8)


def pack_delta(native, old, new):
    delta = new - old
    dy = lum(delta)
    return (
        byte(native[0] + dy * (219.0 / 255.0)),
        byte(native[1] + half(delta[..., 2] - dy) * (224.0 / 255.0 / 1.8556)),
        byte(native[2] + half(delta[..., 0] - dy) * (224.0 / 255.0 / 1.5748)),
    )


def grid(rect):
    x, y, r, b = rect
    j, i = np.mgrid[y:b, x:r].astype("f4")
    return i, j


def region(pic, rect):
    x, y, r, b = rect
    return pic[y:b, x:r]


def clamp(a):
    return np.clip(a, 0, 1)


def gauss(a, b):
    return ndi.gaussian_filter(a, b if a.ndim == 2 else (b, b, 0), mode="nearest", truncate=3.0)


def mix(a, b, k):
    if np.ndim(k) == 2 and max(np.ndim(a), np.ndim(b)) == 3:
        k = k[..., None]
    return a + (b - a) * k


def bell(x, width=1.0):
    return np.exp(-0.5 * (x / width) ** 2)


def taper(x, start, top, bottom, end):
    return s(start, top, x) * s(end, bottom, x)


def norm(a):
    return a / np.maximum(np.sqrt((a * a).sum(axis=-1, keepdims=True)), 1.0e-10)


def at(a, x, y):
    return ndi.map_coordinates(a, (y, x), order=1, mode="nearest", prefilter=False)


def rgb_at(z, x, y):
    return np.stack([at(z[..., i], x, y) for i in range(3)], -1)


@lru_cache(40)
def plane(seed):
    return np.random.default_rng(seed).standard_normal((384, 384), dtype="f4")


def noise(x, y, seed=0):
    return ndi.map_coordinates(plane(seed), (y, x), order=1, mode="grid-wrap", prefilter=False)


def fbm(x, y, seed=0):
    return (
        0.62 * noise(x, y, seed)
        + 0.3 * noise(x * 1.66 + y * 0.91, y * 1.66 - x * 0.91, seed + 1)
        + 0.18 * noise(x * 4.27, y * 4.27, seed + 2)
    )
