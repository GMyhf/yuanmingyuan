"""Fit undyed seams and weathering to the film's existing canopy and valance."""

from studio import (
    bell,
    clamp,
    fbm,
    gauss,
    grid,
    lru_cache,
    lum,
    mix,
    norm,
    np,
    real,
    region,
    rgb_at,
    s,
    taper,
)
from boat_plate import sheddir
from boat_camera import transform, project_row, head, SEAT
from boat_motion import rig
from relief import triangles, raster


@lru_cache(1)
def pattern():
    # Original arch, inclination and projected hems (v140_rower.shed).
    nu, nv = 97, 61
    x, y = np.meshgrid(np.linspace(-1, 1, nu), np.linspace(-1, 1, nv), indexing="ij")
    z = 1.642 + 0.13 * (1.0 - abs(y) ** 1.5) - 0.018 * np.cos(x * np.pi) * (1.0 - y * y)
    arch = np.stack((x * 1.02, y * 0.59, z), -1)
    border = np.concatenate((arch[:, 0], arch[-1, 1:], arch[-2::-1, -1], arch[0, -2:0:-1]))
    walk = np.r_[0, np.cumsum(np.linalg.norm(np.diff(border, axis=0), axis=1))]
    away = norm(border * (1.0, 1.0, 0.0))
    k = np.linspace(0, 1, 6)[:, None]
    skirt = (
        border[None]
        + away * (0.006 * np.sin(k * 1.5) + 0.010 * np.sin(walk * 34.0) * k)[..., None]
        - (0.0, 0.0, 1.0) * k[..., None] * 0.15
    )
    v = np.concatenate((arch.reshape(-1, 3), skirt.reshape(-1, 3)))
    tri = np.concatenate((triangles(nu, nv, False), nu * nv + triangles(6, len(border), True)))
    # Store rest-space coordinates. A signed third component distinguishes the two surfaces.
    uv = np.column_stack(
        (v[:, :2], np.r_[np.full(nu * nv, -1.0), np.repeat(k[:, 0], len(border))], np.ones(len(v)))
    )
    return v, tri, uv, np.tile(walk, 6), np.repeat(k[:, 0], len(border))


def maps(n, t):
    v, tri, uv, walk, k = pattern()
    q = sheddir(v)
    tm = t / 24.0 + 0.5
    q[-len(k) :, :2] += (
        k[:, None] ** 2
        * np.stack(
            (0.010 * np.sin(tm * 2.1 + walk * 5), 0.014 * np.sin(tm * 1.7 + walk * 3.1 + 1)),
            axis=-1,
        )
        @ SEAT[:2, :2]
    )
    base, M, lens_px, c = transform(n, t)
    xyz = q @ M.T + base
    pos = xyz[:, :2] * lens_px / xyz[:, 2:] + c
    box = tuple(np.r_[np.floor(pos.min(0) - 4), np.ceil(pos.max(0) + 5)].astype(int))
    # Suppress the inside of the roof and the wall facing away from the light.
    faces = xyz[tri]
    normal = np.cross(faces[:, 1] - faces[:, 0], faces[:, 2] - faces[:, 0])
    facing = (normal * faces[:, 0]).sum(-1) > 1e-10
    A = raster(np.column_stack((pos, xyz[:, 2])), tri[facing], uv, box, sub=2)
    a = A[:, :, 3]
    u, v, k = (A[:, :, :3] / np.maximum(a[..., None], 0.01)).transpose(2, 0, 1)
    # The original model has 97 vertices along the projected lower binding of the near side.
    trim = pos[len(pos) - len(walk) // 6 : len(pos) - len(walk) // 6 + 97].copy()
    return box, u, v, k, a, lens_px / base[2], trim


def canvas(pic, n, t, strength=1.0):
    if strength <= 0:
        return
    box, u, v, k, a, ppm, trim = maps(n, t)
    X, Y = grid(box)
    plate = region(pic, box)
    former = plate.copy()
    luma = lum(former)
    # Render the cloth in material coordinates. End panels turn away from the sun.
    onroof = s(-0.10, -0.77, k)
    down = clamp(k)
    end = s(0.539, 0.581, abs(v))  # long, exposed sides
    wall = mix(v, u, end)
    dry = fbm(5.0 * u + 1.07, 7.4 * v + k * 0.95, 11)
    flake = fbm(u * 34.0 + v, k * 6.0 + v * 30.0, 45)
    irregular = fbm(u * 12.0 + 1.6, v * 7.9 + 2.1 * k, 6)
    stitch = np.minimum(abs(u + 0.70), abs(u - 0.514))
    stitch = np.minimum(stitch, abs(u - 0.061))
    # Unbleached double seams and the narrow dark channel on the sunward side.
    edge = stitch + 0.002 * irregular
    slot = bell(edge, 0.0059)
    ridge = bell(edge - 0.012, 0.005)
    band = bell(abs(u) - 0.948, 0.016)
    rib = bell(abs(u) - 0.938, 0.005)
    joint = -0.198 * slot + 0.11 * ridge - 0.125 * band + 0.13 * rib
    curl = (
        wall
        + 0.016 * np.sin(8.4 * wall + 2.0 * v)
        + 0.008 * irregular
        + 0.022 * down * (0.66 * dry + 0.63 * wall)
    )
    fade = 0.44 + 0.44 * np.sin(12.5 * wall + 0.81) + 0.31 * flake
    pleat = (
        0.19 * np.sin(25.0 * curl - 0.3)
        + 0.19 * np.sin(41.5 * curl + 1.6)
        + 0.11 * np.cos(67.0 * curl + 0.33)
    ) * fade
    gather = bell(1.0 - abs(u), 0.25) * np.cos(22.0 * v + 4.8 * u - 2.0 * down)
    hem = bell(down - 0.82, 0.054)
    roll = bell(down - 0.928, 0.044)
    shade = (
        0.85
        + 0.09 * np.cos(5.0 * wall + 0.2)
        + 0.084 * dry
        + 0.047 * flake
        + 0.032 * irregular
        + joint * 0.65
        + (0.28 + down * 0.71) * pleat
        - 0.098 * gather
        - 0.14 * hem
        + 0.16 * roll
        - 0.064 * down
        + 0.115 * bell(down, 0.111)
    )
    shade = np.clip(shade, 0.42, 1.27)
    top = (
        0.983
        + 0.033 * dry
        + 0.024 * flake
        + 0.023 * irregular
        + joint * 0.56
        - 0.050 * np.cos(5.3 * u - 0.08)
        + 0.026 * np.sin(14.0 * v + 1.0)
        - 0.12 * bell(abs(v) - 0.578, 0.012)
        + 0.04 * gather
    )
    if n == 4:
        # Hard light along the grazing edge split by the weave, skylight on the end panel.
        panel = real([36.0, 51.0, 61.0]) * shade[..., None]
        white = real([185.0, 175.0, 155.0]) * shade[..., None] + real([5.0, 10.0, 16.0])
        face = mix(panel, white, end)
        sun = (0.86 + 0.17 * s(-0.22, -0.54, v) - 0.15 * s(0.03, 0.38, v)) * top
        roof = real([227.0, 216.0, 192.0]) * sun[..., None]
        # Retain the original radiance at the edge of the projected surface.
        roof = mix(roof, former, 0.28)
        face = mix(face, former, 0.034 + 0.59 * (1.0 - end))
        strength_col = 0.99
    elif n == 19:
        face = real([54.0, 47.0, 45.0]) * shade[..., None] + real([6.0, 6.0, 9.0])
        face *= 0.85 + 0.15 * end[..., None]
        roof = real([93.0, 80.0, 69.0]) * top[..., None] * s(0.12, -0.50, v)[..., None] + real(
            [29.0, 26.0, 31.0]
        )
        roof = mix(roof, former, 0.38)
        face = mix(face, former, 0.24)
        strength_col = 0.83
    else:
        face = real([7.0, 10.0, 16.0]) * shade[..., None]
        # A little spill from the boat light through the thin edge of the textile.
        face += (bell(u - 0.715, 0.106) * down**1.5 * end)[..., None] * real([23.0, 10.0, 3.0])
        roof = real([23.0, 32.0, 47.0]) * top[..., None]
        roof = mix(roof, former, 0.37)
        face = mix(face, former, 0.46)
        strength_col = 0.82
    target = mix(face, roof, onroof)
    # Distinguish the rower from dark pieces of fabric. Protect the original silhouette.
    p = rig(n, t)[1]
    hc = project_row(n, t, head(p))
    dx, dy = (X - hc[0]) / ppm, (Y - hc[1]) / ppm
    sh = project_row(n, t, head(p, np.array([0.0, 0.0, 1.348])))
    shadow = np.hypot((X - sh[0]) / (0.238 * ppm), (Y - sh[1]) / (0.201 * ppm))
    clean = s(0.125, 0.167, np.hypot(dx, (dy - 0.085) * 0.58)) * s(0.93, 1.25, shadow)
    if n == 4:
        clean *= mix(0.34, 1.0, s(0.03, 0.87, end + onroof))
        clean *= s(6.0, 20.0, luma)
    amount = clean * strength * strength_col
    # Dampen the aliasing from the original repeated specular pattern.
    new = gauss((target - former) * a[..., None], 0.49 if n == 4 else 0.58)
    plate[:] += gauss(amount, 0.55)[..., None] * new
    if n == 4:
        binding(plate, X, Y, box, trim, strength)


def binding(plate, X, Y, box, trim, strength):
    """Roll the narrow binding over the anti-aliased lower edge of the existing textile."""
    x0, y0, x1, y1 = box
    x = trim[:, 0]
    sill = real(np.interp(X[0], x, trim[:, 1]))[None, :]
    side = taper(X, x[0] - 0.32, x[0] + 2.1, x[-1] - 2.65, x[-1] + 0.07)
    # Use light from the same panel several millimetres above its hem. It is already
    # registered to the moving hull, so the short seam follows the wind without crawling.
    j = Y - sill
    weight = side * taper(j, -3.24, -1.6, -0.11, 1.51) * strength
    xx = np.arange(plate.shape[1], dtype="f4")[None, :]
    cloth = rgb_at(gauss(plate, 0.69), xx, sill - y0 - 3.62)
    roll = (
        1.0
        - 0.098 * bell(j + 1.86, 0.56)
        + 0.038 * bell(j + 0.63, 0.48)
        - 0.133 * bell(j - 0.24, 0.51)
    )
    plate[:] = mix(plate, cloth * roll[..., None], weight)
