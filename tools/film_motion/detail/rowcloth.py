"""Boatman's worn cotton, fitted to the shoulders, both sleeves and tied legs."""

from studio import (
    H,
    bell,
    clamp,
    fbm,
    gauss,
    grid,
    lum,
    math,
    mix,
    noise,
    np,
    real,
    region,
    s,
    taper,
)
from boat_camera import project_row, transform
from boat_motion import rig
from boat_skin import points
from fabric import fabric, normals
from headlight import finish


def capsule(X, Y, a, b, ppm):
    x, y = X - a[0], Y - a[1]
    dx, dy = b - a
    long = max(math.hypot(dx, dy), 0.05 * ppm)
    t = (dx * x + dy * y) / long**2
    dd = np.hypot(x - clamp(t) * dx, y - clamp(t) * dy) / ppm
    return dd, t, (dy * x - dx * y) / (ppm * long)


def coat(pic, n, t, strength=1.0):
    if strength <= 0:
        return
    _, p, _, q, _ = rig(n, t)
    _, M, lens, _ = transform(n, t)
    ppm = lens / transform(n, t)[0][2]

    def proj(pts):
        return project_row(n, t, pts)

    z = np.array([0.51, 0.55, 0.655, 0.76, 0.904, 0.98, 1.08, 1.16, 1.22, 1.305, 1.38, 1.4])
    line = proj(points(p, z))
    front = 1 if n in (4, 19) else -1
    arm = proj(np.array(p[front]))
    x0 = np.int32(np.min(np.concatenate([line[:, 0], arm[:, 0]])) - 0.34 * ppm)
    x1 = np.int32(np.max(np.concatenate([line[:, 0], arm[:, 0]])) + 0.28 * ppm)
    y0 = np.int32(line[-1, 1] - 0.10 * ppm)
    y1 = min(H, int(line[0, 1] + 0.445 * ppm))
    box = (x0, y0, x1, y1)
    X, Y = grid(box)
    plate = region(pic, box)
    old = plate.copy()
    luma = lum(old)
    lift = gauss(luma, 0.89)
    R, G, B = old.transpose(2, 0, 1)
    # Centre-line parameter, progressively carried by the breast, waist, then the hem.
    dy = real(np.interp(Y, line[::-1, 1], z[::-1])) - np.maximum(Y - line[0, 1], 0.0) / ppm
    u = (X - real(np.interp(Y, line[::-1, 1], line[::-1, 0]))) / ppm
    v = 1.0 - dy
    middle = s(1.03, 0.68, dy)
    u -= 0.016 * middle * q["flex"] + 0.002 * q["twist"]
    v += 0.048 * front * u - 0.08 * u * u + 0.025 * u * q["push"]
    th = np.sqrt(u**2 + 0.0001)
    width = real(
        np.interp(
            dy,
            [0.50, 0.63, 0.93, 1.06, 1.23, 1.31, 1.379, 1.41],
            [0.206, 0.19, 0.165, 0.148, 0.149, 0.135, 0.074, 0.046],
        )
    )
    if n == 19:
        width *= 0.84
    end = 0.52 if n == 4 else 0.56
    body = taper(dy, end - 0.038, end + 0.054, 1.335, 1.397) * s(width + 0.028, width - 0.026, th)
    # Body: bent over the oar, folds from the shoulder blade to the near side of the belt.
    sleeve = front * u
    bias = 0.15 * q["push"] - 0.32 * q["flex"]
    dist = u - 0.024 * v
    upper = 0.015 * bell(dist, 0.082) * bell(v + 0.227, 0.083)
    upper -= 0.0085 * bell(v + 0.063 - 0.4 * sleeve - 0.5 * sleeve**2, 0.013) * bell(dist, 0.077)
    upper += 0.0067 * bell(v + 0.089 - 0.36 * sleeve, 0.020) * bell(dist, 0.104)
    upper += 0.0062 * bell(v + 0.20 - 0.63 * sleeve - 0.14 * th, 0.023) * bell(dist - 0.002, 0.146)
    upper -= 0.0046 * bell(v + 0.17 - 0.54 * sleeve, 0.009) * bell(dist - 0.04, 0.087)
    upper += (
        0.0022
        * bell(v + 0.072, 0.069)
        * np.sin(106 * u + 19 * v + 1.33 * np.cos(11.8 * v + 12.0 * u) + bias + 2.0 * u)
    )
    upper += 0.0055 * bell(v + 0.33 - 0.37 * th, 0.008)
    panel = (
        u * (1.04 + 0.098 * v)
        + 0.0109 * np.sin(9.0 * v + 10.0 * u + 0.3)
        + 0.031 * v * (0.54 + q["flex"] + 2 * u)
        + 0.0011 * fbm(u * 13, v * 11, 5)
    )
    lower = 0.76 * fabric(panel, v * 0.98, q["move"] * 0.76, q["flex"], 0)
    lower -= 0.0046 * bell(v - 0.26 + 0.84 * u, 0.021) * bell(u - 0.113, 0.075)
    lower += 0.0061 * bell(v - 0.232 + 0.79 * u, 0.018) * bell(u - 0.095, 0.081)
    lower += 0.0042 * bell(v - 0.091 - 0.27 * u, 0.016) * bell(u + 0.076, 0.067)
    lower += 0.006 * bell(v - 0.395 - 0.16 * front * u, 0.014)
    lower += 0.003 * bell(v - 0.428 - 0.15 * front * u, 0.005)
    belt = bell(v + 0.003, 0.022)
    zcloth = mix(upper, lower, s(-0.03, 0.015, v)) - 0.0075 * belt
    du, dv, cos = normals(zcloth, ppm)
    key = (-front * du - 0.33 * dv) * cos if n == 4 else (du - 0.44 * dv) * cos
    wrap = clamp(0.5 + (front * u / width) * (0.48 if n == 4 else -0.35))
    # Albedo and nap in fixed garment space, with no screen-anchored grain.
    weave = fbm(u * 35.0, v * 13.0 + u, 0) * 0.058 + noise(u * 130.0, v * 77.0, 2) * 0.028
    bodyvalue = (
        7.8
        + 10.0 * wrap**1.6
        + 6.4 * bell(v + 0.211, 0.115)
        + (29.0 - 7.0 * middle) * key
        + weave * 71.0
    )
    bodyvalue *= 1.0 - 0.81 * belt
    upperarm, elbow, wrist, grip = arm
    # A different parameterization for each arm segment. Elbow folds follow the bending angle.
    d0, k0, p0 = capsule(X, Y, upperarm, elbow, ppm)
    d1, k1, p1 = capsule(X, Y, elbow, wrist, ppm)
    w0 = 0.082 + 0.012 * bell(k0 - 0.24, 0.34)
    w1 = 0.089 - 0.043 * clamp(k1)
    joint = bell(k0 - 0.91, 0.28)
    arm_mask = np.maximum(s(w0 + 0.01, w0 - 0.023, d0), s(w1 + 0.007, w1 - 0.017, d1))
    fore = s(-0.029, 0.025, d0 - d1 + 0.01)
    along = mix(k0 * 0.269 - 0.269, k1 * 0.237, fore)
    side = mix(p0, p1, fore)
    longside = side + 0.012 * np.sin(12.0 * along + 0.27) * joint
    arm_depth = 0.015 * bell(longside, 0.053) - 0.0048 * bell(longside + 0.061, 0.019)
    arm_depth += 0.0045 * bell(longside - 0.022 - 0.093 * along, 0.013) * bell(along + 0.17, 0.12)
    arm_depth -= 0.0037 * bell(longside + 0.035 - 0.16 * along, 0.008) * bell(along + 0.074, 0.136)
    crease = along - 0.36 * side - 0.02 * np.sin(10 * side) + 0.002 * q["carry"]
    arm_depth += 0.0047 * bell(crease + 0.051, 0.012) - 0.0045 * bell(crease + 0.035, 0.0073)
    arm_depth += 0.0041 * bell(crease + 0.007, 0.009) - 0.0028 * bell(crease - 0.009, 0.011)
    arm_depth += 0.0028 * bell(crease - 0.037, 0.013) + 0.0029 * bell(crease + 0.093, 0.016)
    arm_depth += 0.0033 * bell(crease - 0.165, 0.012) + 0.0026 * bell(crease - 0.195, 0.009)
    arm_depth += 0.00065 * fbm(longside * 58.0, along * 28.0, 30)
    ox, oy, cos = normals(arm_depth, ppm)
    highlight = (0.97 * ox + 0.36 * oy) if n == 4 else (-0.81 * ox + 0.49 * oy)
    stripe = bell((p0 - 0.046 * front), 0.019) * bell(k0 - 0.125, 0.42)
    armvalue = 10.0 + (6.0 + 9.0 * stripe) * s(0.105, -0.22, along) - cos * highlight * 38.0
    armvalue += weave * 47.0 - 6.2 * bell(d0 - 0.070, 0.022) * s(0.03, 0.28, k0)
    occlusion = bell(np.minimum(d0, d1) - 0.078, 0.021) * s(-0.07, 0.36, k0)
    rim = bell(d0 - 0.070, 0.017) * s(0.72, 0.0, k0) * s(-0.042, 0.049, p0)
    armvalue += 15.0 * rim
    # Suppress light under the sleeve where it casts a shadow on the tunic.
    shape = mix(bodyvalue, armvalue, arm_mask) - 7.5 * occlusion
    fit = np.maximum(body, arm_mask)
    # Existing geometry determines the final mask and occlusion by the wrist and oar.
    if n == 4:
        blue = B - R
        mat = s(1.0, 17.0, blue) * s(-6.0, 5.0, B - G) * s(92.0, 37.0, luma) * s(2.0, 14.0, lift)
        fit *= gauss(mat, 0.74)
        color = real([0.76, 1.03, 1.15])
        fill = shape[..., None] * color
        fill += (0.27 * shape * wrap + 6.0 * rim)[..., None] * real([1.0, 0.43, 0.12])
        # Add a small broad skylight to linen along the fold edges of the loose trousers.
        cloth = np.zeros_like(luma)
        matte = np.zeros_like(luma)
        for z0 in (-1, 1):
            hip, knee, ankle = proj(np.array(p["leg", z0][:3]))
            dist0, k0, leg0 = capsule(X, Y, hip, knee, ppm)
            dist1, k1, leg1 = capsule(X, Y, knee, ankle, ppm)
            a = np.minimum(dist0, dist1)
            u0 = mix(leg0, leg1, s(-0.05, 0.04, dist0 - dist1))
            pos = (Y - knee[1]) / ppm
            w = 0.088 - 0.020 * clamp(k1)
            opacity = s(w + 0.005, w - 0.025, a) * taper(pos, -0.083, -0.011, 0.258, 0.36)
            compression = pos - 0.38 * u0 + 0.14 * np.sin(14 * u0) * pos
            h = 0.0065 * bell(compression - 0.045, 0.016) + 0.006 * bell(compression - 0.126, 0.018)
            h -= 0.006 * bell(compression - 0.083, 0.013)
            h += 0.0052 * bell(u0 + 0.04 - 0.069 * pos, 0.017) + 0.0055 * bell(
                u0 - 0.027 + 0.12 * pos, 0.015
            )
            cx, cy, cc = normals(h, ppm)
            weight = 0.27 * noise(u0 * 64, pos * 74, 14) + cc * (-28.0 * cx - 15.0 * cy)
            cloth = mix(cloth, weight, opacity)
            matte = np.maximum(matte, opacity)
        mask = gauss(
            matte
            * s(0.506, 0.441, dy)
            * taper(luma, 38.0, 61.0, 132.0, 161.0)
            * s(46.0, 17.0, abs(R - B)),
            0.85,
        )
        plate[:] += gauss(mask * cloth, 0.60)[..., None] * strength
    elif n == 19:
        mat = s(49.0, 25.0, lift) * s(8.0, 17.0, B) * s(26.0, 13.0, R - B)
        fit *= gauss(mat, 0.69)
        fill = (shape * 0.72)[..., None] * real([1.06, 0.95, 0.92])
        fill += clamp(0.6 + du + dv * 0.12)[..., None] * real([5.8, 3.81, 1.39])
    else:
        mask = gauss(s(28.0, 7.0, luma), 1.4) * s(39.0, 12.0, luma)
        fit *= mask
        fill = (shape * 0.36)[..., None] * real([0.69, 0.84, 0.98])
        fill += ((s(-0.03, -0.19, u) * bell(v + 0.11, 0.26)) ** 2)[..., None] * real(
            [12.0, 4.0, 1.0]
        )
    # Contact protection falls off above the cuff.
    control = np.ones_like(X)
    for where in (wrist, grip):
        control *= s(0.04, 0.073, np.hypot(X - where[0], Y - where[1]) / ppm)
    plate[:] += gauss(fit[..., None] * fill * control[..., None], 0.62) * strength
    plate[:] = np.maximum(old * 0.67, plate)
    finish(pic, n, t, motion=strength)
