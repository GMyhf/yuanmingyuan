"""Shot 04. Register the stationary bank and the moving boat separately.
All recovery uses neighbours of this take, including the dappled foliage."""

import numpy as np
import v140_rower as hull
from actors import s, unit, view
from boat_camera import boatpose, head, project_row, stage, transform
from boat_motion import rig
from boat_plate import (
    area,
    coord,
    mix,
    over,
    sample_plane,
    shed,
    shift_uv,
    subsample,
    window_weight,
)
from boat_skin import bones, distance
from composite import half, lookup
from kinetics import keep
from media import W
from scipy import ndimage as ndi


def stationary(u, t, x, y, depth):
    if u == t:
        return x, y
    e, a, _, _, l, _sh = stage(4, u)
    f, b, _, _, _, _ = stage(4, t)
    m = view(b - f)
    T = (m @ view(a - e).T).astype("f4")
    mshift = m @ (e - f)
    cx, cy = 959.5, 387.5
    L = W * l / 36.0
    qx, qy = (x - cx) / L, (y - cy) / L
    Z = T[2, 0] * qx + T[2, 1] * qy + T[2, 2] + mshift[2] / depth
    return (
        cx + L * (T[0, 0] * qx + T[0, 1] * qy + T[0, 2] + mshift[0] / depth) / Z,
        cy + L * (T[1, 0] * qx + T[1, 1] * qy + T[1, 2] + mshift[1] / depth) / Z,
    )


def project_shed(t, mirror=False):
    edge = np.linspace(-1.0, 1.0, 33)
    z = 1.642 + 0.13 * (1.0 - abs(edge) ** 1.5) + 0.018 * (1.0 - edge**2)
    a = shed(4, t, np.c_[edge * 0 - 1.02, 0.59 * edge, z], mirror)
    b = shed(4, t, np.c_[edge * 0 - 1.02, 0.59 * edge, z - 0.15], mirror)
    return a[::-1], b[::-1]


# Two independent registrations: one to the fixed garden and one to the boat.
CANON = 86

RECT = (930, 242, 1384, 604)


def depth4(X, Y):
    # Depth from the calibrated parallax of the stanchion, rails, foliage
    # and the second boat. The camera is near, so the planes cannot be shared.
    post = s(1083.0, 1071.0, X) * s(381.0, 403.0, Y)
    rail = s(435.0, 452.0, Y - 0.404 * (X - 1060.0)) * s(1187.0, 1136.0, X)
    front = np.maximum(post, rail)
    return mix(39.0 - s(440.0, 500.0, Y) * 2.7, 24.5 - 0.007 * (Y - 430.0), front)


def regular_plane(t, X, Y):
    # Canonical inverse look-up with one correction for the fitted scene depth.
    d = depth4(X, Y)
    u, v = stationary(t, CANON, X, Y, d)
    dt = depth4(u, v)
    e, a, *_ = stage(4, CANON)
    f, *_ = stage(4, t)
    dz = np.dot(f - e, unit(a - e))
    return stationary(t, CANON, X, Y, dt - dz)


def roofuv(t, X, Y):
    aa, bb = project_shed(t)
    u = np.interp(X, aa[:, 0], np.linspace(0.0, 188.0, len(aa)))
    top = np.interp(X, aa[:, 0], aa[:, 1])
    floor = np.interp(X, bb[:, 0], bb[:, 1])
    return u, (Y - top) * 27 / (floor - top)


def roofover(t, u, v):
    aa, bb = project_shed(t)
    knots = np.linspace(0.0, 188.0, len(aa))
    x = np.interp(u, knots, aa[:, 0])
    y = np.interp(u, knots, aa[:, 1])
    h = np.interp(u, knots, bb[:, 1]) - y
    return x, y + v * h / 27.0


def capsule_silhouette(t, X, Y):
    pose = rig(4, t)
    p = pose[0]
    base, M, l, c = transform(4, t)
    ppm = l / base[2]
    result = np.full_like(X, -100.0, dtype="f4")
    for line, _, r, _, k, kind in bones(4, pose):
        q = base + line @ M.T
        uv = q[:, :2] * l / q[:, 2:] + c
        j, u = distance(X, Y, *uv.astype("f4"))
        radius = r[0] + u * (r[1] - r[0])
        dist = radius * ppm - j
        if kind == 1:
            crown = project_row(4, t, head(p))[1] + 2
            dist = np.minimum(dist, Y - crown)
        if kind == 0 and line[1, 2] > 1.18:
            top = project_row(4, t, hull.torso(np.array([[0.0, 0.0, 1.365]]), p))[0, 1]
            dist = np.minimum(dist, Y - top)
        result = np.maximum(result, dist)
    return result


def source_visibility(t, X, Y):
    # Exclude the performer and the moving oar from candidate texture samples.
    p = boatpose(t)
    shaft = project_row(4, t, [p["top"], p["top"] + p["axis"] * 1.6])
    d, _ = distance(X, Y, *shaft)
    return s(5.0, 10.0, d) * s(-1.0, -5.0, capsule_silhouette(t, X, Y))


def static_visibility(t, X, Y):
    a, _b = project_shed(t)
    top = np.interp(X, a[:, 0], a[:, 1])
    roof = s(a[0, 0] - 4.0, a[0, 0] + 1.0, X) * s(top - 4.0, top, Y) * s(406.0, 393.0, Y)
    roof = np.maximum(
        roof, s(a[-1, 0] - 15.0, a[-1, 0] + 2.0, X) * s(308.0, 341.0, Y) * s(417.0, 395.0, Y)
    )
    pil = 0.0
    for v in [-0.50, 0.50]:
        pole = shed(4, t, [[-0.92, v, 1.66], [-0.92, v, 0.27]])
        dist, _ = distance(X, Y, *pole)
        pil = np.maximum(pil, s(11.0, 5.0, dist))
    # The long side rail is fixed on the boat. Avoid registering it with
    # the distant hull or masonry behind it.
    pil = np.maximum(
        pil, s(a[0, 0] + 15, a[0, 0] + 29, X) * s(13.0, 5.0, abs(Y - 501.0 - (top - 344.0) * 0.18))
    )
    return 1.0 - np.maximum(roof, pil)


def accumulate(values, vis):
    den = vis.sum(axis=0)
    first = np.sum(vis * values, axis=0) / np.maximum(0.004, den)
    # Robust mean at sub-pixel alignments. Shadows or a passing oar are outliers.
    for scale in (18.0, 9.0):
        w = vis / (1.0 + np.square((values - first) / scale))
        first = np.sum(values * w, axis=0) / np.maximum(0.0001, w.sum(axis=0))
    return first, den


def fill(a, den):
    good = den > 0.22
    nearest = ndi.distance_transform_edt(~good, return_distances=False, return_indices=True)
    nn = a[tuple(nearest)]
    soft = ndi.gaussian_filter(nn, 2.6)
    return mix(soft, nn, s(0.02, 1.6, den))


def make_clean(p):
    from lantern_plate import fillrow

    ax, ay, bx, by = RECT
    yy, xx = np.mgrid[ay:by, ax:bx].astype("f4")
    d = depth4(xx, yy)
    u, v = np.meshgrid(np.arange(189, dtype="f4"), np.arange(-8.0, 62.0, dtype="f4"))
    times = list(range(48, 168, 4)) + [167]
    bank = [[] for _ in range(3)]
    roof = [[] for _ in range(3)]
    w1 = []
    w2 = []
    for t in times:
        # Coarse visibility for the bank, full precision for canopy strips.
        x, y = stationary(CANON, t, xx, yy, d)
        weight = source_visibility(t, x[::3, ::3], y[::3, ::3]) * static_visibility(
            t, x[::3, ::3], y[::3, ::3]
        )
        weight = lookup(weight, (xx - ax) / 3, (yy - ay) / 3)
        weight *= np.exp(-(((t - CANON) / 81.0) ** 2))
        fx, fy = roofover(t, u, v)
        cover = source_visibility(t, fx.astype("f4"), fy.astype("f4"))
        w1.append(weight.astype("f4"))
        w2.append(cover.astype("f4"))
        for ch in range(3):

            def conv(a, ch=ch):
                return a if not ch else half(a)

            bank[ch].append(sample_plane(p, t, ch, conv(x), conv(y)))
            roof[ch].append(sample_plane(p, t, ch, fx, fy))
    a = np.array(w1)
    b = np.array(w2)

    def shrink(a):
        return (a[:, ::2, ::2] + a[:, ::2, 1::2] + a[:, 1::2, ::2] + a[:, 1::2, 1::2]) * 0.25

    output = {}
    for ch in range(3):
        z, n = accumulate(np.asarray(bank[ch]), a if ch == 0 else shrink(a))
        output["bank" + str(ch)] = fill(z, n).astype("f4")
        if not ch:
            output["seen"] = n
        z, n = accumulate(np.asarray(roof[ch]), b)
        z = fillrow(z, n > 0.12)
        output["roof" + str(ch)] = z.astype("f4")
        if not ch:
            output["open"] = n
    return output


def background4(data, t, X, Y):
    x0, y0, _, _ = RECT
    u, v = regular_plane(t, X, Y)
    xx, yy = roofuv(t, X, Y)
    a, _b = project_shed(t)
    left = a[0, 0]
    under = a[0, 1] + 26.8 + 0.064 * (X - left) + 1.95 * s(left + 8.0, left + 23.0, X)
    fabric = s(-1.3, 1.2, yy) * s(left - 1.55, left + 0.7, X) * s(under + 1.3, under - 1.1, Y)
    pole = shed(4, t, np.array([[-0.92, 0.50, 1.6], [-0.92, 0.50, 0.27]]))
    pxy, _pos = distance(X, Y, *pole)
    post = s(6.0, 2.1, pxy) * s(under - 4.0, under + 0.5, Y)
    color = []
    for ch in range(3):
        q = 1 + int(ch > 0)

        def pick(z, ch=ch):
            return shift_uv(ch, z)

        xpatch = (pick(u) - x0 + 0.5) / q - 0.5
        ypatch = (pick(v) - y0 + 0.5) / q - 0.5
        bank = lookup(data["bank" + str(ch)], xpatch, ypatch, 1)
        shade = data["roof" + str(ch)]
        shade = ndi.gaussian_filter(shade, (0.55, 1.05))
        # A strip of this rig stays directly behind the bright shoulder in
        # every thrust. Interpolate along the *same* canopy fold from both sides.
        k = np.arange(shade.shape[1], dtype="f4")[None, :]
        shade = mix(
            shade,
            mix(shade[:, 26:27], shade[:, 70:71], keep((k - 26.0) / 44.0)),
            s(26.0, 38.0, k) * s(70.0, 58.0, k),
        )
        E = lookup(shade, pick(xx), pick(yy) + 8.0, 1)
        # Some narrow strips are obscured in all frames. Continue the same
        # diffuse cloth horizontally and the dark underside below it.
        cap = np.clip(E, [42.0, 126.0, 113.0][ch], [75.0, 146.0, 127.0][ch])
        E = mix(E, cap, pick(s(32.0, 26.0, yy) * s(95.0, 75.0, xx)))
        umbra = np.clip(E, [18.0, 123.0, 125.0][ch], [31.0, 131.0, 135.0][ch])
        E = mix(E, umbra, pick(s(27.0, 31.0, yy)))
        E = mix(E, [25.0, 126.0, 129.0][ch], pick(s(48.0, 39.0, xx) * s(27.0, 32.0, yy)))
        back = mix(bank, E, pick(fabric))
        back = mix(back, [31.0, 122.0, 133.0][ch], pick(post))
        color.append(back.astype("f4"))
    return color, fabric, post, under


def contour4(t, X, Y, mask, source, back, u, v, blue, inside):
    """Find the continuous outside contour, keeping the directional sun rim
    and the edge of the hat. Guide with the observed silhouette, not the rail."""
    h, w = source.shape
    p = boatpose(t)
    _x0, y0 = project_row(4, t, head(p)) - [X[0, 0], Y[0, 0]]
    f = max(0, int(y0 + 0.5))
    k = min(h, int(y0 + 215))
    rows = np.arange(f, k)
    coarse = mask[rows] > 0.48
    valid = coarse.any(axis=1)
    if valid.sum() < 18:
        return mask
    light = ndi.gaussian_filter(source, 0.81)
    grad = np.hypot(*np.gradient(light))
    gradB = np.hypot(*np.gradient(ndi.gaussian_filter(back, 1.0)))
    street = s(4.0, 26.0, gradB)
    priors = []
    for side in (-1, 1):
        actual = coarse.argmax(1) if side < 0 else w - 1 - coarse[:, ::-1].argmax(1)
        pred = np.interp(rows, rows[valid], actual[valid])
        pred = ndi.gaussian_filter1d(pred, 2.1)
        near = rows - y0
        dif = np.arange(-12, 12.01, 0.75, dtype="f4")
        pos = pred[:, None] + dif
        ys = np.broadcast_to(rows[:, None], pos.shape)

        def read(a, z=0.0, pos=pos, ys=ys):
            return lookup(a, pos + z, ys)

        G = read(grad)
        env = read(street)
        A = read(light, side * 1.55)
        B = read(light, -side * 1.55)
        ai = read(mask, -side * 2.35)
        ao = read(mask, side * 2.35)
        qi = read(blue, -side * 2.15)
        qo = read(blue, side * 2.15)
        amp = np.log1p(G / 3.0) + 0.54 * np.log1p(abs(A - B) / 10.0)
        amp += 0.37 * (ai - ao) + 0.48 * (qi - qo)
        amp += 0.34 * s(68.0, 36.0, B) - 0.18 * env
        # Hair is nearly black, even when the cloth behind it is also blue.
        cap = s(64.0, 44.0, near)[:, None]
        amp += cap * 0.82 * (s(44.0, 24.0, B) - s(44.0, 24.0, A))
        if side == 1:
            amp += s(122.0, 71.0, near)[:, None] * (s(92.0, 150.0, B) - s(94.0, 151.0, A)) * 0.61
        diff = s(0.0, 9.0, abs(read(light, -side * 3.0) - read(back, -side * 3.0)))
        amp += diff * 0.30
        # Keep a wider search around the sleeves than the rotating cap.
        sig = np.interp(
            near, [0, 10, 30, 59, 80, 117, 155, 190], [2.1, 3.8, 3.8, 4.0, 5.8, 5.8, 4.5, 4.4]
        )
        cost = (0.57 * (dif / sig[:, None]) ** 2 - amp).astype("f4")
        width = len(dif)
        r = 4
        paths = np.arange(width)[None, :] + np.arange(-r, r + 1)[:, None]
        penalty = 0.151 * np.arange(-r, r + 1, dtype="f4")[:, None] ** 2
        penalty = np.where((paths < 0) | (paths >= width), 1.0e4, penalty)
        paths = np.clip(paths, 0, width - 1)
        prev = np.empty_like(cost, dtype="i2")
        stack = cost[0].copy()
        for y in range(1, len(rows)):
            trial = stack[paths] + penalty
            prev[y] = np.argmin(trial, axis=0) - r
            stack = cost[y] + np.min(trial, axis=0)
        j = stack.argmin()
        result = np.empty(len(rows), "f4")
        for y in range(len(rows) - 1, -1, -1):
            result[y] = dif[j]
            if y:
                j += prev[y, j]
        fitted = pred + ndi.gaussian_filter1d(result, 0.84)
        priors.append(fitted)
    le, ri = priors
    xx = np.arange(w)[None, :]
    dv = np.minimum(
        (xx - le[:, None]) / np.hypot(1.0, np.gradient(le))[:, None],
        (ri[:, None] - xx) / np.hypot(1.0, np.gradient(ri))[:, None],
    )
    cover = s(-0.92, 1.26, dv)
    # Below the grip the coat and sleeve can have separate silhouettes.
    weight = s(2.25, 9.4, rows - y0) * s(198.0, 142.0, rows - y0)
    mask[rows] = mix(mask[rows], cover, weight[:, None])
    return mask


def exposure4(t, box, delta, src, bg, xy, D, fabric):
    X, Y = xy
    obs = area(src[0], box).astype("f4")
    # foreground cues: dark hair, blue sleeve, rim-lit cap. Estimate opacity
    # against the registered set; soft support near mixed pixels is important.
    b = bg[0]
    y, x = np.mgrid[: obs.shape[0], : obs.shape[1]].astype("f4")

    def up(f):
        return lookup(f, (x - 0.5) / 2.0, (y - 0.5) / 2.0)

    u, v = [up(area(src[c], subsample(box, 2))) for c in [1, 2]]
    ub, vb = [up(bg[c]) for c in [1, 2]]
    dy = obs - b
    du = u - ub
    dv = v - vb
    err = np.sqrt(dy**2 + 2.7 * (du**2 + dv**2))
    a = boatpose(t)
    top = project_row(4, t, head(a))
    actor = s(132.0, 141.0, u) * s(127.0, 120.0, v)
    navy = actor * s(68.0, 44.0, obs)
    edge = ndi.gaussian_filter(err, 0.82)
    inside = s(-3.75, 3.1, D) * s(top[1] - 0.25, top[1] + 4.5, Y)
    trial = s(6.0, 20.0, edge)
    base = s(9.0, 34.0, err)
    solid = s(4.5, 10.0, D) * s(50.0, 33.0, obs)
    black = s(50.0, 28.0, obs)
    deep = keep((b - obs) / np.maximum(3.0, b - np.clip(ndi.minimum_filter(obs, 5) + 1.0, 18.0, 54.0)))
    key = mix(base, deep, s(69.0, 142.0, b) * s(-2.0, 8.0, b - obs))
    prior = inside * 0.45 + trial * 0.36 + black * 0.19
    mask = mix(prior, key, s(13.0, 41.0, edge) * 0.89 + 0.07)
    # Suppress the blue fabric of the stationary roof where that plate is
    # itself the better match. A dark cap can have a bright rim on one side.
    conf = 1.0 - s(2.5, 12.0, edge)
    mask = mix(mask, 0.0, conf * (1.0 - solid))
    mask = np.maximum(mask, solid)
    mask = np.maximum(mask, navy * s(-1.0, 6.0, D) * (1.0 - 0.68 * fabric))
    mask = np.maximum(mask, s(0.5, 5.0, D) * s(13.0, 27.0, edge) * s(87.0, 48.0, obs))
    mask *= s(-4.1, 0.25, D) * s(top[1] - 0.3, top[1] + 2.95, Y)
    # The tunic, cap, face, and gloves are opaque. Do not infer transparency
    # merely because the local shirt tone happens to match the wall behind it.
    test = ndi.gaussian_filter(mask, 1.15)
    support = (
        (test > 0.53)
        | (D > 7.0)
        | ((D > 2.8) & (test > 0.26))
        | ((D > -0.3) & (test > 0.31) & (navy > 0.4))
    )
    support = ndi.binary_fill_holes(ndi.binary_closing(support, iterations=3))
    zones, nc = ndi.label(support)
    if nc > 1:
        nz = np.bincount(zones.ravel())
        nz[0] = 0
        support = zones == np.argmax(nz)
    signed = ndi.distance_transform_edt(support) - ndi.distance_transform_edt(~support)
    signed = ndi.gaussian_filter(signed, 1.0)
    mask = mix(mask, s(-0.9, 1.8, signed), 0.62)
    mask = np.maximum(mask, s(-0.1, 1.42, signed))
    mask *= s(-2.6, -1.0, signed)
    mask = contour4(t, X, Y, mask, obs, b, u, v, navy, inside)
    return np.clip(mask, 0.0, 1.0).astype("f4")


def screen4(scene, t, box, delta, D, U, src, buff):
    if not hasattr(scene, "launch"):
        scene.launch = make_clean(scene.p)
    p = scene.p
    X, Y = coord(p, box)
    dx, dy = delta[:2]
    bg, fabric, _post, _under = background4(scene.launch, t, X, Y)
    alpha = exposure4(t, box, delta, src, bg, (X, Y), D, fabric)
    stationary = s(0.095, 0.0, alpha) * s(1.8, -1.4, D)
    for ch in range(3):
        old = area(src[ch], subsample(box, 1 + int(ch > 0))).astype("f4")
        bg[ch] = mix(bg[ch], old, shift_uv(ch, stationary))
    # Retain fine grain inside the cloth; register the background only near its
    # moving outline. The final frame of the preceding dissolve is protected.
    active = s(45, 52, t) * window_weight(dx, dy) * s(545.0, 507.0, Y)
    over(buff, src, box, delta, bg, alpha, active, tone=False)
    safe = s(-0.1, -2.4, np.maximum(D, U))
    dst = lookup(alpha, X - X[0, 0] + dx, Y - Y[0, 0] + dy)
    protected = s(0.39, 0.006, np.maximum(alpha, dst))
    safe = np.maximum(safe, protected * s(1.55, -2.1, np.maximum(D, U)))
    for ch in range(3):
        old = area(src[ch], subsample(box, 1 + int(ch > 0))).astype("f4")
        buff[ch] += shift_uv(ch, safe) * (old - buff[ch])
