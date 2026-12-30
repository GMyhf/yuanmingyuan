"""Retarget the projected appearance of the original performer in a calibrated camera.
Use rounded bone volumes with a continuous blend across the rib cage and clothing."""

import numpy as np
import v140_rower as hull
from actors import s
from boat_camera import PIVOT, head, project_row, transform
from hall_surface import grid, resize
from kinetics import keep, ramp, smooth_depth
from scipy import ndimage as ndi


def points(p, z):
    q = np.stack((np.zeros_like(z), np.zeros_like(z), z), axis=1)
    return hull.torso(q, p)


def braidcurve(p):
    u = np.linspace(0, 1, 7)
    z = 1.545 - 0.60 * u
    y = np.interp(
        z,
        [0.94, 1.10, 1.23, 1.32, 1.4, 1.46, 1.55],
        [-0.160, -0.164, -0.150, -0.121, -0.068, -0.022, -0.03],
    )
    return hull.torso(np.c_[u**1.5 * p["braid"], y, z], p)


def bones(n, data):
    a, b, (hp, wr, cr, hr), q, g = data
    # segment endpoints, start/end radii, local rotation, falloff, kind
    z = np.array((0.52, 0.80, 0.96, 1.17, 1.286, 1.355, 1.40))
    spine0, spine1 = points(a, z), points(b, z)
    spine1[0] += g * np.array(
        (
            0.009 * (q["sleeve"] - q["x_tilt"]),
            0.56 * (q["trailing"] - q["advance"]),
            0.48 * (q["settle"] - q["down"]),
        )
    )
    sR = [hp, hp, wr, cr, cr, cr]
    radius = (
        np.array([0.191, 0.166, 0.14, 0.147, 0.128, 0.061, 0.059])
        if n == 4
        else np.array([0.174, 0.154, 0.129, 0.12, 0.105, 0.061, 0.060])
    )
    # Proximal leg and robe meet just above the knees.
    for j in range(len(z) - 1):
        yield spine0[j : j + 2], spine1[j : j + 2], radius[j : j + 2], sR[j], 0.85, 0
    neck = np.array((0.0, 0.039, 1.423))
    lower = np.array((0.0, 0.083, 1.493))
    temple = np.array((0.0, 0.069, 1.583))
    crown = np.array((0.0, 0.068, 1.616))

    def jaws(p):
        return np.array([head(p, q) for q in (neck, lower, temple, crown)])

    a0, b0 = jaws(a), jaws(b)
    for i, rs in enumerate([(0.065, 0.083), (0.083, 0.097), (0.105, 0.104)]):
        yield a0[i : i + 2], b0[i : i + 2], rs, hr, 2.0, 1
    for side in (-1, 1):
        arm0 = np.array(a[side])
        arm1 = np.array(b[side])
        for j, rs in enumerate([(0.076, 0.074), (0.078, 0.054), (0.052, 0.042)]):
            rot = hull.swing(arm0[j + 1] - arm0[j], arm1[j + 1] - arm1[j])
            yield arm0[j : j + 2], arm1[j : j + 2], rs, rot, 0.82 if j < 2 else 1.2, 2
        leg0 = np.array(a["leg", side][:3])
        leg1 = np.array(b["leg", side][:3])
        for j, rs in enumerate([(0.089, 0.077), (0.078, 0.051)]):
            rot = hull.swing(leg0[j + 1] - leg0[j], leg1[j + 1] - leg1[j])
            yield leg0[j : j + 2], leg1[j : j + 2], rs, rot, 0.89, 3
    B0, B1 = braidcurve(a), braidcurve(b)
    for i in (0, 2, 4):
        yield B0[i : i + 3 : 2], B1[i : i + 3 : 2], (0.021, 0.016), cr, 0.43, 4


def distance(x, y, a, b):
    dx, dy = b - a
    u = np.clip(((x - a[0]) * dx + (y - a[1]) * dy) / max(1.0e-4, dx**2 + dy**2), 0.0, 1.0)
    return np.hypot(x - a[0] - dx * u, y - a[1] - dy * u), u


def makebox(n, t, p, mirror=False):
    base, _M, lens, _c = transform(n, t, mirror)
    ppm = lens / base[2]
    hip = project_row(n, t, p["pelvis"], mirror)
    neck = project_row(n, t, head(p), mirror)
    x0 = min(hip[0] - 0.62 * ppm, neck[0] - 0.59 * ppm)
    x1 = max(hip[0] + 0.62 * ppm, neck[0] + 0.59 * ppm)
    y0, y1 = sorted(
        [
            neck[1] + (0.56 if mirror else -0.54) * ppm,
            project_row(n, t, (0, 0, 0), mirror)[1] + (0.016 if mirror else -0.008) * ppm,
        ]
    )
    return tuple(int(x // 2) * 2 for x in (x0, y0, x1 + 2, y1 + 2))


def model(n, t, data, mirror=False, step=None):
    """Fit local 3-D positions to camera rays; rotate the surface around every bone
    in performer coordinates; reproject with the same original perspective."""
    a, b, _rots, q, g = data
    base, M, lens, c = transform(n, t, mirror)
    ppm = lens / base[2]
    box = makebox(n, t, a, mirror)
    x, y, i, j = box
    w = i - x
    h = j - y
    xx, yy = grid(w, h, step or (2.55 if n == 4 else (1.8 if n == 19 else 1.35)))
    xx += x
    yy += y
    xx, yy = map(ramp, (xx, yy))
    viewray = np.stack(((xx - c[0]) / lens, (yy - c[1]) / lens, np.ones_like(xx)), -1).astype("f4")

    def screen(p):
        q = p @ M.T + base
        return q[..., :2] * lens / q[..., 2:3] + c

    total = np.zeros_like(xx)
    acc = np.zeros((*total.shape, 2), "f4")
    zscore = np.zeros_like(total)
    margin = np.full_like(total, -5000.0)
    for line, new, r, rot, k, kind in bones(n, data):
        cam = base + line @ M.T
        proj = cam[:, :2] * lens / cam[:, 2:] + c
        v, u = distance(xx, yy, ramp(proj[0]), ramp(proj[1]))
        rad = r[0] + u * (r[1] - r[0])
        cz = (cam[0, 2] - base[2]) + (cam[1, 2] - cam[0, 2]) * u
        pr = lens * rad / (base[2] + cz)
        dist = pr - v
        if kind == 0:
            if line[0, 2] < 0.61:
                # Straight hem: stop the round sweep just below the tunic.
                dist = np.minimum(dist, (yy - proj[0, 1]) * (1.0 if mirror else -1.0) + 0.032 * ppm)
            if line[1, 2] > 1.18:
                # A shoulder slopes into the neck rather than covering the jaw.
                limit = screen(hull.torso(np.array([[0.0, 0.0, 1.361]]), a))[0, 1]
                dist = np.minimum(dist, (yy - limit) * (-1.0 if mirror else 1.0))
        if kind == 1:
            # Round the apex within the projected cap, including its knot.
            limit = screen(head(a))[1]
            dist = np.minimum(dist, (yy - limit) * (-1.0 if mirror else 1.0) - 0.008 * ppm)
        margin = np.maximum(margin, dist)
        falloff = {0: 0.078, 1: 0.061, 2: 0.058, 3: 0.064, 4: 0.027}[kind]
        contour = np.maximum(0.0, -dist)
        wgt = np.exp(np.maximum(-60.0, -((contour / (ppm * falloff)) ** 2)))
        # Front-most cloth dominates in sleeve/torso crossings.
        z = cz - rad * smooth_depth(v / np.maximum(pr, 1.0))
        weight = k * wgt * np.exp(np.clip(-8.0 * z, -5.0, 5.0))
        if kind == 0:
            weight *= 0.64 + 0.36 * s(0.08 * ppm, 0.0, v)
        if kind == 1:
            weight *= 1.13
        if kind == 4:
            weight *= 0.53
        valid = weight > 0.000005
        if not valid.any():
            continue
        # The radii are used for depth, not a new diffuse material. Even
        # sub-pixel fibres and their light are carried from this same frame.
        u0 = u[valid][:, None]
        v0 = (viewray[valid] * (base[2] + z[valid, None]) - base) @ M
        a0 = line[0] + u0 * (line[1] - line[0])
        b0 = new[0] + u0 * (new[1] - new[0])
        # Limit tangential parallax near a turned silhouette. The capsule
        # centreline and the paired joints retain the full angular transform.
        amount = {0: 0.69, 1: 0.81, 2: 0.54, 3: 0.48, 4: 0.31}[kind]
        offs = b0 - a0 + amount * ((v0 - a0) @ (rot.T - np.eye(3)))
        d = screen(v0 + offs) - screen(v0)
        total[valid] += weight[valid]
        acc[valid] += d * weight[valid, None]
        zscore[valid] += weight[valid] * z[valid]
    u = np.maximum(total, 0.00001)
    offs = acc / u[:, :, None]
    # Continue only the velocity, not a person's texture, outside the fitted
    # silhouette so it can be safely inverted at a newly visible boundary.
    inside = total > 0.000045
    extend = ndi.distance_transform_edt(~inside, return_distances=False, return_indices=True)
    ext = offs[tuple(extend)]
    offs = np.where(inside[:, :, None], offs, ext)
    if mirror:
        offs *= 0.88
    out = np.array([resize(k, w, h) for k in np.moveaxis(offs, -1, 0)], "f4")
    margin = resize(margin, w, h)
    yy, xx = np.mgrid[y:j, x:i].astype("f4")
    lock = contacts(n, t, xx, yy, ppm, a, mirror)
    blur = ppm * (0.035 if mirror else 0.0215)
    out = ndi.gaussian_filter(out, (0, blur, blur))
    if n in (19, 22):
        # At the catch the handle is very near the sternum in projection.
        # Distribute the pressure correction along the spine so the front of
        # the tunic cannot bulge where a short protected wrist meets the chest.
        pelvis, cap, tip = screen(np.array([a["pelvis"], head(a), a["top"]]))
        throat = screen(hull.torso(PIVOT[None], a))[0]
        hgt = ((yy - pelvis[1]) if mirror else (pelvis[1] - yy)) / ppm
        sign = 1.0 if n == 19 else -1.0
        centre = pelvis[0] + (throat[0] - pelvis[0]) * keep(hgt / 0.53)
        front = s(-0.084, 0.088, sign * (xx - centre) / ppm)
        nearby = s(0.442, 0.222, abs(tip[0] - pelvis[0]) / ppm)
        gate = front * nearby * s(0.171, 0.273, hgt) * s(0.682, 0.472, hgt)
        capmove = (screen(head(b)) - cap) * (0.88 if mirror else 1.0)
        ratio = keep((hgt - 0.203) / 0.572)
        curve = 0.58 * ratio + 0.42 * s(0.0, 1.0, ratio)
        for ch in range(2):
            strength = gate * (0.90 if ch == 0 else 0.60)
            out[ch] += (curve * capmove[ch] - out[ch]) * strength
    out *= lock
    out = ndi.gaussian_filter(out, (0, blur * 0.60, blur * 0.60))
    out *= s(0.0, 0.14, lock)
    # Forearm and hem are constrained; return to zero through guard bands.
    cut = np.minimum(np.minimum(yy - y, j - 1 - yy), np.minimum(xx - x, i - 1 - xx))
    out *= s(1.0, ppm * 0.21, cut)
    # Small broad change on the moving cloth as its normal turns under the key.
    zc = screen(a["pelvis"])
    up = (yy - zc[1]) * (1.0 if mirror else -1.0) / ppm
    light = g * (0.009 * q["twist"] + 0.011 * q["lean"]) * s(-0.22, 0.25, up) * s(0.84, 0.54, up)
    if mirror:
        light *= 0.0
    return box, out, light, margin, ppm


def contacts(n, t, xx, yy, ppm, p, mirror=False):
    def project(pts):
        return project_row(n, t, np.array(pts), mirror)

    shoe = project([p["leg", d][2] for d in (-1, 1)])
    deck = (shoe[:, 1].min() - yy if not mirror else yy - shoe[:, 1].max()) / ppm
    foot = s(0.096, 0.346, deck)
    grip = project([p[-1][-1], p[1][-1]])
    stick = project([p["top"] - 0.045 * p["axis"], p["top"] + p["axis"] * 1.25])
    d_grip, _ = distance(xx, yy, *grip)
    d_pole, _ = distance(xx, yy, *stick)
    hand = s(0.052, 0.227, d_grip / ppm)
    wood = s(0.032, 0.166, d_pole / ppm)
    return ramp(foot * np.minimum(hand, wood))
