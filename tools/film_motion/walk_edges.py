"""Fit animated coat outlines to the existing footage. Coordinates stay in native video pixels."""

import numpy as np
from actors import predict, project, s
from registration import joints
from scipy import ndimage as ndi
from scipy.interpolate import PchipInterpolator
from scipy.ndimage import gaussian_filter1d as g1
from scipy.ndimage import map_coordinates as sample


def PCH(t, v, x):
    return PchipInterpolator(np.maximum.accumulate(np.asarray(t)) + np.arange(len(t)) * 0.003, v)(
        np.clip(x, t[0], t[-1])
    )


def contour(n, b, t):
    # Endpoint features taken from each projected cap and collar, not an upright screen rectangle.
    q = project(n, b, t, joints(n, b, t))
    _a, c, h, _e, _k, f = predict(n, b, t)[:6]
    ppm = project(n, b, t, [[0, 0, 0]])[0, 1] - project(n, b, t, [[0, 0, 1]])[0, 1]
    capx, capy = q[0]
    w = ppm
    # Film camera and garment differ slightly from the reference pose.
    if n == 21:
        adjust = np.array([0.3 - 2 * s(65, 116, t), -4.4 + s(0, 114, t) * (10.6 if b == 0 else 9.0)])
    else:
        adjust = np.array([0.3 if b == 0 else 0.0, 0.45])
    pts = []
    for i, side in enumerate((-1.0, 1.0)):
        head = q[1 + i]
        arm = q[4 + 4 * i]
        elbow = q[5 + 4 * i]
        hip = q[12 + i]
        seam_x = head[0]
        outline = [
            (capx, capy),
            (capx + 0.033 * w * side, capy + 0.012 * w),
            (seam_x - 0.016 * w * side, capy + 0.049 * w),
            (seam_x, head[1] + 0.012 * w),
            (seam_x - 0.008 * w * side, head[1] + 0.038 * w),
            (c[0] + side * 0.077 * w, c[1] + 0.068 * w),
            (h[0] + side * 0.047 * w, h[1] - 0.031 * w),
            (h[0] + side * 0.060 * w, h[1] + 0.016 * w),
            (arm[0] - 0.035 * side * w, arm[1] - 0.065 * w),
            (arm[0] + 0.044 * side * w, arm[1] - 0.038 * w),
            (elbow[0] + 0.033 * side * w, elbow[1] - 0.098 * w),
            (elbow[0] + 0.058 * side * w, elbow[1] - 0.008 * w),
            (elbow[0] + 0.044 * side * w, elbow[1] + 0.043 * w),
            (hip[0] + side * 0.035 * w, hip[1] - 0.004 * w),
            (hip[0] + side * 0.008 * w, hip[1] + 0.024 * w),
            (f[0] + side * 0.184 * w, f[1] + 0.014 * w),
            (q[17, 0] + side * 0.222 * w, q[17, 1] - 0.441 * w),
            (q[17, 0] + side * 0.246 * w, q[17, 1] - 0.222 * w),
            (q[17, 0] + side * 0.269 * w, q[17, 1] + 0.009 * w),
            (q[17, 0] + side * 0.273 * w, q[17, 1] + 0.105 * w),
        ]
        pts.append(np.array(outline) + adjust)
    return np.array(pts), ppm


def sample2(a, X, Y, order=1):
    return sample(a, (Y, X), order=order, mode="nearest", prefilter=False)


def views(P, t):
    # Gentle gain normalisation for the night exterior.
    yy = P.get(t)[0]
    l = yy.astype("f4")
    l = (np.sqrt(np.maximum(2.0, l - 11.0)) * 15.0).astype("f4")
    bw = 0.7 if P.n == 13 else 1.0
    L = ndi.gaussian_filter(l, bw)
    grad = np.hypot(*np.gradient(L))
    return L, grad


def capshift(P, t, r, w, l, g):
    # Match the two sides and crown jointly, s.t. the cap is a rigid volume.
    n = P.n
    z = (r[0, 0, 1] + 0.004 * w) + np.linspace(0, 0.209, 31) * w
    X = np.array([PCH(a[:, 1], a[:, 0], z) for a in r])
    X = X.ravel() - P.x
    Y = np.tile(z, 2) - P.y
    R = 5 if n == 13 else 8
    yy, xx = np.mgrid[-R : R + 1, -R : R + 1].astype("f4")
    X0 = X[None, None, :] + xx[:, :, None]
    Y0 = Y[None, None, :] + yy[:, :, None]
    wgt = sample2(g, X0, Y0)
    cost = np.mean(np.log1p(wgt / 2.0), 2)
    centre = sample2(l, X0, Y0)
    shifted = sample2(
        l, X0 + np.where(np.arange(len(X0[0, 0])) < len(z), 1.0, -1.0)[None, None, :] * (w * 0.020), Y0
    )
    cost += np.clip((centre - shifted) * 0.022, -0.40, 0.5).mean(2)
    cost -= ((xx / R) ** 2 + (yy / R) ** 2) * 0.136
    i, j = np.unravel_index(cost.argmax(), cost.shape)
    return np.array([xx[i, j], yy[i, j], cost[i, j]])


def head_fixes(P):
    r = []
    for t in range(P.nt):
        u, v = views(P, t)
        item = []
        for b in (0, 1):
            h, w = contour(P.n, b, t)
            item.append(capshift(P, t, h, w, u, v))
        r.append(item)
    r = np.array(r)
    center = ndi.median_filter(r[:, :, :2], size=(9, 1, 1))
    center = g1(center, 2.55, axis=0)
    return center + 0.4 * g1(np.clip(r[:, :, :2] - center, -1.9, 1.9), 1.1, axis=0)


def prior(P, t, b, fix):
    r, w = contour(P.n, b, t)
    R = r.copy()
    weight = s(0.90 * w, 0.30 * w, R[:, :, 1] - r[0, 0, 1])
    R += weight[:, :, None] * fix[t, b]
    return R, w


def seam(guide, w, L, G, xorg, yorg, side, yy, n):
    # Least-cost continuous contour. The search corridor follows anatomical vertices.
    rows = yy - yorg
    pred = PCH(guide[:, 1], guide[:, 0], yy) - xorg
    hl = np.maximum(yy - guide[0, 1], 0) / w
    R = round(w * 0.111)
    offsets = np.arange(-R, R + 1).astype("f4")
    grid = pred[:, None] + offsets

    def get(buf, shift):
        return sample2(buf, grid + shift, np.broadcast_to(rows[:, None], grid.shape))

    d = get(G, 0.0)
    dif = get(L, side * 1.65) - get(L, -side * 1.65)
    amp = np.log1p(d / 2.8) + 0.56 * np.log1p(abs(dif) / 8.0)
    if n == 13 and side == -1:
        # Track the outside of a hot rim on the sunward side.
        hot = np.clip((get(L, -1.83) - 126) / 47.0, 0, 1)
        inside = np.clip((get(L, 1.1) - 136) / 36.0, 0, 1)
        amp += 0.9 * (inside - hot) * s(0.8, 0.68, hl)[:, None]
    # Looser for the moving hem than the tightly fitted hat.
    sig = np.interp(
        hl,
        [0, 0.20, 0.29, 0.36, 0.5, 0.56, 0.70, 0.9, 1.3, 1.6],
        [0.016, 0.018, 0.020, 0.042, 0.026, 0.022, 0.030, 0.018, 0.042, 0.071],
    )
    sig = np.maximum(sig * w, 1.95)
    penalty = 0.95 * (offsets[None, :] / sig[:, None]) ** 2
    cost = (penalty - amp).astype("f4")
    # Integrate in y. Penalty on changes from the projected outline allows
    # a coat to breathe while suppressing column/lantern edges beyond it.
    width = len(offsets)
    r = 3
    nodes = np.arange(width)[None, :] + np.arange(-r, r + 1)[:, None]
    step = 0.335 * (np.arange(-r, r + 1)[:, None] ** 2).astype("f4")
    step = step + np.where((nodes < 0) | (nodes >= width), 1.0e4, 0).astype("f4")
    nodes = np.clip(nodes, 0, width - 1)
    mat = np.empty_like(cost, dtype="i2")
    values = cost[0].copy()
    for y in range(1, len(yy)):
        v = values[nodes] + step
        mat[y] = np.argmin(v, axis=0) - r
        values = cost[y] + np.min(v, axis=0)
    j = values.argmin()
    out = np.empty(len(yy), dtype="f4")
    for y in range(len(yy) - 1, -1, -1):
        if 0 < j < width - 1:
            p, c, q = cost[y, j - 1 : j + 2]
            a = np.clip(0.5 * (p - q) / max(0.75, p - 2 * c + q), -0.45, 0.45)
        else:
            a = 0.0
        out[y] = offsets[j] + a
        if y:
            j += mat[y, j]
    return pred + xorg, g1(out, 0.74)


def solve(P):
    n = P.n
    fix = head_fixes(P)
    h = P.ymax - P.y
    yall = np.arange(P.y, P.ymax)
    baseline = np.empty((P.nt, 2, 2, h), "f4")
    lifted = np.empty_like(baseline)
    info = np.empty((P.nt, 2, 5), "f4")
    for t in range(P.nt):
        L, G = views(P, t)
        for b in (0, 1):
            guide, w = prior(P, t, b, fix)
            top = guide[0, 0, 1]
            end = guide[0, -2, 1]
            info[t, b] = top, end, w, *fix[t, b]
            choose = (yall >= np.floor(top)) & (yall <= end + 0.006 * w)
            for i, side in enumerate((-1, 1)):
                ys = yall[choose]
                pr, de = seam(guide[i], w, L, G, P.x, P.y, side, ys, n)
                baseline[t, b, i] = np.interp(yall, ys, pr)
                lifted[t, b, i] = np.interp(yall, ys, de)
    # Temporal regularisation in cap-relative and sash-relative coordinates.
    smooth = np.empty_like(lifted)
    z = np.linspace(0, 1, 360)
    for b in (0, 1):
        for i in (0, 1):
            stage = np.array(
                [
                    np.interp(top + z * (bottom - top), yall, d)
                    for (top, bottom, *_), d in zip(info[:, b], lifted[:, b, i])
                ]
            )
            keep = ndi.median_filter(stage, size=(5, 1))
            ramp = g1(keep, 1.15, axis=0)
            stage = ramp + 0.56 * np.clip(stage - ramp, -2.8, 2.8)
            for t in range(P.nt):
                a, c = info[t, b, :2]
                smooth[t, b, i] = np.interp(yall, a + (c - a) * z, stage[t])
    edges = baseline + smooth
    # A pixel can only belong to a single attendant. Enforce left-to-right ordering.
    for b in (0, 1):
        mid = edges[:, b].mean(axis=1)
        edges[:, b, 0] = np.minimum(edges[:, b, 0], mid - 0.4)
        edges[:, b, 1] = np.maximum(edges[:, b, 1], mid + 0.4)
    sep = 0.5 * (edges[:, 0, 1] + edges[:, 1, 0])
    edges[:, 0, 1] = np.minimum(edges[:, 0, 1], sep)
    edges[:, 1, 0] = np.maximum(edges[:, 1, 0], sep)
    return edges, info
