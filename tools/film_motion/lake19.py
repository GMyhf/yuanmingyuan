"""Stationary highlights viewed through the moving long lens in shot 19."""

import numpy as np
import v140_rower as hull
from actors import s, view
from boat_camera import PIVOT, boatpose, head, project_row, stage
from boat_plate import (
    area,
    coord,
    mix,
    over,
    pivot,
    sample_plane,
    shift_uv,
    subsample,
    window_weight,
)
from composite import lookup
from kinetics import keep
from media import W, length
from scipy import ndimage as ndi

REG = (308, 490, 756, 664)


def lensmap(u, v, x, y):
    e, a, _, _, l, shift = stage(19, u)
    e1, a1, _, _, _, _ = stage(19, v)
    lens = W * l / 36
    cx, cy = 959.5, 539.5 - round(276 * shift)
    T = (view(a1 - e1) @ view(a - e).T).astype("f4")
    h = T[2, 0] * (x - cx) + T[2, 1] * (y - cy) + T[2, 2] * lens
    return (
        cx + (T[0, 0] * (x - cx) + T[0, 1] * (y - cy) + T[0, 2] * lens) * lens / h,
        cy + (T[1, 0] * (x - cx) + T[1, 1] * (y - cy) + T[1, 2] * lens) * lens / h,
    )


def clean(p):
    x, y, i, j = REG
    Y, X = np.mgrid[y:j, x:i].astype("f4")
    marks = []
    for t in range(0, length(19), 3):
        xx, yy = lensmap(0, t, X, Y)
        r = boatpose(t)
        h = project_row(19, t, head(r))
        z = project_row(19, t, r["pelvis"])
        sh = project_row(19, t, hull.torso(PIVOT[None], r)[0])
        b, k = pivot(19, t)
        xh = np.interp(yy, [h[1], sh[1], z[1]], [h[0], sh[0], z[0]])
        # Exclude the actor, his oar and the canopy. The photographed glints
        # are stable after removing the camera movement with the inverse lens.
        visible = (abs(xx - xh) > np.interp(yy, [h[1] + 19, h[1] + 38, h[1] + 61], [17, 29, 54])) | (
            yy < h[1] - 6
        )
        visible &= (xx < b - 6) | (yy < k - 27)
        marks.append((t, xx, yy, visible))
    out = []
    for ch in range(3):
        q = 1 + int(ch > 0)

        def pick(a, ch=ch):
            return shift_uv(ch, a)

        nz = np.zeros_like(pick(X))
        acc = np.zeros_like(nz)
        values = []
        for t, xx, yy, visible in marks:
            stamp = sample_plane(p, t, ch, pick(xx), pick(yy), 3)
            good = pick(visible.astype("f4"))
            values.append((stamp, good))
            acc += stamp * good
            nz += good
        initial = acc / np.maximum(0.1, nz)
        total = np.zeros_like(nz)
        acc *= 0.0
        for stamp, mask in values:
            wt = mask / (1.0 + np.square((stamp - initial) / (12.0 if ch == 0 else 5.0)))
            total += wt
            acc += stamp * wt
        blend = acc / np.maximum(0.002, total)
        if np.any(nz < 0.1):
            usable = (nz > 0.1).astype("f4")
            # Some launch positions never expose a strip below the canopy.
            # Extend only the diffuse local tone through that region.
            for rad in [5.0, 12.0, 28.0, 52.0]:
                amp = ndi.gaussian_filter(usable, rad / q)
                tone = ndi.gaussian_filter(blend * usable, rad / q) / np.maximum(0.0001, amp)
                v = s(0.025, 0.3, amp) * (1.0 - usable)
                blend = (blend * usable + tone * v) / np.maximum(usable + v, 1.0e-7)
                usable += v
            blend = mix(ndi.gaussian_filter(blend, 3.0 / q), blend, s(0.3, 2.9, nz))
        out.append(blend)
    return out


def cap_profile(n, t, X, Y):
    p = boatpose(t)

    def profile(ys):
        z = [1.691, 1.674, 1.629, 1.606, 1.575, 1.544, 1.511, 1.488, 1.466, 1.437, 1.418]
        q = project_row(n, t, np.array([head(p, np.array([0.0, b, h])) for b, h in zip(ys, z)]))
        return np.interp(Y, q[:, 1], q[:, 0])

    fore = profile([0.070, 0.113, 0.162, 0.174, 0.162, 0.156, 0.172, 0.165, 0.161, 0.146, 0.110])
    aft = profile(
        [0.064, 0.025, -0.034, -0.043, -0.031, -0.019, -0.015, -0.009, -0.006, -0.004, -0.003]
    )
    top = project_row(n, t, head(p))
    chin = project_row(n, t, head(p, np.array([0.0, 0.082, 1.426])))
    return np.minimum(np.minimum(X - aft, fore - X), Y - top[1] - 1.0), s(
        chin[1] + 0.9, chin[1] - 2.0, Y
    )


def screen19(scene, t, box, delta, D, U, src, buff):
    if not hasattr(scene, "water"):
        scene.water = clean(scene.p)
    p = scene.p
    X, Y = coord(p, box)
    ox, oy = lensmap(t, 0, X, Y)
    dx, dy = delta[:2]
    xp, yp = pivot(19, t)
    orig = area(src[0], box).astype("f4")
    roof = s(xp - 5.0, xp - 1.0, X) * s(yp - 27.0, yp - 20.0, Y)
    bg = []
    for ch in range(3):
        sub = 1 + int(ch > 0)
        u = (shift_uv(ch, ox) - REG[0] + 0.5) / sub - 0.5
        v = (shift_uv(ch, oy) - REG[1] + 0.5) / sub - 0.5
        sample = lookup(scene.water[ch], u, v, 3)
        shot = area(src[ch], subsample(box, sub)).astype("f4")
        bg.append(mix(sample, shot, shift_uv(ch, roof)))
    # Detect the dark cap and thin braid in front of the bright lily pads.
    # Use both the contrast and the calibrated outline on darker water.
    B = bg[0]
    close = ndi.minimum_filter(orig, 5)
    reference = np.clip(close + 1.4, 19.0, 46.0)
    confidence = s(52.0, 94.0, B)
    edge = keep((B - orig) / np.maximum(3.0, B - reference))
    guess = s(-1.1, 2.9, D)
    shape = s(2.0, 11.0, np.abs(B - orig))
    dark = s(51.0, 31.0, orig)
    visible = np.maximum(guess * 0.73 + shape * 0.27, shape * 0.57 + dark * 0.43)
    area0 = s(-3.7, -0.9, D)
    alpha = mix(visible, edge, confidence)
    alpha = mix(alpha, 1.0, s(1.5, 4.0, D) * s(56.0, 43.0, orig))
    alpha = mix(alpha, 0.0, s(0.6, -0.95, D) * s(9.0, 2.0, abs(B - orig)))
    alpha *= area0 * (1.0 - roof)
    face, top = cap_profile(19, t, X, Y)
    # A facial midtone can equal a dark patch of water in the input and
    # cross a glint at the new position. Keep the entire head opaque there.
    cap = s(-0.9, 1.3, face)
    cap = mix(cap, edge, s(57.0, 114.0, B) * s(3.4, 0.0, abs(face)))
    cap = np.maximum(cap, s(48.0, 28.0, orig) * s(-3.2, 0.45, D) * s(2.0, 9.0, B - orig))
    cap = mix(cap, 1.0, s(0.05, 1.5, face))
    cap *= s(-4.0, -1.0, face)
    alpha = mix(alpha, cap, top)
    alpha = np.clip(alpha, 0.0, 1.0)
    # Retain exact current-frame detail where the plate is already visible.
    for ch in range(3):
        q = 1 + int(ch > 0)
        old = area(src[ch], subsample(box, q)).astype("f4")
        bg[ch] = mix(bg[ch], old, shift_uv(ch, s(0.15, 0.0, alpha) * s(-1.3, -3.2, D)))
    # Keep the source texture in the diffuse portion of the lake. The
    # glints are the rigid features which require a separate registered plate.
    bright = ndi.maximum_filter(np.maximum(B, orig), 7)
    hot = s(63.0, 108.0, bright)
    hot = np.maximum(hot, lookup(hot, X - X[0, 0] + dx, Y - Y[0, 0] + dy))
    crown = s(607.0, 584.0, Y) * np.maximum(0.14, ndi.gaussian_filter(hot, 1.65))
    crown *= np.maximum(s(605.0, 574.0, ox), s(565.0, 553.0, oy))
    transit = np.maximum(roof, lookup(roof, X - X[0, 0] + dx, Y - Y[0, 0] + dy))
    active = np.maximum(crown, transit * s(2.4, -1.0, U))
    over(buff, src, box, delta, bg, alpha, active * window_weight(dx, dy), tone=False)
    for ch in range(3):
        q = 1 + int(ch > 0)
        old = area(src[ch], subsample(box, q)).astype("f4")
        safe = s(-2.0, -5.0, np.maximum(D, U))
        safe = np.maximum(safe, s(80.0, 147.0, orig) * s(-1.55, -3.75, U) * s(579.0, 557.0, Y))
        buff[ch] += shift_uv(ch, np.maximum(roof, safe)) * (old - buff[ch])
