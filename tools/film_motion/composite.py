"""Depth-ordered video resurfacing in the original native 4:2:0 sampling grid."""

import numpy as np
from scipy import ndimage as ndi
from scipy.ndimage import map_coordinates


def lookup(p, x, y, order=1):
    return map_coordinates(p, (y, x), order=order, prefilter=order > 1, output="f4", mode="nearest")


def line(x, y, l, r, top, bottom):
    # Distance to either edge. Correct for the slope at the shoulders.
    dl = ndi.gaussian_filter1d(np.gradient(l), 1.4)
    dr = ndi.gaussian_filter1d(np.gradient(r), 1.4)
    le = (x - l[:, None]) / np.sqrt(1 + dl[:, None] ** 2)
    ri = (r[:, None] - x) / np.sqrt(1 + dr[:, None] ** 2)
    return np.minimum(np.minimum(le, ri), np.minimum(y - top, bottom - y)).astype("f4")


def invert(dx, dy):
    # Solve x_new = x_source + flow(x_source) by damped Newton steps.
    h, w = dx.shape
    y, x = np.mgrid[:h, :w].astype("f4")
    u, v = x - dx, y - dy
    ay, ax = np.gradient(dx)
    by, bx = np.gradient(dy)
    det = (1.0 + ax) * (1.0 + by) - ay * bx
    for j in range(3):
        rx = u - x + lookup(dx, u, v)
        ry = v - y + lookup(dy, u, v)
        if j == 2 and np.max(np.abs(rx) + np.abs(ry)) < 0.011:
            break
        inv = 1.0 / np.maximum(0.34, lookup(det, u, v))
        ou = (rx * (1 + lookup(by, u, v)) - ry * lookup(ay, u, v)) * inv
        ov = (ry * (1 + lookup(ax, u, v)) - rx * lookup(bx, u, v)) * inv
        u -= ou
        v -= ov
    return x, y, u, v, det


def half(q):
    return (q[::2, ::2] + q[::2, 1::2] + q[1::2, ::2] + q[1::2, 1::2]) * 0.25


def aligned(box, d, g, l, r):
    x, y, i, j = box
    pad = ((y % 2, j % 2), (x % 2, i % 2))
    return (
        (x - x % 2, y - y % 2, i + i % 2, j + j % 2),
        np.pad(d, ((0, 0), *pad), mode="edge"),
        np.pad(g, pad, mode="edge"),
        np.pad(l, pad[0], mode="edge"),
        np.pad(r, pad[0], mode="edge"),
    )
