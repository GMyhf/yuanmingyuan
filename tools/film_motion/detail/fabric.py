"""Fabric relief in local metres. The render keeps the motion solve, including the V17.5 hem."""

from studio import (
    bell,
    clamp,
    fbm,
    gauss,
    lum,
    mix,
    noise,
    np,
    real,
    region,
    s,
    taper,
)
from register import mapped
from actors import project
from hall_motion import links


def fabric(u, v, phase, load, person):
    """Crease height in metres on a hanging skirt, from the waist downward."""
    h = s(0.0, 0.71, v)
    # Folds diverge from the sash with a lagged lateral motion. Blend the two knee bulges.
    x = (u - 0.012 * h * phase) * (1.0 - 0.28 * h)
    flex = 0.32 * np.sin(6.52 * v + person + load)
    z = np.zeros_like(x)
    for k, (root, a, w, lean, end) in enumerate(
        [
            (-0.158, 0.014, 0.016, -0.039, 0.68),
            (-0.118, 0.010, 0.019, -0.019, 0.63),
            (-0.070, 0.006, 0.013, -0.012, 0.39),
            (-0.037, 0.009, 0.014, -0.013, 0.71),
            (0.037, 0.0105, 0.022, 0.023, 0.79),
            (0.08, 0.007, 0.012, 0.030, 0.47),
            (0.122, 0.015, 0.019, -0.005, 0.65),
            (0.16, 0.010, 0.012, 0.015, 0.28),
        ]
    ):
        ub = (
            root * (1.0 - 0.16 * person)
            + lean * h
            + 0.007 * np.sin(8.0 * v + phase * 0.42 + k * 2.3 + person * 3.0)
        )
        d = (x - ub) / w
        z += (
            a
            * (1.0 + 0.26 * np.sin(k * 6.9 + person + v * 2.8))
            * (bell(d, 1.05) - 0.41 * bell(d + 0.95 + 0.11 * flex, 0.42))
            * s(end + 0.18, end - 0.2, v)
        )
    z += (
        0.00122
        * np.sin(x * 263.0 + flex * 2.0 + np.sin(6.0 * v + x * 2.0 + person))
        * bell(v, 0.12)
    )
    z += 0.009 * bell(x, 0.10) * bell(v - 0.35, 0.22)
    # Bias ripples towards the flexed leg, with a smaller return on the trailing side.
    z += 0.011 * bell(x - 0.07 * load, 0.070) * bell(v - 0.48, 0.121)
    z -= 0.0037 * bell(x + 0.05, 0.115) * bell(v - 0.075 - 0.23 * x, 0.018)
    z += 0.00051 * fbm(x * 53.0 + person * 3.0, v * 15.0, 15 + person)
    return z * (0.68 + 0.18 * bell(v - 0.38, 0.16))


def back(u, v, m, person):
    """Shoulder, shoulder-blade and compressed sleeve shapes for folded hands."""
    q = m["q"]
    ax = np.sqrt(u * u + 0.00001)
    side = np.tanh(u * 28.0)
    ar = 0.186 + 0.224 * (v + 0.29) - 0.75 * (v + 0.21) ** 2 + 0.011 * side * q["arm"]
    slot = ax - ar + 0.038 + 0.005 * np.sin(34.0 * v + person)
    z = 0.011 * bell(ax - 0.092, 0.056) * bell(v + 0.245, 0.102)
    z += 0.012 * bell(ax - 0.134, 0.054) * bell(v + 0.249, 0.064)
    z -= 0.017 * bell(slot, 0.019) * taper(v, -0.32, -0.24, -0.07, 0.004)
    z += 0.027 * bell(slot - 0.055, 0.035) * taper(v, -0.321, -0.24, -0.059, 0.024)
    z -= 0.0048 * bell(slot - 0.042, 0.008) * taper(v, -0.293, -0.207, -0.086, 0.002)
    z += (
        0.0045
        * bell(v + 0.225 + 0.43 * (ax - 0.10) ** 2 + 0.086 * u, 0.017)
        * bell(ax - 0.091, 0.059)
    )
    z -= (
        0.0046
        * bell(v + 0.245 - 0.13 * ax + 0.011 * side * m["q"]["step"], 0.012)
        * bell(ax - 0.099, 0.061)
    )
    z -= (
        0.006
        * bell(v + 0.08 - 0.54 * (ax - 0.07) - 0.011 * side * q["arm"], 0.012)
        * bell(ax - 0.082, 0.073)
    )
    z += 0.004 * bell(v + 0.096 - 0.57 * (ax - 0.07), 0.015) * bell(ax - 0.06, 0.072)
    # Stress creases radiate out from the belt, gathering at the elbow.
    z += (
        0.0038
        * bell(ax - 0.08, 0.067)
        * bell(v + 0.026, 0.096)
        * np.sin(91.0 * (ax - 0.039 * v) + 1.32 * np.sin(9.0 * v + person))
    )
    z += (
        0.003
        * bell(ax - 0.20, 0.050)
        * bell(v + 0.10, 0.075)
        * np.sin(134.0 * v + 31.0 * u + side * q["arm"])
    )
    z += 0.002 * bell(ax - 0.192, 0.065) * bell(v + 0.059, 0.057) * np.cos(83.0 * v + 64.0 * u)
    collar = v + 0.375 - 0.38 * ax
    z += 0.0048 * bell(collar, 0.013) * bell(ax, 0.123)
    root = v + 0.016 + 0.018 * ax
    z += 0.004 * bell(root, 0.009) * bell(ax, 0.154)
    z += 0.00048 * fbm(u * 45.0 + person * 2, v * 31.0 + 2.0 * u, 31 + person)
    return z


def normals(z, ppm):
    # Bound the slope where the effective material chart crosses an occlusion.
    dd, du = np.gradient(gauss(z, max(0.51, ppm * 0.0028)))
    du = np.tanh(du * ppm * 0.95)
    dd = np.tanh(dd * ppm * 0.95)
    return du, dd, 1.0 / np.sqrt(1.0 + du * du + dd * dd)


def hall_light(pic, n, t, hall, amount=1.0):
    rect, X, Y, D, U = mapped(hall, t)
    plate = region(pic, rect)
    original = plate.copy()
    amount = real(amount)
    for b in range(2):
        top, bottom, w, cx, cy = hall.meta[t, b]
        edge = hall.edge[t, b]
        m = links(n, b, t)
        q = m["q"]
        y = (Y - top) / w
        li, ri = [real(np.interp(Y - hall.p.y, np.arange(len(a)), a)) for a in edge]
        dist = np.minimum(X - li, ri - X)
        spread = np.maximum(ri - li, w * 0.066)
        frac = (X - (li + ri) * 0.5) / (spread * 0.5)
        Uc = s(1.0, 0.22, y)
        guide = project(n, b, t, m["p0"])
        center = real(np.interp(Y, guide[::-1, 1], guide[::-1, 0]))
        # The tracked contour is stable at the hem. The spine drives the upper body.
        center = mix(center, (li + ri) * 0.5, 0.18 + 0.29 * s(0.76, 1.24, y))
        waist = mix(top + 0.689 * w, guide[1, 1] + 0.025 * w, 0.66)
        u = (X - center) / w
        v = (Y - waist) / w
        v -= 0.002 + 0.021 * u * q["step"] - 0.24 * u * u * (1.0 - s(0.1, 0.42, v))
        # The sash follows the pelvis. The lower folds follow the knees after the weight shift.
        under = s(-0.013, 0.022, v)
        x = u - (
            0.007 * Uc * q["shoulder"]
            + 0.022 * v * q["step"]
            + 0.018 * under * q["trail"] * s(0.1, 0.52, v)
        )
        x += (
            0.0018 * fbm(x * 13.0, v * 10.0, 16 + b)
            + 0.006 * np.sin(7.0 * v + 6.0 * x + 2.2 * b) * under
        )
        z = mix(back(x, v, m, b), fabric(x, v, q["trail"], q["step"], b), under)
        du, dv, cos = normals(z, w)
        albedo = fbm(x * 35 + v * 1.3, v * 16, -0 + 25 + b)
        warp = noise(x * 104, v * 52 + u * 7, 34 + b)
        grain = 0.053 * albedo + 0.0345 * warp + 0.016 * noise(x * 37 + v * 1.8, v * 126, 30 + b)
        edge_side = np.clip(frac, -1.0, 1.0)
        side = 1 if b == 0 else -1
        luma = lum(original)
        # Keep the original embroidery-free costume. Dark narrow areas include the hanging braid.
        inset = gauss(luma, 2.35)
        braid = bell(u - 0.50 * m["braid"] * s(0.34, 0.73, y), 0.038) * taper(
            y, 0.146, 0.211, 0.74, 0.958
        )
        yarn = bell(v, 0.019) * s(0.215, 0.124, np.abs(x))
        bald = clamp((inset - gauss(luma, 0.9)) / (np.maximum(0.0, inset) + 10) * 2.0)
        protected = np.maximum(0.55 * yarn, 0.83 * braid)
        retain = (1.0 - protected * 0.82) * (1.0 - 0.43 * bald)
        if n == 13:
            # Warm afternoon edge on the left, broad cooler skylight behind the camera.
            key = du * 0.91 - dv * 0.395
            penumbra = 0.25 + 0.75 * clamp(0.42 - 0.38 * edge_side + 0.43 * key)
            body = 14.1 * penumbra + 5.5 * bell(y - 0.415, 0.115) + 2.0 * bell(y - 1.05, 0.19)
            diff = ((27.9 - 3.0 * under) * key - 5.0 * (1.0 - cos)) * cos
            crest = (
                np.power(clamp(1.0 - dist / (0.087 * w)), 2.0) * s(0.05, -0.39, edge_side) * 29.0
            )
            accent = real([1.46, 1.12, 0.75])
            cool = real([0.84, 0.998, 1.185]) if not b else real([1.15, 0.941, 0.739])
            ambient = (body + diff * 0.76 + grain * 41.0)[..., None] * cool
            bounce = ((crest + diff * 0.24) * retain)[..., None] * accent
            added = ambient * retain[..., None] + bounce
            added *= s(159, 38, luma)[..., None]
            # Gloss belongs to the braid, with a tiny moving highlight along the outer strand.
            sheen = (
                bell(u - 0.009, 0.017) * braid * (0.35 + 0.65 * np.cos((y + 0.31 * u) * 218) ** 2)
            )
            added += sheen[..., None] * real([6.5, 5.6, 4.5])
        else:
            # Two banks of lamps turn on in succession; the shadow between the two actors stays cool.
            source = s(22.0, 67.0, t)
            near = s(44.0, 82.0, t)
            exposure = 0.28 + 0.42 * source + 0.30 * near
            outer = -side * edge_side
            key = side * du * 0.907 - 0.43 * dv
            rr = 1.0 - clamp(dist / (0.140 * w))
            warmth = (4.5 + 8.2 * outer + 9.6 * rr) * exposure
            direct = (23.0 * key * exposure + clamp(outer) * 8.0) * cos
            halo = (
                clamp(1.0 - dist / (w * 0.049)) ** 2
                * 26.0
                * (0.51 + 0.49 * source)
                * (0.46 + 0.54 * outer)
            )
            shade = (warmth + direct + halo) * (0.64 + 0.36 * bell(y - 0.46, 0.245))
            fill = (8.2 + 0.95 * source + 3.7 * bell(y - 0.4, 0.15)) * (0.57 + 0.43 * exposure)
            warm = real([1.61, 0.89, 0.39]) if not b else real([1.53, 0.76, 0.32])
            cool = real([0.73, 0.95, 1.19]) if not b else real([0.99, 0.83, 0.74])
            # Vary the colour and the reflected sheen at creases in the upper sleeves.
            fuzz = noise(x * 143.0, v * 122.0, 72 + b)
            sheen = (grain * 41.0 + 1.21 * fuzz) * (0.55 + 0.45 * exposure)
            compression = bell(v + 0.19 + 0.37 * abs(x), 0.061) * clamp(1.0 + du - 0.3 * dv)
            added = (shade + compression * 4.1)[..., None] * warm + (fill + sheen)[..., None] * cool
            added *= retain[..., None] * s(55.0, 18.0, luma)[..., None]
            added *= 0.24 + 0.43 * source + 0.33 * near
            deep = gauss(np.clip(luma, 0, 65), 1.3)
            added *= mix(0.39, 1.0, s(1.0, 7.0, deep))[..., None]
            if b:
                wall = real(s(14, 26, gauss(original[..., 0] - 2.45 * original[..., 1], 1.36)))
            else:
                wall = s(7.2, 17.1, deep) * s(0.53, 0.98, y)
            added *= 1.0 - 0.87 * wall[..., None] * s(19.0, 2.0, dist)[..., None]
        # Fade at the unobserved back of the hem and the actual outline. No coordinates in the set move.
        cloth_mask = (
            s(0.003 * w, 0.025 * w, dist)
            * taper(y, 0.232, 0.308, 1.151, 1.398)
            * s(0.501, 0.249, abs(u))
        )
        cloth_mask *= s(1.423, 1.378, y)
        if n == 21:
            cloth_mask *= s(118.0, 38.0, original[..., 0])
        # The back of the felt cap has a separate weave and catches a strip of light.
        hat = s(0.28, 2.15, dist) * taper(y, 0.004, 0.024, 0.095, 0.118) * s(0.152, 0.083, abs(u))
        angle = np.arcsin(np.clip(edge_side, -1.0, 1.0))
        felt = 1.0 - 0.395 * bell(np.sin(3.0 * angle + 0.13 * b), 0.15)
        if n == 21:
            shine = (
                hat
                * felt
                * (4.0 + exposure * 26.0 * clamp(-edge_side * side - 0.23) * s(0.126, 0.046, y))
            )
            added = added * cloth_mask[..., None] + shine[..., None] * real([1.45, 0.94, 0.51])
        else:
            shine = hat * felt * (3.3 + 6.0 * s(0.096, 0.006, y)) * s(142.0, 31.0, luma)
            added = added * cloth_mask[..., None] + shine[..., None] * real([0.9, 0.94, 1.02])
        plate[:] += amount * gauss(added, 0.71 if n == 13 else 0.86)
    plate[:] = np.maximum(plate, original * 0.60)
