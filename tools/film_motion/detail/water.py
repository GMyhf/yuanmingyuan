"""Night water. Sample reflected radiance with camera-projected capillary and gravity waves."""

from studio import (
    bell,
    fbm,
    gauss,
    grid,
    lum,
    math,
    mix,
    np,
    real,
    region,
    rgb_at,
    s,
)
from actors import view
from media import FPS
from boat_camera import stage, transform
from boat_plate import shed
from silk import fixtures


def lake_coordinates(n, t, X, Y):
    eye, aim, _, _, lens, _ = stage(n, t)
    _, _, f, c = transform(n, t)
    u = (X - real(c[0])) / real(f)
    v = (Y - real(c[1])) / real(f)
    # Inverse perspective intersections with the lake. Use camera-relative coordinates
    # to avoid losing subpixel phase to the large map origin.
    T = real(view(aim - eye))
    q = -real(eye[2]) / (u * T[0, 2] + v * T[1, 2] + T[2, 2])
    return (
        real(eye[0] - 818.0) + q * (u * T[0, 0] + v * T[1, 0] + T[2, 0]),
        real(eye[1] + 1.0) + q * (u * T[0, 1] + v * T[1, 1] + T[2, 1]),
    )


def slope(n, t, X, Y):
    xx, yy = lake_coordinates(n, t, X, Y)
    clock = t / FPS
    dx = np.zeros_like(xx)
    dy = np.zeros_like(xx)
    xi = 0.18 * xx + 0.93 * yy
    eta = 0.85 * xx - 0.18 * yy
    # Height gradients for a directional spectrum. The dispersion relation is
    # omega^2 = g k + (surface tension/density) k^3. No reseeding between frames.
    p = fbm(0.43 * xi, 0.34 * eta, 311)
    for a, h, weight, seed in (
        (0.57, 1.74, 0.57, 3.0),
        (-0.32, 1.38, 0.51, 0.1),
        (0.16, 0.97, 0.37, 2.21),
        (-0.69, 0.87, 0.30, 0.44),
        (0.39, 0.78, 0.26, 1.92),
        (0.22, 0.61, 0.14, 3.2),
    ):
        c = math.cos(a)
        s0 = math.sin(a)
        wave = math.tau / h
        w = math.sqrt(9.81 * wave + 0.000072 * wave**3)
        gradient = np.cos(wave * (eta * c + xi * s0 + 0.097 * p) + w * clock + seed)
        dy += weight * gradient * c
        dx += weight * gradient * s0
    return dx * (0.88 + 0.24 * p), dy * (0.86 + 0.22 * p)


def shimmer(pic, t):
    # Reflect only the existing scene below the hull. Leave the real boat, the points
    # of oar entry and the wake immediately behind the boat completely intact.
    n = 22
    box = (440, 426, 1502, 701)
    plate = region(pic, box)
    X, Y = grid(box)
    hx, hy = shed(n, t, [0.0, 0.0, 0.0], True)
    lx, ly, *_ = next(fixtures(n, t))
    _, y0 = shed(n, t, [0.92, 0.50, 1.38], True)
    offset = X - lx
    anchor = bell(offset, 23.0) * bell(Y - y0, 20.0)
    falloff = s(hy + 10.0, hy + 47.0, Y) * s(693.0, 573.0, Y) * s(478.0, 238.0, abs(X - hx))
    dx, dy = slope(n, t, X, Y)
    ux = real(X - box[0] + np.clip(2.78 * dx, -3.68, 3.68))
    vy = real(Y - box[1] + np.clip(1.91 * dy, -3.5, 3.5))
    reflected = rgb_at(plate, ux, vy)
    spec = s(25.0, 137.0, reflected[..., 0] - reflected[..., 2] + 12.0) * anchor
    spread = gauss(spec, 4.4)
    value = mix(plate, reflected, 0.70 * falloff)
    value += ((0.97 * dy + 0.44 * dx) * s(4.0, 34.0, lum(plate)) * falloff)[..., None] * real(
        [0.74, 1.0, 1.28]
    )
    # Amber is reflected by fewer facets at the edges. The soft component has a longer tail.
    value += spec[..., None] * real([-5.0, -15.0, -20.0])
    value += (spread * (1.0 - spec) * falloff)[..., None] * real([42.0, 17.0, 6.0])
    plate[:] = value
