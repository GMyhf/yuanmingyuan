"""Fanghu 17, close work on Qing roofs and timber joints.
Geometry in metres. Uses only the local snapshot, no dependency on the JS viewer.
This is an art direction pass on the V15.2 set. Dimensions remain interpretive.
"""

import numpy as np
from math import sin, cos, pi
from studio import mesh, obj, lathe
from common import require

# Centre, half ridge length, top of the existing ridge, relative size.
RIDGES = {
    3: (0, -41, 9.116, 17.008, 1.0),
    4: (-40, -40, 4.8, 16.145, 0.78),
    8: (40, -40, 4.8, 16.217, 0.78),
    12: (0, 2, 13.0, 22.84, 1.38),
}
PAVILIONS = {
    0: (0, -89, 4.5, 3.75, 8.068, 10.937, 14.42, 1.0),
    1: (-50, -77, 3.6, 3.45, 7.26, 9.957, 12.995, 0.85),
    2: (50, -77, 3.6, 3.45, 7.256, 9.951, 12.985, 0.85),
}


def smooth(x):
    t = np.clip(x, 0, 1)
    return t * t * (3 - 2 * t)


def sweep(i, p):
    """A continuous, restrained spring at the projecting corners.
    The field is also applied to the original tiles, rafter ends, bells and beasts.
    Keep the wall joints, central ridge, gable and the entire S18 crown fixed.
    """
    if i != 3:
        return
    x = np.abs(p[:, 0])
    y = np.abs(p[:, 1] + 41)
    z = p[:, 2].astype(float)
    above = smooth((z - 8.54) / 0.67)
    upper = smooth((z - 10.55) / 1.35)
    h = (x - 7.0) / (6.85 - 0.92 * upper)
    over = np.clip((y - 3.41) / (4.19 - 0.89 * upper), 0, 1.13)
    lift = above * np.clip(h, 0, 1.075) ** 2.9 * (0.13 + 0.29 * over**1.6)
    # Ease the slope towards the eave. Return to zero below the glazed ridge.
    fall = smooth((z - 12.27) / 1.9) * (1 - smooth((z - 14.17) / 2.26))
    p[:, 2] += lift * (1 - smooth((z - 13.85) / 1.95)) - 0.172 * fall
    p[:, 0] += np.sign(p[:, 0]) * 0.255 * lift
    p[:, 1] += np.sign(p[:, 1] + 41) * 0.19 * lift


def strips(p, f):
    """Shared indices of continuous six-point barrel sections, in source order."""
    links = np.arange(len(p), dtype=np.int32)
    edges = np.concatenate([f[:, :2], f[:, 1:]])
    for unused in range(32):
        last = links.copy()
        v = np.minimum(links[edges[:, 0]], links[edges[:, 1]])
        np.minimum.at(links, edges[:, 0], v)
        np.minimum.at(links, edges[:, 1], v)
        links = links[links]
        if np.array_equal(last, links):
            break
    n = np.bincount(links, minlength=len(p))
    tri = np.bincount(links[f[:, 0]], minlength=len(p))
    first = np.where((n >= 18) & (n <= 90) & (n % 6 == 0) & (tri == (n // 6 - 1) * 10))[0]
    index = np.full(len(p), -1, dtype=int)
    np.maximum.at(index, links[f[:, 0]], np.arange(len(f)))
    for k in first:
        start = index[k] + 1 - tri[k]
        if not np.array_equal(f[start], [k, k + 6, k + 7]):
            continue
        if not np.all(links[k : k + n[k]] == k) or not np.all(links[f[start : start + tri[k], 0]] == k):
            continue
        q = p[k : k + n[k]].reshape(-1, 6, 3).astype(float)
        diam = np.linalg.norm(q[:, 0] - q[:, -1], axis=1)
        if np.max(diam) > 0.175 or np.min(diam) < 0.09:
            continue
        yield start, tri[k], q


def overlap(i, p, f, e):
    """Split each extruded roll at true distances along the roof pitch.
    Preserve every original bend and the border colour changes. Each overlap
    gets a projecting nose, a rebated lip, a short shadow and an individual
    fired-glaze value. No stochastic changes over time.
    """
    rng = np.random.default_rng(926 + int(i))
    keep = np.ones(len(f), bool)
    verts = [p]
    faces = []
    mats = []
    values = []
    offset = len(p)
    tiles = 0
    for start, num, q in strips(p, f):
        axis = 0.5 * (q[:, 0] + q[:, -1])
        arc = np.r_[0.0, np.cumsum(np.linalg.norm(np.diff(axis, axis=0), axis=1))]
        if np.min(np.diff(arc)) < 0.01 or arc[-1] < 0.55:
            continue
        pitch = 0.41 if i == 3 else 0.448
        count = max(2, round(arc[-1] / pitch))
        lengths = rng.uniform(0.955, 1.045, count)
        border = np.r_[0, np.cumsum(lengths) * arc[-1] / lengths.sum()]
        # Avoid near-duplicate cross sections at bends and joints.
        roll = border[1:-1]
        roll = roll[np.min(abs(roll[:, None] - arc[None, :]), axis=1) > 0.04]
        t = np.sort(np.r_[arc, roll - 0.006, roll + 0.004, roll + 0.024])
        j = np.clip(np.searchsorted(arc, t, side='right') - 1, 0, len(arc) - 2)
        a = ((t - arc[j]) / (arc[j + 1] - arc[j]))[:, None, None]
        section = q[j] * (1 - a) + q[j + 1] * a
        line = 0.5 * (section[:, 0] + section[:, -1])
        radial = section - line[:, None]
        u = np.searchsorted(roll, t, side='right')
        lip = t - np.r_[0.0, roll][u]
        rise = 0.0008 + 0.0105 * np.exp(-np.maximum(lip - 0.003, 0) / 0.053)
        rise[0] = 0.0
        rise[-1] = 0.0
        shape = section + radial * (
            rise[:, None, None] / np.maximum(0.001, np.linalg.norm(radial, axis=2, keepdims=True))
        )
        k = offset + np.arange(len(t) - 1)[:, None] * 6 + np.arange(5)
        tris = np.stack((k, k + 6, k + 7, k, k + 7, k + 1), axis=-1).reshape(-1, 3)
        fired = np.clip(rng.normal(0.982, 0.072, len(roll) + 1), 0.81, 1.14)
        half = (t[:-1] + t[1:]) / 2
        stain = fired[np.searchsorted(roll, half)]
        stain[np.diff(t) < 0.012] *= 0.61
        keep[start : start + num] = False
        verts.append(shape.reshape(-1, 3))
        faces.append(tris)
        mats.append(e[start : start + num].reshape(-1, 10)[j[:-1]].ravel())
        values.append(np.repeat(stain, 10))
        offset += shape.shape[0] * 6
        tiles += len(roll) + 1
    require(tiles > 450, f'Tile count changed for roof {i}: {tiles}')
    print('弧面分瓦', i, len(faces), tiles, flush=True)
    p = np.vstack(verts)
    f = np.vstack([f[keep], *faces])
    used = np.zeros(len(p), bool)
    used[f.ravel()] = True
    f = (np.cumsum(used, dtype=np.int32) - 1)[f]
    return (
        p[used],
        f,
        np.concatenate([e[keep], *mats]),
        np.r_[np.zeros(keep.sum()), np.concatenate(values) - 1].astype('f'),
    )


def swing(p):
    """Turn only the innermost two leaves of the seven-bay facade inwards."""
    pick = (
        (np.abs(p[:, 0]) < 0.844)
        & (p[:, 1] > -44.556)
        & (p[:, 1] < -44.484)
        & (p[:, 2] > 4.359)
        & (p[:, 2] < 7.469)
    )
    require(int(pick.sum()) == 48, f'Unexpected door geometry: {int(pick.sum())}')
    p[pick] = door_transform(p[pick])


def door_transform(p):
    q = p.astype(float).copy()
    sign = np.sign(q[:, 0])
    a = np.where(sign < 0, 0.96, 1.02)
    x = 0.843 - abs(q[:, 0])
    y = q[:, 1] + 44.52
    q[:, 0] = sign * (0.843 - np.cos(a) * x + np.sin(a) * y)
    q[:, 1] = -44.52 + np.sin(a) * x + np.cos(a) * y
    return q


# Local joinery. In a facade's coordinates +X runs along the eave,
# -Y faces the lake and Z stays vertical for every rotation.
QUAD = np.array([[0, 3, 2, 1], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7], [4, 5, 6, 7]])
CUBE = (
    np.array(
        [[-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1], [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]]
    )
    * 0.5
)


def skin(count, n, caps=False):
    a = n * np.arange(count - 1)[:, None] + np.arange(n)
    b = n * np.arange(count - 1)[:, None] + (np.arange(n) + 1) % n
    side = np.stack((a, b, b + n, a + n), -1).reshape(-1, 4)
    if not caps:
        return side
    require(n == 4, 'Capped sections require four vertices')
    return np.vstack([[0, 3, 2, 1], side, (count - 1) * n + np.arange(4)])


class Work:
    def __init__(self, idx, mats, zone):
        self.i = idx
        self.m = mats
        self.layer = zone(idx)
        self.place()
        self.reset()

    def reset(self):
        self.p = []
        self.f = []
        self.mats = []
        self.indices = []
        self.off = 0
        self.swing = False

    def place(self, x=0, y=0, angle=0):
        self.offset = np.array([x, y, 0])
        self.rot = np.array([[cos(angle), sin(angle), 0], [-sin(angle), cos(angle), 0], [0, 0, 1]])

    def append(self, key, p, f):
        if key not in self.mats:
            self.mats.append(key)
        if self.swing:
            p = door_transform(p)
        self.p.append(p @ self.rot + self.offset)
        self.f.append(f + self.off)
        self.off += len(p)
        self.indices.append(np.full(len(f), self.mats.index(key), np.int32))

    def output(self, name):
        label = f'{self.i:02} · {name}'
        p = np.concatenate(self.p)
        sweep(self.i, p)
        me = mesh(label, p, np.concatenate(self.f), [self.m[k] for k in self.mats], True, 41)
        me.polygons.foreach_set('material_index', np.concatenate(self.indices))
        o = obj(label, me, self.layer)
        o['site_index'] = self.i
        o['component'] = name
        o['geometry_pass'] = 'Fanghu 17 · 营造'
        self.reset()
        return o

    def box(self, k, x, y, z, w, d, h, b=0):
        c = np.array([x, y, z])
        if b <= 0:
            self.append(k, c + CUBE * [w, d, h], QUAD)
        else:
            b = min(b, min(w, d, h) * 0.39)
            # A light-catching bevel at both horizontal shoulders.
            q = CUBE[:4].copy()
            q[:, 2] = 0
            p = np.vstack(
                [
                    c + [0, 0, v] + q * [a, t, 1.0]
                    for v, a, t in (
                        (-h * 0.5, w - 2 * b, d - 2 * b),
                        (-h * 0.5 + b, w, d),
                        (h * 0.5 - b, w, d),
                        (h * 0.5, w - 2 * b, d - 2 * b),
                    )
                ]
            )
            self.append(k, p, skin(4, 4, True))

    def rise(self, k, x, y, z, w, d, h, r=0.7):
        p = CUBE * [w, d, h]
        p[:4, :2] *= r
        self.append(k, p + [x, y, z], QUAD)

    def turn(self, k, x, y, z, profile, sides=16, front=False):
        p, f = lathe(profile, sides)
        if front:
            sign = -1 if front is True else front
            p = np.stack([-sign * p[:, 0], sign * p[:, 2], p[:, 1]], axis=1)
        self.append(k, p + [x, y, z], f)

    def rail(self, k, path, r, n=8):
        path = np.array(path, dtype=float)
        u = np.gradient(path, axis=0)
        u /= np.linalg.norm(u, axis=1)[:, None]
        side = (0, 1, 0) if np.max(np.abs(u[:, 1])) < 0.95 else (0, 0, 1)
        a = np.cross(u, side)
        a /= np.linalg.norm(a, axis=1)[:, None]
        b = np.cross(u, a)
        t = 2 * pi * np.arange(n) / n
        ring = a[:, None] * np.cos(t)[None, :, None] + b[:, None] * np.sin(t)[None, :, None]
        p = path[:, None] + ring * np.broadcast_to(r, (len(path),))[:, None, None]
        self.append(k, p.reshape(-1, 3), skin(len(path), n))

    def brace(self, k, x, y, z, profile, d, sign=1, scale=1):
        # Closed, tapered bracket from paired bottom/top ordinates along X.
        verts = []
        for t, low, high in profile:
            for dy, h in ((-d * 0.5, low), (d * 0.5, low), (d * 0.5, high), (-d * 0.5, high)):
                verts.append([x + sign * scale * t, y + dy, z + h * scale])
        faces = skin(len(profile), 4, True)
        self.append(k, np.array(verts), faces if sign > 0 else faces[:, ::-1])


def roof_crest(w):
    x, y, r, h, u = RIDGES[w.i]
    w.place(x, y)
    # Stacked bed, relief courses and a round-jointed cap bridge the original
    # blank centre line without relocating either of the original chiwen.
    w.box('ridge', 0, 0, h - 0.523 * u, 2 * r + 0.10 * u, 0.47 * u, 0.094 * u, 0.022 * u)
    w.box('glaze-green', 0, 0, h - 0.443 * u, 2 * r + 0.08 * u, 0.384 * u, 0.072 * u, 0.009 * u)
    w.box('ridge', 0, 0, h - 0.226 * u, 2 * r + 0.08 * u, 0.425 * u, 0.09 * u, 0.021 * u)
    w.box('verdigris', 0, 0, h - 0.159 * u, 2 * r + 0.09 * u, 0.378 * u, 0.039 * u, 0.008 * u)
    w.box('ridge', 0, 0, h - 0.056 * u, 2 * r + 0.09 * u, 0.331 * u, 0.147 * u, 0.024 * u)
    # Paired patterned faces, separated by vertical expansion joints.
    count = 2 * int((r - 0.27 * u) / (0.54 * u)) + 1
    gap = (2 * r - 0.62 * u) / count
    for j in range(count):
        t = (j - (count - 1) * 0.5) * gap
        w.box('glaze-green', t, 0, h - 0.342 * u, gap - 0.012 * u, 0.33 * u, 0.182 * u, 0.011 * u)
        for sign in (-1, 1):
            w.turn(
                'verdigris',
                t,
                sign * 0.17 * u,
                h - 0.342 * u,
                [
                    (-0.025 * u, 0.071 * u),
                    (0.011 * u, 0.082 * u),
                    (0.028 * u, 0.048 * u),
                    (0.029 * u, 0.015 * u),
                    (0.038 * u, 0.0001),
                ],
                10,
                sign,
            )
            for k in (-1, 1):
                w.box(
                    'glaze-green',
                    t + k * 0.151 * u,
                    sign * 0.176 * u,
                    h - 0.342 * u,
                    0.126 * u,
                    0.037 * u,
                    0.058 * u,
                    0.012 * u,
                )
        # Slipped glazed barrel caps along the crest. Keep a very shallow arc.
        cap = h + 0.024 * u + 0.062 * u * (abs(t) / r) ** 4
        w.rail(
            'glaze-green',
            [(t + dx * gap, 0, cap) for dx in (-0.51, -0.43, 0.495)],
            np.array([0.123, 0.111, 0.106]) * u,
            12,
        )
    for s in (-1, 1):
        for a, b, d, z in (
            (1.05, 0.68, 0.112, -0.501),
            (0.862, 0.615, 0.145, -0.39),
            (0.745, 0.51, 0.21, -0.24),
            (0.80, 0.582, 0.086, -0.099),
        ):
            w.box(
                'ridge' if d > 0.12 else 'glaze-green',
                s * (r - 0.09 * u),
                0,
                h + z * u,
                a * u,
                b * u,
                d * u,
                0.023 * u,
            )
        # Return at the foot of each end piece, with a modelled scroll profile.
        pp = [
            (0.18, -0.20, 0.30),
            (0.36, -0.19, 0.25),
            (0.54, -0.17, 0.11),
            (0.75, -0.134, 0.005),
            (0.96, -0.11, -0.035),
        ]
        w.brace('glaze-green', s * r, 0, h, pp, 0.425 * u, -s, u)
    w.output('正脊 · 盖瓦与吻座')


def finial(w):
    x, y, a, base, z, top, h, u = PAVILIONS[w.i]
    w.place(x, y)
    # A restrained double row of petals at the brass collar under the pearl.
    for ring in range(2):
        for j in range(16):
            t = 2 * pi * (j + ring * 0.5) / 16
            profiles = [
                (0.30, 0.39, 0.017),
                (0.359, 0.435, 0.071),
                (0.438, 0.453, 0.076),
                (0.526, 0.405, 0.027),
                (0.548, 0.38, 0.001),
            ]
            pieces = []
            for z1, rad, width in profiles:
                for off, k in [(-1, 0), (0, -1), (1, 0), (0, 1)]:
                    ang = t + off * width / rad
                    rr = u * (rad - 0.019 * ring + 0.026 * k)
                    pieces.append([rr * cos(ang), rr * sin(ang), h + u * (z1 + 0.10 * ring)])
            w.append('gold' if ring else 'gilt', np.asarray(pieces), skin(len(profiles), 4, True))
    w.turn(
        'gilt',
        0,
        0,
        h,
        [
            (a * u, b * u)
            for a, b in ((0.552, 0.34), (0.571, 0.414), (0.592, 0.423), (0.619, 0.40), (0.637, 0.365))
        ],
        40,
    )
    w.output('宝顶 · 承珠莲座')


def foot(w, x, y, z, r):
    # The existing stone base stays in place. A rounded upper plinth and
    # bronze moisture collar surround the bottom of the timber post.
    w.turn(
        'plinth',
        x,
        y,
        z + 0.138,
        [
            (h * r, d * r)
            for h, d in (
                (-0.12, 1.20),
                (0.02, 1.43),
                (0.145, 1.41),
                (0.24, 1.23),
                (0.36, 1.265),
                (0.47, 1.115),
                (0.47, 0.94),
            )
        ],
        20,
    )
    w.turn(
        'bronze',
        x,
        y,
        z + 0.138,
        [
            (h * r, d * r)
            for h, d in (
                (0.414, 1.059),
                (0.506, 1.06),
                (0.57, 1.025),
                (0.87, 1.025),
                (0.907, 1.042),
                (0.994, 1.03),
                (1.0, 0.943),
            )
        ],
        20,
    )


def bracket(w, x, y, z, u, primary):
    # Projecting bearing blocks with transverse arms. Coordinates relative to
    # the underside of the first block, not the (sloping) roof skin.
    def b(k, a, d, h, length, t, f):
        w.box(k, x + u * a, y - u * d, z + u * h, length * u, t * u, f * u, 0.009 * u)

    w.rise('teal', x, y - 0.173 * u, z + 0.069 * u, 0.36 * u, 0.338 * u, 0.14 * u, 0.735)
    b('gilt', 0, 0.189, 0.139, 0.377, 0.325, 0.025)
    b('green', 0, 0.183, 0.206, 0.425, 0.384, 0.128)
    b('crimson', 0, 0.347, 0.24, 0.152, 0.59, 0.157)
    b('teal', 0, 0.59, 0.289, 0.208, 0.192, 0.114)
    b('gilt', 0, 0.684, 0.298, 0.124, 0.025, 0.075)
    for s in (-1, 1):
        w.brace(
            'teal',
            x,
            y - u * 0.30,
            z,
            [
                (0, 0.168, 0.299),
                (0.212, 0.169, 0.299),
                (0.293, 0.205, 0.3),
                (0.344, 0.241, 0.325),
                (0.474, 0.249, 0.326),
            ],
            0.139 * u,
            s,
            u,
        )
        w.rise(
            'verdigris', x + s * 0.386 * u, y - 0.3 * u, z + 0.368 * u, 0.183 * u, 0.18 * u, 0.112 * u, 0.64
        )
        b('gilt', 0.386 * s, 0.393, 0.37, 0.099, 0.024, 0.058)
    if primary:
        b('teal', 0, 0.388, 0.421, 0.171, 0.803, 0.133)
        b('gilt', 0, 0.77, 0.407, 0.16, 0.085, 0.063)
        b('green', 0, 0.564, 0.437, 0.82, 0.127, 0.092)
        for s in (-1, 1):
            w.rise(
                'teal', x + 0.31 * s * u, y - 0.566 * u, z + 0.528 * u, 0.169 * u, 0.147 * u, 0.105 * u, 0.78
            )
            b('crimson', s * 0.313, 0.368, 0.557, 0.134, 0.696, 0.076)
        w.rise('teal', x, y - 0.737 * u, z + 0.536 * u, 0.232 * u, 0.19 * u, 0.14 * u, 0.74)
        b('crimson', 0, 0.721, 0.619, 0.81, 0.13, 0.078)


def spandrel(w, x, y, z, sign, u):
    # Paired carved shoulders and openwork cloud scroll, set in front of the
    # much thinner original painted support at the column head.
    profile = [
        (0.11, -0.956, 0.012),
        (0.205, -0.976, 0.012),
        (0.255, -0.91, 0.012),
        (0.33, -0.90, 0.012),
        (0.38, -0.784, 0.012),
        (0.418, -0.743, 0.012),
        (0.57, -0.70, 0.012),
        (0.7, -0.609, 0.012),
        (0.82, -0.445, 0.012),
        (0.92, -0.385, 0.012),
        (1.18, -0.336, 0.012),
        (1.27, -0.271, 0.012),
        (1.44, -0.168, 0.012),
        (1.69, -0.135, 0.012),
        (1.8, -0.029, 0.012),
    ]
    w.brace('teal', x, y, z, profile, 0.195 * u, sign, u)
    for side in (-1, 1):
        w.rail(
            'gilt',
            [(x + sign * a * u, y + 0.101 * side * u, z + (b + 0.045) * u) for a, b, c in profile[:-1]],
            0.021 * u,
            6,
        )
        scroll = [
            (0.266, -0.727),
            (0.429, -0.622),
            (0.532, -0.44),
            (0.66, -0.376),
            (0.83, -0.32),
            (0.873, -0.221),
            (0.805, -0.135),
            (0.634, -0.145),
            (0.585, -0.224),
            (0.679, -0.264),
            (0.713, -0.209),
        ]
        w.rail(
            'verdigris',
            [(x + sign * a * u, y + 0.107 * side * u, z + b * u) for a, b in scroll],
            0.031 * u,
            7,
        )
    tail = [
        (0.24, -0.94),
        (0.355, -0.928),
        (0.437, -0.822),
        (0.492, -0.783),
        (0.683, -0.763),
        (0.86, -0.59),
        (1.12, -0.459),
        (1.28, -0.442),
        (1.474, -0.299),
        (1.69, -0.251),
        (1.78, -0.095),
    ]
    w.rail('green', [(x + sign * a * u, y, z + b * u) for a, b in tail], 0.047 * u, 9)


def pavilion(w):
    x, y, a, base, z, top, h, u = PAVILIONS[w.i]
    for angle in (0, pi * 0.5, pi, pi * 1.5):
        w.place(x, y, angle)
        for k in (a, a * 0.62):
            foot(w, -k, -k, base, 0.22 if w.i == 0 else 0.218)
        for s in (-1, 1):
            spandrel(w, s * a, -a, z, -s, 0.98 if w.i == 0 else 0.847)
        w.box('teal', 0, -a, z - 0.04, a * 2 - 0.36, 0.233, 0.094, 0.009)
        w.box('gilt', 0, -a - 0.132, z - 0.027, a * 2 - 0.388, 0.027, 0.024)
        # The open ground floor retains its sight lines through all eight posts.
        for count, j, t in ((6, a, z), (4, a * 0.62, top)):
            w.box('crimson', 0, -j - 0.237, t + 0.461, 2 * j + 0.29, 0.21, 0.124, 0.013)
            w.box('verdigris', 0, -j - 0.337, t + 0.492, 2 * j + 0.247, 0.05, 0.042, 0.009)
            w.box('green', 0, -j - 0.581, t + 0.767, 2 * j + 0.38, 0.18, 0.102, 0.009)
            for m, k in enumerate(np.linspace(-j, j, count + 1)):
                bracket(w, k, -j, t + 0.501, 0.666, m % 2 == 0)
        # Upper drum of the pavilion. A row of inset panels between the bands.
        span = a * 0.62
        s = 1.0 if not w.i else 0.90
        w.box('crimson', 0, -span - 0.059, top - 0.485 * s, span * 2 - 0.31, 0.157, 0.123, 0.016)
        w.box('teal', 0, -span - 0.095, top - 0.053, span * 2 - 0.27, 0.142, 0.127, 0.014)
        w.box('gilt', 0, -span - 0.155, top - 0.102, span * 2 - 0.301, 0.028, 0.024)
        for t in np.linspace(-span + 0.36, span - 0.36, 8):
            w.box('crimson', t, -span - 0.084, top - 0.256 * s, 0.091, 0.1, 0.406 * s, 0.01)
        for sg in (-1, 1):
            xx = sg * a
            w.turn(
                'teal',
                xx,
                -a,
                z,
                [(h, r) for h, r in ((-0.254, 0.209), (-0.228, 0.237), (-0.1, 0.235), (-0.052, 0.228))],
                18,
            )
            w.turn(
                'gilt',
                xx,
                -a,
                z,
                [(h, r) for h, r in ((-0.241, 0.218), (-0.235, 0.239), (-0.206, 0.239), (-0.201, 0.22))],
                18,
            )
    w.output('檐下 · 雀替斗栱与柱础')
    finial(w)


def doors(w):
    # Leaf widths measured on the existing mapped doors. The mullion and
    # batten depth and paired knockers now read by parallax. No floating decals.
    for sign in (-1, 1):
        for j, (left, r) in enumerate(
            (
                (0.008, 0.843),
                (0.859, 1.694),
                (2.139, 2.878),
                (2.894, 3.634),
                (3.65, 4.389),
                (4.405, 5.144),
                (5.589, 6.969),
                (6.985, 8.364),
            )
        ):
            w.swing = j == 0
            x = sign * (left + r) * 0.5
            d = r - left
            for t in (left + 0.034, r - 0.034):
                w.box('crimson', sign * t, -44.583, 5.914, 0.068, 0.116, 3.104, 0.007)
                w.box('wood', sign * t, -44.64, 5.915, 0.028, 0.019, 3.068)
            for z, h in ((4.434, 0.135), (5.184, 0.084), (5.405, 0.088), (7.378, 0.149)):
                w.box('crimson', x, -44.587, z, d - 0.105, 0.111, h, 0.009)
            w.box('wood', x, -44.568, 4.835, d - 0.189, 0.048, 0.486, 0.012)
            w.box('red', x, -44.592, 4.835, d - 0.263, 0.036, 0.395, 0.01)
            for s in (-1, 1):
                w.box('crimson', x + s * (d * 0.5 - 0.105), -44.588, 6.372, 0.036, 0.068, 1.858, 0.006)
                for z in (5.506, 7.241):
                    w.box('crimson', x, -44.588, z, d - 0.207, 0.068, 0.042)
            for t in np.linspace(-d * 0.5 + 0.112, d * 0.5 - 0.112, 7 if d > 1 else 5)[1:-1]:
                w.box('wood', x + t, -44.577, 6.37, 0.019, 0.042, 1.723)
            for z in (5.806, 6.953):
                w.box('wood', x, -44.578, z, d - 0.215, 0.046, 0.023)
            if j < 6:
                t = sign * (left + 0.094 if j % 2 == 0 else r - 0.094)
                w.turn(
                    'gilt',
                    t,
                    -44.609,
                    5.285,
                    [(-0.042, 0.037), (0.009, 0.062), (0.031, 0.044), (0.045, 0.012)],
                    12,
                    True,
                )
                w.rail(
                    'bronze',
                    [
                        (t + 0.043 * cos(a), -44.65, 5.249 + 0.058 * sin(a))
                        for a in np.linspace(0, 2 * pi, 13)
                    ],
                    0.012,
                    6,
                )
    w.swing = False
    w.box('plinth', 0, -44.594, 4.266, 19.12, 0.583, 0.206, 0.023)
    w.box('crimson', 0, -44.63, 7.538, 18.41, 0.164, 0.134, 0.016)
    w.box('verdigris', 0, -44.704, 7.628, 18.41, 0.15, 0.079, 0.015)
    for s in (-1, 1):
        for t in (1.924, 5.362, 8.591):
            w.box('crimson', s * t, -44.542, 5.962, 0.196, 0.314, 3.495, 0.015)
        w.box('red', s * 1.48, -42.46, 5.785, 0.32, 0.38, 3.51, 0.04)
    # Depth visible beyond the open leaves.
    w.box('dark', 0, -40.77, 6.289, 5.34, 0.076, 4.31)
    w.box('wood', 0, -42.58, 4.258, 6.28, 3.654, 0.093)
    w.output('门廊 · 隔扇与明间')


def plaque(w, slot):
    from studio import INPUT

    require(slot['text'] == '哕鸾殿', 'Unexpected inscription')
    x, _, z = slot['pos']
    # Move from the placeholder at the inner wall to the lake-facing beam:
    # the original porch would screen the text at the V15.2 viewing height.
    width, h = slot['size']
    y = -46.797
    for t in (-0.68, 0.68):
        w.box('wood', t, y + 0.158, z, 0.156, 0.32, 0.541, 0.017)
    w.box('wood', x, y + 0.046, z, width + 0.045, 0.132, h + 0.048, 0.018)
    w.box('lapis', x, y - 0.031, z, width, 0.037, h, 0.009)
    for sign in (-1, 1):
        for t, d in ((0.025, 0.026), (0.083, 0.017)):
            w.box('gilt', x, y - 0.071, z + sign * (h * 0.5 - t), width - 0.021, 0.084, d, 0.004)
            w.box('gilt', x + sign * (width * 0.5 - t), y - 0.071, z, d, 0.084, h - 0.018, 0.004)
        for t in np.linspace(-0.842, 0.842, 19):
            w.turn(
                'gilt',
                t,
                y - 0.066,
                z + sign * (h * 0.5 - 0.054),
                [(-0.024, 0.023), (0.021, 0.023), (0.031, 0.009)],
                8,
                True,
            )
    plaque = w.output('哕鸾殿 · 斗匾')
    plaque['inscription'] = slot['text']
    with np.load(INPUT / 'inscription.npz', allow_pickle=False) as a:
        m = mesh('殿额 · 金字', a['p'] + [x, y - 0.054, z], a['f'], [w.m['gilt']], True, 36)
    o = obj('03 · 殿额 · 哕鸾殿', m, w.layer)
    o.parent = plaque
    o['site_index'] = 3


def hall(w, slots):
    columns = [-11.5, -8.587, -5.367, -1.917, 1.917, 5.367, 8.587, 11.5]
    upper = [-9.52, -6.371, -3.965, -1.919, 1.919, 3.965, 6.371, 9.52]
    # A second, slightly deeper system of cantilevers under the upper eave.
    for row, depth, z, block in ((columns, 5.5, 8.70, 1.05), (upper, 3.52, 12.221, 1.06)):
        for rot in (0, pi):
            w.place(0, -41, rot)
            for j, t in enumerate(row):
                if row is columns:
                    foot(w, t, -depth, 4.20, 0.197)
                    for s in (-1, 1):
                        if 0 <= j + s < len(row):
                            spandrel(w, t, -depth, 7.57, s, 0.663)
                bracket(w, t, -depth, z, block, True)
                if j:
                    for alpha in (0.34, 0.66):
                        bracket(w, t * alpha + row[j - 1] * (1 - alpha), -depth, z, block * 0.906, False)
            for k, d, h, wide, rise in [
                ('crimson', 0.182, -0.063, 0.245, 0.123),
                ('verdigris', 0.189, 0.02, 0.238, 0.058),
                ('teal', 0.666, 0.564, 0.277, 0.107),
                ('crimson', 0.749, 0.66, 0.268, 0.094),
            ]:
                w.box(k, 0, -depth - d, z + h, 2 * row[-1] + 0.48, wide, rise, 0.009)
            if row is columns:
                w.box('teal', 0, -depth - 0.148, 7.578, 22.814, 0.078, 0.088, 0.011)
                w.box('gilt', 0, -depth - 0.181, 7.614, 22.814, 0.036, 0.021)
    w.output('重檐 · 柱头科与平身科')
    w.place()
    doors(w)
    plaque(w, slots['plaque'][0])


def build(mats, zone, slots):
    for i in PAVILIONS:
        pavilion(Work(i, mats, zone))
    for i in RIDGES:
        roof_crest(Work(i, mats, zone))
    hall(Work(3, mats, zone), slots)
