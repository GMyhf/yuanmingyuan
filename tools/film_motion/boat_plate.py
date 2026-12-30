"""Separate water, the end of the canopy, and the rower's photographed silhouette."""

import numpy as np
import v140_rower as hull
from actors import s
from boat_camera import SEAT, boatpose, head, project_row
from boat_motion import rig
from composite import half, lookup
from kinetics import keep, turn
from scipy import ndimage as ndi


def sheddir(pts):
    centre = np.array([-0.42, 0.073 + 0.078 * 0.42, 0.0])
    return (np.asarray(pts) @ turn(z=hull.YAW).T + centre - hull.SEAT) @ SEAT


def shed(n, t, f, mirror=False):
    return project_row(n, t, sheddir(f), mirror)


def pivot(n, t, mirror=False):
    return shed(n, t, [-1.02, -0.59, 1.642], mirror)


def mix(a, b, v):
    return a + (b - a) * v


def shift_uv(ch, v):
    return half(v) if ch else v


def area(a, b):
    x, y, i, j = b
    return a[y:j, x:i]


def subsample(b, q):
    return tuple(k // q for k in b)


def over(parts, src, box, delta, back, mask, region, tone=True):
    """Over in the native video grid. Always sample coverage and premultiplied
    colour using the same kernel. Resample chroma round its neutral offset."""
    dx, dy = delta[:2]
    for ch in range(3):
        q = 1 + int(ch > 0)
        orig = area(src[ch], subsample(box, q)).astype("f4")
        img = parts[ch]
        h, w = orig.shape
        y, x = np.mgrid[:h, :w].astype("f4")

        def pick(a, ch=ch):
            return shift_uv(ch, a)

        u = x + pick(dx) / q
        v = y + pick(dy) / q
        srcA = pick(mask)
        dstA = lookup(srcA, u, v, 1)
        B = back[ch]
        base = 16.0 if not ch else 128.0
        f = (orig - base) - (B - base) * (1.0 - srcA)
        # Remove stationary contrast from incompletely recovered empty areas.
        f *= s(0.003, 0.065, srcA)
        if not ch:
            f = np.clip(f, -3.0 * srcA, 225.0 * srcA)
        else:
            f = np.clip(f, -68.0 * srcA, 68.0 * srcA)
        C = lookup(f, u, v, 1)
        result = base + C + (B - base) * (1.0 - dstA)
        if tone:
            result = np.where((srcA < 0.002) & (dstA < 0.002), orig, result)
        wgt = pick(region) * (1.0 - s(0.80, 0.997, dstA))
        img += wgt * (result - img)


def coord(p, box):
    ax, ay, bx, by = box
    y, x = np.mgrid[ay:by, ax:bx].astype("f4")
    return x + p.x, y + p.y


def window_weight(dx, dy):
    return s(0.025, 0.26, np.maximum(abs(dx), abs(dy)))


def sample_plane(p, t, ch, x, y, order=1):
    q = 1 + int(ch > 0)
    return lookup(p.data[ch][t], (x - p.x + 0.5) / q - 0.5, (y - p.y + 0.5) / q - 0.5, order)


def mean_color(p, t, ch, bbox, xx, yy):
    # Local water luminance near the moving figure, sampled at the same height.
    h, w = xx.shape
    rx = bbox[2]
    idx = (yy[:, 0] - p.y).astype(int) // (1 + int(ch > 0))
    xstart = min((rx - p.x) // (1 + int(ch > 0)), p.data[ch].shape[2] - 19)
    m = p.data[ch][t, idx, xstart : xstart + 17].mean(axis=1, dtype="f4")
    median = ndi.gaussian_filter1d(m, 1.35)
    return np.broadcast_to(median[:, None], (h, w))


def lake22(scene, t, box, delta, D, U, src, buff):
    p = scene.p
    x, y, i, j = box
    X, Y = coord(p, box)
    xp, yp = pivot(22, t)
    dx, dy = delta[:2]
    # The far post and roof are visible without an overlap before each thrust.
    # Register by the roof's physical endpoint, choose only uncovered instants.
    ref = [4, 7, 10, 12, 14] if t < 44 else [66, 69, 72, 75, 77]
    bg = []
    clear = []
    capxy = project_row(22, t, head(boatpose(t)))
    crossing = s(17.0, 8.0, capxy[0] - xp)
    for ch in range(3):
        sub = 1 + int(ch > 0)

        def pick(a, ch=ch):
            return shift_uv(ch, a)

        xx = pick(X)
        yy = pick(Y)
        old = area(src[ch], subsample(box, sub)).astype("f4")
        water = mean_color(p, t, ch, (x + p.x, y + p.y, i + p.x - 18, j + p.y), xx, yy)
        # Entire foreground matte needs a background only around the end of
        # the roof. Use the actual ambient water elsewhere.
        refpixels = []
        for z in ref:
            a, b = pivot(22, z)
            r = sample_plane(p, z, ch, xx + a - xp, yy + b - yp)
            refpixels.append(r)
        roof = np.mean(refpixels, axis=0)
        match = s(8.0, 2.0, xx - xp) * s(yp + 42.0, yp + 19.0, yy) * s(yp - 26.0, yp - 20.0, yy)
        approx = mix(water, roof, match)
        clear.append(approx)
        # Unoccluded post pixels must be exactly the photographed current ones.
        shield = np.maximum(s(0.4, -2.6, xx - xp), s(yp + 8.0, yp + 16.0, yy))
        remaining = s(yp + 31.0, yp + 25.0, yy) * s(xp - 9.0, xp - 5.0, xx) * crossing
        approx = mix(approx, old, s(5.0, 1.0, xx - xp) * shield * (1.0 - remaining))
        bg.append(approx)
    lum = area(src[0], box).astype("f4")
    # Exclude the fixed upright from the moving exposure even at the two
    # closest projected approaches. The existing oar stays on its own layer.
    contact = s(11.0, 2.0, X - xp) * s(yp + 26.0, yp + 9.0, Y) * s(yp - 18.0, yp - 11.0, Y)
    # The current frame can contain a silhouette fragment over the dark roof.
    # In that narrow overlap, the contact follows the projected face, not a
    # luma key that would erase black hair against dark fabric.
    dark = ndi.minimum_filter(lum, 5)
    alpha = keep((bg[0] - lum) / np.maximum(2.0, bg[0] - np.clip(dark, 17.0, 25.0)))
    nose = project_row(22, t, head(boatpose(t), np.array([0, 0.172, 1.51])))
    cap = project_row(22, t, head(boatpose(t), np.array([0, 0.175, 1.614])))
    face_x = np.interp(
        Y,
        [cap[1] - 6, cap[1] + 0.8, nose[1], nose[1] + 4.0, nose[1] + 7.0],
        [cap[0] + 4.4, cap[0], nose[0], nose[0] + 0.5, nose[0] + 4.9],
    )
    anatomical = s(-0.7, 1.15, X - face_x) * s(-1.26, 1.34, D) * s(yp + 9.0, yp + 4.0, Y)
    alpha = mix(alpha, anatomical, s(79.0, 37.0, bg[0]) * contact)
    alpha = mix(alpha, 1.0, s(0.6, 2.7, D) * s(73.0, 46.0, lum) * (1.0 - contact))
    alpha *= s(-3.5, -0.55, D) * s(-7.3, -5.0, X - xp)
    alpha = mix(
        alpha,
        anatomical,
        s(83.0, 36.0, bg[0]) * s(yp + 11.0, yp + 4.0, Y) * s(xp - 10.0, xp - 6.0, X) * crossing,
    )
    alpha *= 1.0 - s(yp + 13.0, yp + 23.0, Y) * s(xp + 4.3, xp + 1.8, X)
    alpha *= 1.0 - s(9.0, 4.0, X - xp) * s(yp + 19.0, yp + 32.0, Y) * s(yp + 49.0, yp + 38.0, Y) * s(
        -1.2, 1.0, -D
    )
    alpha = np.clip(alpha, 0.0, 1.0)
    # No repainting of the reflection. Its independent projection already
    # uses the wave-disturbed samples in the original lower part of the frame.
    reg = s(yp + 51.0, yp + 25.0, Y) * s(xp + 31.0, xp + 16.0, np.minimum(X, X + dx))
    region = reg * window_weight(dx, dy)
    over(buff, src, box, delta, bg, alpha, region)
    # Carry the original pole and upper canopy through even when outside the
    # estimated actor silhouette (a moving sampler could hit the fixed roof).
    dst = lookup(alpha, X - X[0, 0] + dx, Y - Y[0, 0] + dy)

    def restore(v):
        return (
            s(yp - 21.0, yp - 16.0, Y)
            * s(yp + 14.0, yp + 8.0, Y)
            * s(xp - 12.0, xp - 7.0, X)
            * s(xp + 9.0, xp + 4.0, X)
            * v
        )

    fill = restore(crossing) * s(0.45, 0.058, dst) * s(-0.18, 1.2, X - xp + 9.0)
    chin = project_row(22, t, head(rig(22, t)[1], np.array([0.0, 0.168, 1.483])))
    contour = (
        chin[0]
        + 0.28
        + 1.05 * s(chin[1] - 1.0, chin[1] + 2.3, Y)
        + 2.3 * s(chin[1] + 0.8, chin[1] + 4.6, Y)
    )
    cover = (
        s(contour + 0.53, contour - 1.07, X)
        * s(chin[1] - 0.7, chin[1] + 1.4, Y)
        * s(chin[1] + 9.0, chin[1] + 5.5, Y)
    )
    fill = np.maximum(fill, cover * s(xp - 9.0, xp - 4.0, X) * crossing)
    # A second catch brings his shoulder very close to the canopy. Recover
    # the small water gap from the registered, fully exposed frames.
    reveal = (
        s(yp + 8.0, yp + 11.0, Y)
        * s(yp + 26.0, yp + 22.0, Y)
        * s(xp - 3.0, xp + 1.0, X)
        * s(xp + 8.0, xp + 4.8, X)
    )
    fill = np.maximum(fill, reveal * s(0.24, 0.04, dst) * crossing)
    # The very top of the physical handle may enter the water gap during
    # the second stroke. A fixed sample must never inherit the water plate.
    fill *= window_weight(dx, dy)
    xm, ym = pivot(22, t, True)
    for ch in range(3):
        current = area(src[ch], subsample(box, 1 + int(ch > 0))).astype("f4")
        preserve = s(xp - 5.2, xp - 9.0, X) * s(yp + 76.0, yp + 46.0, Y)
        preserve = np.maximum(preserve, s(ym - 79.0, ym - 62.0, Y) * s(xm + 0.2, xm - 6.3, X))
        buff[ch] += shift_uv(ch, preserve) * (current - buff[ch])
        buff[ch] += shift_uv(ch, fill) * (clear[ch] - buff[ch])


def plate(scene, t, box, delta, D, U, src, buff):
    if scene.n == 22:
        lake22(scene, t, box, delta, D, U, src, buff)
    if scene.n == 4:
        from launch4 import screen4

        screen4(scene, t, box, delta, D, U, src, buff)
    if scene.n == 19:
        from lake19 import screen19

        screen19(scene, t, box, delta, D, U, src, buff)
