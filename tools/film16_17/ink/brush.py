"""Chinese writing brush at rest. No animated hand or moving nib."""

import math
import numpy as np
from math import sin, cos, pi, tau
from studio import M, grain, gridfaces, group, line, mesh, surface, turn, vv


def hairs(base, axis, length=42, N=2050):
    rng = np.random.default_rng(667323)
    mat = M('兼毫 · 焦墨与褐毫', (0.037, 0.022, 0.008), 0.38)
    tone = mat.n('VertexColor', 3)
    tone.layer_name = 'Shaft'
    mat.apply(
        Base_Color=tone.outputs[0], Roughness=tone.outputs[1], Specular_IOR_Level=0.415, Sheen_Weight=0.083
    )
    axis = np.asarray(axis)
    a = np.cross([0, 0, 1], axis)
    a = a / np.linalg.norm(a)
    b = np.cross(axis, a)

    def tint(h, shift, brightness):
        t = np.clip((h - 0.251 - shift) / 0.316, 0, 1)
        t = (t * t * (3 - 2 * t))[..., None]
        cream = np.array((0.705, 0.469, 0.252)) * (0.94 - 0.58 * np.clip(h, 0, 1)[..., None])
        dark = np.array((0.012, 0.0085, 0.006))
        c = brightness[..., None] * (cream * (1 - t) + dark * t)
        return np.concatenate((c, 0.41 - 0.223 * t), axis=-1)

    def form(h):
        h = np.clip(h, 0, 1)
        return (
            4.72
            * (1 + 0.35 * np.exp(-(((h - 0.24) / 0.205) ** 2)) - 0.07 * np.exp(-((h / 0.09) ** 2)))
            * np.clip(1 - h**1.88, 0, 1) ** 1.36
        )

    def loc(h, x, y):
        sag = -2.91 * np.clip(h, 0, 1.05) ** 2.25
        sideoff = -0.28 * h - 0.53 * h**4
        return base + (h * length)[..., None] * axis + (x + sideoff)[..., None] * a + (sag + y)[..., None] * b

    def geom(name, P, C, faces):
        o = mesh(name, P.reshape(-1, 3), faces, mat)
        color = o.data.color_attributes.new(name='Shaft', type='FLOAT_COLOR', domain='POINT')
        color.data.foreach_set('color', C.astype('f').ravel())

    k = 48
    n = 120
    t = np.repeat(np.linspace(-0.085, 1, k)[:, None], n, axis=1)
    phi = np.arange(n)[None, :] * tau / n
    rad = form(t) * 0.969
    geom(
        '毫心',
        loc(t, rad * np.cos(phi), rad * np.sin(phi)),
        tint(t, 0.04 * np.sin(phi * 17), np.ones_like(t) * 0.63),
        gridfaces(k, n),
    )
    k = 23
    j = 4
    ang = rng.uniform(0, tau, (N, 1))
    end = rng.uniform(0.82, 1.01, (N, 1))
    loose = rng.random((N, 1)) < 0.094
    spread = np.where(loose, rng.uniform(0.24, 1.84, (N, 1)), rng.uniform(0.003, 0.106, (N, 1)))
    u = np.linspace(0, 1, k)[None, :]
    h = u * (end + 0.045) - 0.045
    rr = form(h) * (rng.uniform(0.931, 1.032, (N, 1)) + 0.012 * np.sin(ang * 33 + h * 1.4))
    rr += spread * u**3
    be = ang + 0.042 * np.sin(ang * 31 + 2.1 * h) + rng.normal(0, 0.024, (N, 1)) * h**2
    x = rr * np.cos(be)
    y = rr * np.sin(be)
    r = rng.uniform(0.023, 0.039, (N, 1)) * (0.98 - 0.78 * u**8)
    theta = np.arange(j) * tau / j
    p = loc(
        h[..., None], x[..., None] + r[..., None] * np.cos(theta), y[..., None] + r[..., None] * np.sin(theta)
    )
    rgb = tint(
        h,
        rng.normal(0.003, 0.047, (N, 1)) + 0.066 * np.sin(ang * 14),
        np.clip(rng.lognormal(0, 0.36, (N, 1)), 0.27, 1.57),
    )
    color = np.repeat(rgb[:, :, None, :], j, 2)
    face = (np.array(gridfaces(k, j))[None, :, :] + np.arange(N)[:, None, None] * (k * j)).reshape(-1, 4)
    geom('分毫 · 墨在锋上', p, color, face.tolist())


def rest(C, theta, saddle):
    # Mountain peaks flank a U-shaped notch. The ferrule clears the front edge.
    m = M('岫玉 · 雾青', (0.026, 0.092, 0.071), 0.29, 0, 0.4)
    v = m.attr('Object')
    ash = m.noise(53, v, 5, 0.46)
    veil = m.noise(155, v, 6, 0.55)
    q = m.mix(m.ramp(ash, 0, 1, 0.18, 0.79), (0.009, 0.019, 0.022), (0.087, 0.180, 0.157))
    q = m.mix(m.ramp(veil, 0.0, 0.62, 0.59, 0.732), q, (0.31, 0.425, 0.364))
    m.apply(
        Base_Color=q,
        Normal=m.bump(m.noise(950, v, 2), 0.026, 0.38),
        Roughness=m.ramp(ash, 0.259, 0.427),
        Coat_Roughness=0.292,
        Subsurface_Weight=0.162,
        Subsurface_Radius=(0.43, 0.92, 0.54),
        Subsurface_Scale=0.0023,
    )
    N = 257
    K = 80
    verts = []

    def ridge(x):
        xs = np.array([-43, -40, -33, -26, -19, -11, -6, 0, 6, 13, 22, 28, 34, 40, 43])
        ys = np.array([3, 10, 24, 16, 22, 37, saddle + 4, saddle, saddle + 4, 43, 23, 29, 16, 12, 3])
        idx = min(len(xs) - 2, max(0, int(np.searchsorted(xs, x) - 1)))
        q = (x - xs[idx]) / (xs[idx + 1] - xs[idx])
        q = q * q * (3 - 2 * q)
        if abs(x) < 6:
            return saddle + 4 * (x / 6) ** 2
        return (1 - q) * ys[idx] + q * ys[idx + 1]

    for k, x in enumerate(np.linspace(-43, 43, N)):
        w = min(1, max(0, (abs(x) - 6) / 7))
        high = ridge(x) + w * (0.86 * sin(x * 0.78) + 0.44 * sin(x * 1.33) + 0.65 * sin(x * 0.295))
        s = math.sqrt(max(0.0005, 1 - (x / 43) ** 8))
        for h in range(K):
            angle = h * tau / K
            co, sn = cos(angle), sin(angle)
            level = 0.5 + 0.5 * sn
            height = level**1.47
            y = (9.3 + 1.42 * cos(x * 0.125)) * (1 - 0.5 * height) * math.copysign(abs(co) ** 0.73, co) * s
            # Shallow natural flutes follow the mountain faces.
            y += w * (sin(0.39 * x + height * 4.7) + 0.41 * cos(1.28 * x + 2.9 * height)) * s * (level**0.64)
            z = high * height
            xx = x + w * 0.53 * level * cos(x * 0.34 + z * 0.29) * s
            verts.append((xx, y, z))
    faces = gridfaces(N, K)
    # Rings in YZ, longitudinal direction X.
    faces += [tuple(range(K))[::-1], tuple(range((N - 1) * K, N * K))]
    o = mesh('笔山 · 五峰', verts, faces, m)
    o.location = vv(C)
    o.rotation_euler.z = theta + pi / 2
    return o


def build():
    group('二 · 笔山与兼毫')
    bamboo = grain(
        '紫竹 · 茶色古漆', (0.039, 0.010, 0.003), (0.37, 0.14, 0.030), (1370, 1370, 14), 0.31, 0.32, 0.019
    )
    red = grain('髹朱', (0.070, 0.006, 0.002), (0.284, 0.032, 0.008), (430, 430, 84), 0.35, 0.36)
    horn = grain(
        '牛角 · 笔斗', (0.004, 0.003, 0.002), (0.041, 0.023, 0.012), (720, 720, 65), 0.275, 0.38, 0.012
    )
    gold = grain(
        '错金 · 细圈',
        (0.241, 0.076, 0.012),
        (0.78, 0.395, 0.114),
        (1901, 1730, 1970),
        0.308,
        0.047,
        0.007,
        0.91,
    )
    theta = 0.36
    planar = np.array((cos(theta), sin(theta), 0))
    side = np.array((-sin(theta), cos(theta), 0))
    anchor = np.array([120.0, 38.0, 0])
    saddle = 19.2
    r = 5.05
    anchor[2] = surface(*anchor[:2]) + 0.05
    C = anchor + [0, 0, saddle + r]
    rest(anchor, theta, saddle)
    tailbase = anchor + planar * 176.0
    angle = math.asin((C[2] - 5.14 - surface(*tailbase[:2])) / 176.0)
    shaft = planar * cos(angle) - np.array([0, 0, sin(angle)])
    hill = C - 0.037 * np.array([0, 0, 1])

    def lathe(name, start, profile, mat):
        return turn(name, hill + shaft * start, profile, mat, shaft, 96)

    lathe(
        '紫竹管',
        -18,
        [
            (0, 4.55),
            (1, 4.99),
            (5, 5.05),
            (29, 5.05),
            (59, 4.98),
            (97, 4.90),
            (99.3, 4.83),
            (100, 4.63),
            (100.7, 5.04),
            (101.2, 5.14),
            (101.8, 5.05),
            (102.7, 4.91),
            (185, 4.8),
            (194, 4.66),
        ],
        bamboo,
    )
    lathe(
        '笔斗 · 乌角',
        -34,
        [
            (0, 4.54),
            (0.12, 5.13),
            (0.46, 5.53),
            (1.1, 5.76),
            (1.75, 5.67),
            (2.0, 5.50),
            (2.36, 5.44),
            (2.74, 5.53),
            (8.0, 5.71),
            (14.64, 5.68),
            (15.2, 5.58),
            (16, 5.45),
            (16.6, 5.04),
            (16.8, 4.86),
        ],
        horn,
    )
    lathe('朱口', -17.6, [(0, 5.05), (0.6, 5.29), (4.45, 5.27), (4.9, 5.05)], red)
    for i, (s, r, width) in enumerate(
        [
            (-31.7, 5.55, 0.32),
            (-30.7, 5.64, 0.23),
            (-20.35, 5.74, 0.72),
            (-16.87, 5.33, 0.28),
            (-13.62, 5.32, 0.35),
            (-10.1, 5.119, 0.19),
            (151, 4.93, 0.46),
            (153.4, 4.93, 0.33),
        ]
    ):
        lathe('金丝箍', s, [(0, r - 0.11), (0.12 * width, r), (0.84 * width, r), (width, r - 0.11)], gold)
    lathe(
        '乌角笔尾',
        155,
        [(0, 4.7), (0.5, 5.02), (18.6, 5.14), (20.7, 5.10), (21.45, 5.00), (22.1, 4.25), (22.5, 2)],
        horn,
    )
    loop = hill + shaft * 177
    silk = M('暗红丝绦', (0.138, 0.009, 0.005), 0.63)
    for a in [0, pi]:
        pts = []
        for u in np.linspace(0, 1, 245):
            q = (
                loop
                + planar * (44 * sin(pi * u) + 1.9)
                + side * (10.7 * sin(tau * u) - 27 * sin(pi * u) ** 2 + 0.48 * cos(a + u * 173))
            )
            q[2] = surface(*q[:2]) + 1.12 + 0.45 * sin(a + u * 173) + 4.0 * math.exp(-min(u, 1 - u) * 33)
            pts.append(q)
        line('挂绦', pts, 0.54, silk)
    hairs(hill - 34 * shaft, -shaft)
