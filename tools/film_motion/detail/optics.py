"""Filmic highlight response, mixed-colour illumination and selective depth separation."""

from studio import (
    Filter,
    H,
    Image,
    PchipInterpolator,
    W,
    byte,
    clamp,
    gauss,
    grid,
    lru_cache,
    lum,
    mix,
    np,
    pack_delta,
    real,
    region,
    rgb,
    s,
    taper,
)
from boat_camera import transform, project_row, head
from boat_motion import rig, influence
import canvas
import rowcloth
import surface
import silk
import fabric
import water


def quiet_berth(pic, t):
    # A red-green moored boat in the middle distance is in a different focal plane.
    box = 855, 359, 1529, 631
    X, Y = grid(box)
    view = region(pic, box)
    local = lum(view)
    R, G, B = view.transpose(2, 0, 1)
    p = rig(4, t)[1]
    base, M, lens_px, c = transform(4, t)
    ppm = lens_px / base[2]
    tip = p["top"]
    (ax, ay), (bx, by) = project_row(4, t, np.array([tip, tip + p["axis"]]))
    d = np.abs((X - ax) * (by - ay) - (Y - ay) * (bx - ax)) / np.hypot(bx - ax, by - ay)
    border = project_row(4, t, head(p, np.array([0.0, 0.0, 1.01])))
    offset = (X - border[0]) / ppm
    # Camera parallax against a static boat. Protect the foreground oar and railing.
    cx = 1467.0 - 0.76 * t
    x = X - cx
    y = Y - 500.0 + 0.038 * (t - 60)
    bound = taper(x, -478.0, -405.0, -3.0, 21.0) * taper(y, -87.0, -57.0, 82.0, 117.0)
    fringe = s(0.182, 0.295, abs(offset))
    cool = s(6.0, 21.0, B - R) * s(0.0, 8.0, B - G)
    background = bound * s(3.6, 9.0, d) * (1.0 - cool * (1.0 - fringe))
    red = s(17.0, 52.0, R - G) * s(-1.0, 21.0, R - B)
    teal = s(3.0, 23.0, G - R) * s(-1.0, 19.0, G - B + 7.0)
    cyan = s(3.0, 21.0, B - R) * s(1.0, 17.0, G - R)
    xline = Y - 504.0 + 0.16 * x + 0.012 * t
    band = taper(xline, -18.0, 9.0, 29.0, 54.0) * s(-249.0, -166.0, x) * s(27.0, 12.0, x)
    paint = np.maximum.reduce([red, teal, cyan])
    paint = gauss(paint, 0.85)
    mute = clamp(0.74 * paint + 0.43 * band + 0.07) * background
    shade = local[..., None] * real([1.015, 0.952, 0.834]) + real([10.0, 10.0, 11.0])
    toned = mix(view, shade, mute)
    softened = gauss(toned, 1.76)
    strength = (0.66 * paint + 0.27 * band + 0.08) * background
    value = mix(toned, softened, clamp(gauss(strength, 0.63)))
    value += ((61.0 - local) * 0.155 * background * clamp(paint + band))[..., None]
    view[:] = value


@lru_cache(1)
def glass():
    y, x = np.ogrid[:H, :W]
    px = real((x - 961.0) / 1028.0)
    py = real((y - 398.0) / 649.0)
    return px, py, real((px * px + 0.66 * py * py) ** 1.36)


LUMA = np.array(
    [0.0, 6.0, 12.0, 20.0, 32.0, 48.0, 70.0, 96.0, 128.0, 165.0, 200.0, 225.0, 244.0, 255.0]
)
TARGET = {
    4: [3.0, 8.0, 14.0, 22.0, 36.0, 52.0, 73.0, 98.0, 127.0, 162.0, 197.0, 220.0, 235.0, 243.0],
    13: [3.0, 7.0, 14.0, 23.0, 36.0, 53.0, 74.0, 99.0, 131.0, 166.0, 200.0, 221.0, 235.0, 243.0],
    19: [2.0, 6.0, 12.0, 20.0, 34.0, 52.0, 74.0, 100.0, 130.0, 166.0, 197.0, 219.0, 236.0, 244.0],
    21: [2.0, 8.0, 16.0, 26.0, 40.0, 58.0, 82.0, 107.0, 138.0, 173.0, 201.0, 224.0, 240.0, 247.0],
    22: [1.0, 7.0, 14.0, 24.0, 36.0, 54.0, 77.0, 104.0, 137.0, 173.0, 202.0, 224.0, 239.0, 246.0],
}


@lru_cache(5)
def curve(n):
    return real(PchipInterpolator(LUMA, real(TARGET[n]) - LUMA)(np.arange(256)))


def scatter(luma, n):
    # Approximate the wide luminous veil from the brightest sources using a linear
    # half-stop knee, evaluated at 1/8 resolution for the original 1080 scope plate.
    low = np.asarray(Image.fromarray(real(luma)).resize((W // 8, H // 8), Filter.BILINEAR))
    threshold = {4: 153.0, 13: 143.0, 19: 132.0, 21: 58.0, 22: 86.0}[n]
    q = clamp((low - threshold) / (235.0 - threshold)) ** 1.38
    soft = gauss(q, 1.22)
    spread = gauss(q, 5.65)
    gain = {4: 15.0, 13: 19.0, 19: 19.0, 21: 31.0, 22: 25.0}[n]
    return surface.scale_map((0.55 * soft + 0.45 * spread) * gain, (H, W))


def photometry(pic, n, t):
    luma = lum(pic)
    R, G, B = pic.transpose(2, 0, 1)
    x, y, r2 = glass()
    curve_gain = curve(n)[byte(luma)]
    flare = scatter(luma, n)
    # Shoulder levels go down as the local halation rises. Keep the underlying contrast.
    dye = {
        4: (0.834, 0.051),
        13: (0.89, 0.057),
        19: (0.926, 0.054),
        21: (0.935, 0.045),
        22: (0.904, 0.039),
    }
    sat, fall = dye[n]
    cold = real(
        {
            4: [-0.7, 0.9, 2.6],
            13: [-0.39, 0.47, 1.57],
            19: [-0.39, 0.60, 2.5],
            21: [-0.28, 0.34, 0.78],
            22: [-0.10, 0.55, 1.1],
        }[n]
    )
    warm = real(
        {
            4: [1.03, 0.98, 0.87],
            13: [1.05, 0.96, 0.85],
            19: [1.047, 0.96, 0.827],
            21: [1.36, 0.80, 0.43],
            22: [1.10, 0.83, 0.62],
        }[n]
    )
    saturation = real(sat)
    if n == 4:
        # Distant foliage receives more light through the air, closer stone retains its blacks.
        leaves = s(5.0, 33.0, G - B) * s(-14.0, 5.0, G - R) * s(0.286, -0.045, y)
        far = leaves * (0.48 + 0.52 * s(0.25, 0.547, x))
        saturation = sat - 0.19 * leaves
        curve_gain += far * (10.0 - 0.111 * luma)
        curve_gain += s(0.47, 0.574, x) * s(0.43, 0.14, y) * (7.0 - luma * 0.06)
    elif n == 19:
        # The reverse rim on the near bank still comes from the low sun.
        curve_gain += s(0.24, -0.29, y) * (3.1 - 0.036 * luma)
        warm = real([1.058, 0.972, 0.837])
    elif n == 21:
        # Reduce clipped red on the lacquer without turning the lamps grey.
        lacquer = s(20.0, 74.0, R - G) * s(108.0, 46.0, luma)
        saturation = sat - 0.152 * lacquer
        curve_gain += 2.1 * lacquer
    elif n == 22:
        # Retain separation between the hull and the far bank, with a deeper foreground.
        curve_gain += s(-0.09, -0.29, y) * 1.3 - s(0.04, 0.51, y) * 1.6
    show = 1.0 - fall * r2
    blacklight = s(144.0, 22.0, luma) * s(-1.0, 16.0, luma)
    local = (luma + curve_gain) * show
    halation = flare * (1.0 - 0.94 * s(44.0, 238.0, luma))
    for i in range(3):
        v = pic[..., i]
        v[:] = local + ((v - luma) * saturation) * show + blacklight * cold[i] + halation * warm[i]
    # Soft shoulder per channel above a warm specular source. No crushed whites.
    for i in range(3):
        z = pic[..., i]
        high = np.maximum(z - 229.0, 0.0)
        z[:] += high / (1.0 + 0.011 * high) - high


def process(native, n, t, hall=None):
    """Apply one shot-local frame. The original video planes are never mutated."""
    gain = influence(n, t) if n == 4 else 1.0
    if gain <= 0:
        return native
    original = rgb(native)
    z = original.copy()
    if n in (4, 19, 22):
        if n == 4:
            quiet_berth(z, t)
        surface.wood(z, n, t)
        canvas.canvas(z, n, t)
        if n == 22:
            silk.shade(z, n, t)
            water.shimmer(z, t)
        rowcloth.coat(z, n, t)
    else:
        if hall is None or hall.n != n:
            raise ValueError("Expected the matching shot registration")
        surface.tile(z, n, t)
        silk.shade(z, n, t)
        fabric.hall_light(z, n, t, hall, amount=1.0 if n == 13 else 0.79)
    photometry(z, n, t)
    if n in (4, 13):
        # Keep the original caption text, including the edges of its antialiasing.
        box = (61, 651, 244, 767)
        before = region(original, box)
        after = region(z, box)
        X, Y = grid(box)
        k = taper(X, 66, 98, 201, 237) * taper(Y, 655, 678, 741, 762)
        after[:] = mix(after, before, k)
    if gain < 1.0:
        z = mix(original, z, gain)
    return pack_delta(native, original, z)
