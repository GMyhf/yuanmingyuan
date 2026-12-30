"""Project the floor and timber in their original metric coordinates, then light across the surfaces."""

from studio import (
    Filter,
    H,
    Image,
    W,
    bell,
    clamp,
    fbm,
    gauss,
    grid,
    lru_cache,
    lum,
    noise,
    np,
    real,
    region,
    s,
    taper,
)
from actors import RV, project, frame_walk, cast, CAM
import v152_walk as walk
import v160_boat as boards
import v140_rower as hull
from boat_camera import transform, SEAT, project_row
from boat_motion import rig
from relief import triangles, raster


@lru_cache(2)
def floor_rays(n):
    # Sample at 1/2 resolution. Area at the foot of the nearest column is out of focus.
    box = (468, 484, 1688, 804)
    X, Y = grid(box)
    x = (X[::2, ::2] + 0.5 - 959.5) / (W * 52.0 / 36.0)
    y = (Y[::2, ::2] + 0.5 - 401.5) / (W * 52.0 / 36.0)
    direction = real(np.stack([x, y, np.ones_like(x)], -1) @ real(RV))
    r = direction * (CAM[n, 0][1] / direction[..., 2:3])
    return box, r[..., 0], r[..., 1]


def scale_map(a, shape):
    return np.asarray(Image.fromarray(real(a)).resize((shape[1], shape[0]), Filter.BILINEAR))


def stone(x, y):
    # Pores and small areas of wear with diffuse edges. No screen-space grit.
    wash = fbm(x * 5.25, y * 4.8, 206)
    patina = fbm(x * 17.0, y * 15.8, 203)
    shards = noise(x * 79.0 + patina * 0.38, y * 47.0 + wash, 201)
    grains = 0.56 * wash + 0.38 * patina + 0.28 * shards
    return grains + 0.45 * wash - 0.40 * bell(patina - 0.83, 0.16) * clamp(-shards + 0.5)


@lru_cache(1)
def still_stone():
    _, x, y = floor_rays(21)
    grain = stone(x, y)
    grain.flags.writeable = False
    return grain


def tile(pic, n, t):
    box, x, y = floor_rays(n)
    plate = region(pic, box)
    travel = t * 0.40336134 / 24.0 if n == 13 else 0.0
    world = y + travel
    area = taper(x, -0.425, -0.295, 1.7, 1.91) * s(37.0, 22.0, y)
    speck = still_stone() if n == 21 else stone(x, world)
    # Never accumulate falloff on the cached material when developing sequential frames.
    speck = speck * (s(28.0, 13.0, y) * 0.71 + 0.29)
    if n == 21:
        # Indirect light is gated by the actual amount of light in the source, including the dimming ramp.
        near = s(47.0, 83.0, t)
        far = s(7.0, 55.0, t)
        a = (0.3 + 0.70 * near) * bell(world - 7.05, 2.8)
        b = (0.25 + 0.75 * far) * bell(world - 13.1, 3.92)
        pool = (
            bell(x - 0.024, 0.213) * a
            + bell(x - 1.19, 0.303) * (a + 0.23 * b)
            + bell(x - 0.201, 0.133) * b
        )
        glaze = 0.118 * speck + 0.16 * pool - 0.028
    else:
        glaze = 0.043 * speck - 0.011
    base = lum(plate)
    delta = scale_map(glaze * area, plate.shape[:2])
    if n == 21:
        mask = s(9.0, 39.0, base) * s(136.0, 83.0, base)
        k = delta * mask
        plate[:] += (k * base)[..., None] * real([1.24, 0.94, 0.71])
    else:
        plate[:] += (delta * (s(25.0, 66.0, base) * s(245.0, 193.0, base) * base))[
            ..., None
        ] * real([0.99, 1.0, 1.01])
    # Ground the feet. Three samples follow the heel, ball, and toe of the separate shoe.
    cast(n)
    for b in (0, 1):
        for side in (-1, 1):
            pin = (side * walk.HALF, 0.0, walk.ANKLE)
            toe = walk.foot(
                np.array([[pin[0], yy, 0.001] for yy in (-0.048, 0.044, 0.153)]),
                side,
                pin,
                frame_walk(n, t),
                b,
            )
            contacts = toe.copy()
            contacts[:, 2] = 0.0
            p = project(n, b, t, contacts)
            ppm = abs(project(n, b, t, contacts[0] + [0.25, 0.0, 0.0])[0] - p[0, 0]) * 4
            u, v = p.mean(0)
            rect = (
                int(u - 0.36 * ppm),
                int(v - 0.127 * ppm),
                int(u + 0.36 * ppm),
                min(H, int(v + 0.16 * ppm)),
            )
            X, Y = grid(rect)
            parts = region(pic, rect)
            opacity = 0.0
            for (hx, hy), dz in zip(p, np.maximum(0.0, toe[:, 2])):
                weight = 0.28 / (1.0 + 12.0 * dz)
                opacity = opacity + weight * bell((X - hx) / ppm, 0.055 + dz * 0.62) * bell(
                    (Y - hy) / ppm, 0.012 + dz * 0.24
                )
            diffuse = bell((X - u) / ppm, 0.132) * bell((Y - v) / ppm, 0.031) * 0.135
            shadow = clamp(opacity + 0.92 * diffuse) * s(5.0, 26.0, lum(parts))
            parts[:] *= 1.0 - shadow[..., None] * (0.68 if n == 21 else 0.57)


@lru_cache(3)
def planks(n):
    side = 1 if n == 22 else -1
    x = np.linspace(boards.TAIL, boards.NOSE, 90)
    upper, low, keel, rail = boards.section(x)
    A = np.stack([x, boards.MID(x) + side * upper, rail], 1)
    B = np.stack([x, boards.MID(x) + side * low, keel], 1)
    q = np.array([0.005, 0.08, 0.24, 0.47, 0.72, 1.0])[:, None, None]
    hulls = A + (B - A) * q + (0.0, side * 0.030, 0.0) * (4.0 * q * (1.0 - q))
    rest = hulls.reshape(-1, 3)
    ref = np.column_stack(
        [rest[:, 0], np.repeat(q[:, 0, 0], len(x)), rest[:, 2], np.ones(len(rest))]
    )
    return (rest - hull.SEAT) @ SEAT, triangles(len(q), len(x), False), ref


def wood(pic, n, t, strength=1.0):
    if n == 22 or strength <= 0:
        return
    pts, tri, uv = planks(n)
    base, M, lens_px, c = transform(n, t)
    xyz = pts @ M.T + base
    pos = xyz[:, :2] * lens_px / xyz[:, 2:] + c
    mn, mx = pos.min(0), pos.max(0)
    if (mx <= 0).any() or mn[0] >= W or mn[1] >= H:
        return
    rect = (
        max(int(mn[0]) - 2, 0),
        max(int(mn[1]) - 2, 0),
        min(int(mx[0]) + 3, W),
        min(int(mx[1]) + 3, H),
    )
    plate = region(pic, rect)
    A = raster(np.column_stack((pos, xyz[:, 2])), tri, uv, rect, sub=1)
    u, q, z, a = A.transpose(2, 0, 1)
    p = rig(n, t)[1]
    X, Y = grid(rect)
    tip = p["top"]
    (ax, ay), (bx, by) = project_row(n, t, np.array([tip, tip + p["axis"]]))
    d = np.abs((X - ax) * (by - ay) - (Y - ay) * (bx - ax)) / np.hypot(bx - ax, by - ay)
    coverage = s(0.022, 0.043, d / (lens_px / base[2]))
    level = lum(plate)
    color = s(-3.0, 18.0, plate[..., 0] - plate[..., 2]) * s(164.0, 123.0, level)
    shade = s(0.0, 0.023, z) * s(0.003, 0.028, q) * a * color * coverage
    fleck = fbm(u * 2.2 + 1.15, q * 14, 100)
    vv = q + 0.011 * fleck + 0.016 * np.sin(5.4 * u + q * 3.0)
    rays = fbm(u * 7.0 + q, vv * 93.0, 110)
    fibers = noise(u * 8.0, vv * 46.0, 114)
    plies = 0.0
    for sep in (0.24, 0.47, 0.72):
        plies = plies - 0.188 * bell(q - sep, 0.010) + 0.064 * bell(q - sep - 0.019, 0.012)
    wet = bell(z - 0.034 - 0.009 * fleck, 0.017)
    chafe = bell(q - 0.034, 0.023) * (0.16 + 0.28 * clamp(fleck + 0.45))
    patina = 0.15 * fleck + 0.102 * rays + 0.074 * fibers + plies - 0.21 * wet + chafe - 0.048
    # Roughness softens the lacquer even where sunlight clips the original rail.
    delta = (plate * patina[..., None] + real([4.5, 4.2, 4.0])) * shade[..., None]
    plate[:] += strength * gauss(delta, 0.79 if n == 4 else 0.65) * (0.91 if n == 4 else 0.77)
