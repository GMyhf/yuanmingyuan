"""Register a shaded HM08 bust to the candidate boatman. No face tracking or frame-independent noise."""

from studio import (
    bell,
    clamp,
    fbm,
    gauss,
    lru_cache,
    lum,
    math,
    mix,
    ndi,
    norm,
    np,
    real,
    region,
    s,
)
from relief import raster, triangles, vertex_normals, silhouette_mix
from boat_camera import head, PIVOT, transform
from boat_motion import rig


def geom():
    from pathlib import Path

    with np.load(Path(__file__).with_name("head.npz"), allow_pickle=False) as data:
        return data["vertices"], data["faces"]


def occlusion(v, tri):
    """Approximate the cap and chin shadowing the head by sampling 44 sky directions."""
    N = vertex_normals(v, tri)
    if np.mean(np.sum(N * (v - [0, 0.066, 1.534]), 1)) < 0:
        N = -N
    grid = np.vstack(
        (
            v,
            v[tri].mean(1),
            (v[tri[:, 0]] + v[tri[:, 1]]) * 0.5,
            (v[tri[:, 1]] + v[tri[:, 2]]) * 0.5,
        )
    )
    occ = np.zeros(len(v))
    weight = occ.copy()
    for i in range(44):
        a = math.tau * i * 0.61803399
        z = (i + 0.5) / 22.0 - 1.0
        r = np.sqrt(1.0 - z * z)
        light = np.array([np.sin(a) * r, np.cos(a) * r, z])
        t = norm(np.cross(light, [0.0, 0.0, 1.0]))
        w = np.cross(t, light)
        vx, vy, vz = (grid @ np.stack([t, w, light]).T).T
        x = np.int32((vx - vx.min()) * 211)
        y = np.int32((vy - vy.min()) * 211)
        h = np.full((y.max() + 1, x.max() + 1), -1000.0)
        np.maximum.at(h, (y, x), vz)
        h = ndi.maximum_filter(h, 2)
        shadow = h[y[: len(v)], x[: len(v)]] - vz[: len(v)]
        gain = clamp(N @ light)
        occ += s(0.003, 0.017, shadow) * gain
        weight += gain
    return N, clamp(occ / np.maximum(weight, 0.001))


def sphere(center, r):
    a, h = np.meshgrid(np.arange(24) * math.tau / 24, np.linspace(-math.pi / 2, math.pi / 2, 13))
    N = np.stack((np.cos(a) * np.cos(h), np.sin(a) * np.cos(h), np.sin(h)), axis=-1).reshape(-1, 3)
    p = N * np.array(r) + np.array(center)
    return p, N, triangles(13, 24)


def cap():
    a, h = np.meshgrid(np.arange(138) * math.tau / 138, np.linspace(0, 1, 34))
    f = (a * 6 / math.tau + 0.5) % 1 - 0.5
    thread = bell(f, 0.041) * s(0.09, 0.28, h)
    r = np.cos(np.clip((h - 0.155) / 0.845, 0, 1) * np.pi / 2) ** 0.765
    r *= (0.984 - 0.022 * s(0.151, 0.21, h)) * (1 - 0.022 * thread)
    r *= 1 + 0.0028 * np.cos(a * 12 + 1.4) * s(0, 0.55, h)
    v = np.stack(
        (
            0.103 * r * np.cos(a),
            0.068 + 0.113 * r * np.sin(a),
            1.592 + 0.105 * h + 0.012 * np.sin(a) * s(0.996, 0.35, h),
        ),
        -1,
    ).reshape(-1, 3)
    tri = triangles(len(a), a.shape[1])
    n = vertex_normals(v, tri)
    if (n[:, 2].mean()) < 0:
        n = -n
    n += real(np.random.default_rng(23).standard_normal(n.shape)) * 0.03
    return v, tri, norm(n), h.ravel(), thread.ravel()


@lru_cache(1)
def model():
    v, f = geom()
    cf, ff, cn, ch, silk = cap()
    N, sky_blockage = occlusion(np.concatenate((v, cf)), np.concatenate((f, ff + len(v))))
    N, sky_blockage = N[: len(v)], sky_blockage[: len(v)]
    if np.mean(np.sum(N * (v - [0, 0.066, 1.534]), 1)) < 0:
        N = -N
    x, y, z = v.T
    u = abs(x)
    ear = s(0.070, 0.079, u) * s(0.088, 0.058, y) * s(1.58, 1.558, z) * s(1.459, 1.478, z)
    scalp = s(0.076, 0.069, y + 0.12 * (z - 1.52)) * s(1.465, 1.48, z) * s(0.073, 0.068, u)
    hair = s(0.081, 0.075, y) * s(1.501, 1.531, z) * s(0.076, 0.064, u)
    hair = clamp(np.maximum(hair, scalp) * (1 - ear))
    skin = (
        s(1.434, 1.466, z)
        * s(1.637, 1.592, z)
        * s(1.455, 1.488, z - 0.004)
        * (1 - s(0.12, 0.147, u))
    )
    temples = s(0.115, 0.152, y)
    brow = bell(u - 0.033, 0.016) * bell(z - 1.557 + 0.010 * s(0.038, 0.061, u), 0.0033) * temples
    socket = bell(u - 0.031, 0.017) * bell(z - 1.54, 0.008) * temples
    moustache = bell(z - 1.488, 0.005) * s(0.032, 0.015, u) * s(0.132, 0.152, y)
    beard = s(1.526, 1.476, z) * s(0.09, 0.15, y)
    lips = bell(z - 1.478, 0.0038) * s(0.037, 0.016, u) * temples
    cheek = bell(z - 1.513, 0.016) * bell(u - 0.052, 0.017) * s(0.06, 0.12, y)
    variation = 1.0 + 0.035 * fbm(real(x * 144 + z * 145), real(y * 131 - z * 21), 42)
    tint = real([1.0, 0.771, 0.625]) + (cheek + 0.8 * ear + lips)[:, None] * real(
        [0.012, -0.067, -0.058]
    )
    color = (
        tint
        * (
            variation
            * (1 - 0.39 * socket - 0.70 * brow - 0.12 * moustache - 0.076 * beard - 0.30 * lips)
        )[:, None]
    )
    return (v, f, N, sky_blockage, skin, ear, hair, color), (cf, ff, cn, ch, silk)


def makeup(n, rot, cam):
    (v, f, N, sky_blockage, alpha, ear, hair, tint), (cf, ff, cn, ch, silk) = model()
    lightdir, key, shade, rim = {
        4: ([0.775, -0.432, 0.61], 201.0, 87.0, 125.0),
        19: ([-0.86, -0.67, 0.78], 144.0, 74.0, 77.0),
        22: ([-0.51, -0.15, 0.89], 16.0, 6.0, 8.0),
    }[n]
    L = norm(real(lightdir))
    V = norm(-cam)

    def light(normals):
        u = normals @ rot.T
        facing = clamp(u @ V)
        ndl = u @ L
        edge = (1.0 - facing) ** 2.8
        return ndl, u[:, 1], edge

    ndl, down, viewedge = light(N)
    # Light falloff under the brim, neck and far cheek. Warm transmission on thin cartilage.
    x, y, z = v.T
    under = s(1.605, 1.542, z)
    ao = (1.0 - 0.68 * sky_blockage) * (0.65 + 0.35 * under) * (0.76 + 0.24 * s(1.442, 1.488, z))
    active = s(1.61, 1.561, z)
    front = (0.98 - 0.18 * down) * shade
    value = front * (0.16 + 0.84 * ao) + key * clamp(ndl + 0.044) ** 0.78 * ao * active
    value += shade * 0.20 * clamp((N @ rot.T) @ norm(real([0.84, -0.18, -0.62]))) * ao
    value += rim * viewedge * s(0.10, 0.93, ndl) * (0.46 + 0.54 * active)
    red = ear * (0.48 + 0.52 * s(-0.52, 0.78, ndl))
    pigment = tint * value[:, None] + red[:, None] * real([0.52, 0.112, 0.055]) * shade
    pigment = mix(pigment, real([0.19, 0.179, 0.185])[None, :] * value[:, None], hair[:, None])
    if n == 19:
        pigment = pigment * real([1.0, 0.94, 0.85]) + real([8.1, 5.4, 2.4])
    if n == 22:
        pigment = pigment * real([0.99, 1.07, 1.34]) + 0.4
    result = [(v, f, pigment, alpha)]
    for side in [-1, 1]:
        eye, normals, tris = sphere([side * 0.0315, 0.138, 1.5364], [0.0117, 0.01165, 0.0114])
        focus = np.hypot(eye[:, 0] - side * 0.032, eye[:, 2] - 1.536)
        white = s(0.004, 0.0055, focus)
        eye_rgb = (0.23 + white * 0.91) * (0.48 + 0.15 * clamp((normals @ rot.T) @ L)) * shade
        result.append((eye, tris, eye_rgb[:, None] * real([1.0, 0.90, 0.79]), np.ones(len(eye))))
    ndl, down, edge = light(cn)
    tone = (0.18 - 0.07 * down + 0.018 * np.cos(5 * ch)) * shade
    tone += (clamp(ndl + 0.16) ** 2.25 * 0.52 * key + rim * edge * clamp(ndl + 0.1) ** 0.86) * (
        0.35 + 0.65 * s(0.11, 0.39, ch)
    )
    tone *= 1.0 - 0.34 * silk + 0.19 * bell(ch - 0.12, 0.025)
    tone *= 1.0 + np.random.default_rng(76).normal(0, 0.036, len(cf))
    cloth = (
        tone[:, None] * real([0.88, 0.961, 1.068])
        + clamp(ndl * 1.35)[:, None] ** 3 * real([0.16, 0.04, -0.20]) * tone[:, None]
    )
    if n == 19:
        cloth += real([10.0, 6.0, 1.0])
    result.append((cf, ff, cloth, np.ones(len(cf))))
    vertices = []
    tri = []
    color = []
    base = 0
    for mesh, faces, cc, opacity in result:
        vertices.append(mesh)
        tri.append(faces + base)
        color.append(np.c_[cc, opacity])
        base += len(mesh)
    return np.concatenate(vertices), np.concatenate(tri), np.concatenate(color)


def face(n, t, scale=3, delta=(0.0, 0.0)):
    q = rig(n, t)[1]
    base, M, lens, centre = transform(n, t)
    anchor = base + head(q, PIVOT) @ M.T
    rot = M @ q["look"]
    v, f, rgba = makeup(n, rot, anchor)
    posed = (v - PIVOT) @ rot.T + anchor
    xy = posed[:, :2] * lens / posed[:, 2:3] + centre + delta
    rect = (*np.int32(xy.min(0) - 3), *np.int32(xy.max(0) + 4))
    return rect, raster(np.c_[xy, posed[:, 2]], f, rgba, rect, sub=scale)


def finish(pic, n, t, motion=1.0, amount=1.0):
    rect, a = face(n, t, 3 if n == 4 else 4)
    old = region(pic, rect)
    base = old.copy()
    strength = motion * amount * {4: 0.92, 19: 0.94, 22: 0.47}[n]
    silhouette_mix(old, a, strength, 0.50 if n == 19 else 0.58)
    # Recover the take's high-value rim light without the unlit face underneath.
    if n == 4:
        rim = s(65.0, 215.0, lum(base)) * s(0.05, 0.68, gauss(a[..., 3], 1.1))
        old[:] += np.maximum(0.0, base - old) * rim[..., None] * 0.94
    if n == 19:
        old[:] += np.maximum(0.0, base - old) * s(33.0, 87.0, lum(base))[..., None] * 0.58
