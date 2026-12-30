"""Re-light the lanterns on the actual dimmer curves, with opaque end caps and thread."""

from studio import (
    H,
    W,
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
from boat_plate import shed


def fixtures(n, t):
    if n == 21:
        rows = [
            [(812, 126, 48, 50), (1313, 129, 48, 50)],
            [(831, 281, 28, 29), (1125, 282, 28, 29)],
            [(839, 345.5, 20.2, 20.5), (1047, 346, 20, 20.5)],
        ]
        for i, row in enumerate(rows):
            for j, item in enumerate(row):
                yield *item, i, j
    elif n == 13:
        rows = [
            [(815, 109, 45, 46), (1281.6, 111.1, 44.1, 45.4)],
            [(832.2, 249.2, 27.4, 27.1), (1113.8, 250.4, 27.0, 27.2)],
            [(839.3, 308.4, 19.6, 19.5), (1043.1, 309, 19.55, 19.5)],
        ]
        for i, row in enumerate(rows):
            for j, (x, y, w, h) in enumerate(row):
                distance = [10.41, 17.19, 23.98][i] + j * 0.062
                scale = distance / (distance - 0.40336134 * t / 24.0)
                yield (
                    858.5 + (x - 858.5) * scale,
                    458.0 + (y - 458.0) * scale,
                    w * scale,
                    h * scale,
                    i,
                    j,
                )
    else:
        x, y = shed(n, t, [0.92, 0.5, 1.49])
        yield x + 11.15 + 1.78 * t / 108.0, y + 7.96, 7.48, 8.85, 0, 0


def shade(pic, n, t, gain=1.0):
    # Far shades are sometimes partly hidden behind each other or a moving attendant.
    # Let the take supply the aperture / actual ignition envelope. Only local emission scatters.
    for cx, cy, w, h, i, j in reversed(list(fixtures(n, t))):
        boat = n == 22
        extra = 4.4 if boat else 2.45
        rect = (
            max(0, int(cx - w * extra)),
            max(0, int(cy - h * extra)),
            min(W, int(cx + w * extra) + 1),
            min(H, int(cy + h * (extra + 0.7)) + 1),
        )
        X, Y = grid(rect)
        u = (X - cx) / w
        v = (Y - cy) / h
        original = region(pic, rect)
        yy = lum(original)
        seed = 7 + i * 2 + j
        radius = np.interp(
            np.abs(v),
            [0, 0.23, 0.49, 0.70, 0.91, 1.0, 1.13],
            [1.0, 0.988, 0.922, 0.812, 0.616, 0.483, 0.374],
        ).astype("f4")
        if boat:
            radius = np.sqrt(np.maximum(0.023, 1.0 - v * v * 0.94))
        circ = u / radius
        phi = np.arcsin(np.clip(circ, -1.0, 1.0))
        edge = s(1.078, 0.96, abs(circ)) * s(1.048, 0.98, abs(v))
        if n == 13:
            # A red silk lantern seen in transmitted daylight. No artificial emission.
            red = original[..., 0] - original[..., 1]
            visible = s(9, 24, red) * s(80, 24, yy) * edge
            lift = 0.28 + 0.72 * clamp(-0.78 * circ + 0.46 - 0.22 * v)
            folds = 1.0 - 0.6 * bell((phi * 6 / math.pi + 0.025 * j + 0.5) % 1.0 - 0.5, 0.063)
            silk = 1 + 0.063 * noise(phi * 17, v * 42, seed) + 0.09 * fbm(phi * 2.8, v * 7, seed)
            volume = (1 - 0.46 * v * v) * lift * silk * folds
            ledge = taper(v, -1.08, -0.57, 0.61, 1.1)
            tint = real([32.0, 12.2, 4.7])
            # Details in the dark panels, preserve sun striking the ferrules.
            interior = real(gauss(visible, 0.62))
            original[:] += (
                gain
                * interior[..., None]
                * (volume[..., None] * tint + (-original * 0.33) * (1.0 - ledge[..., None]))
            )
            continue
        bright = s(26.0, 172.0, yy)
        if boat:
            bright = s(46.0, 161.0, yy)
        hit = s(15.0, 67.0, yy) * clamp((original[..., 0] - original[..., 2] + 5.0) / 32.0)
        if i < 2 and n == 21:
            # Do not paint the silhouette when it crosses the rear lights.
            hit *= s(5.0, 28.0, original[..., 0] - original[..., 2])
        fiber = (
            1.0 + 0.02 * noise(phi * 38, v * 65, seed) + 0.028 * fbm(phi * 5.8, v * 7.4, seed + 9)
        )
        mottle = 0.033 * fbm(phi * 3.8, v * 4.7, seed)
        # The thin ribs follow longitude on the convex surface, diffused by the silk.
        angle = phi + (0.052 if j else -0.027) + 0.008 * np.sin(v * 3.9 + i)
        rib = bell(np.sin(angle * 6.0), 0.142 if not boat else 0.235)
        fill = 0.035 * np.sin(6 * angle + 1.4) * bell(v, 0.8)
        along = v - 0.10 - 0.045 * np.sin(0.116 * t + seed)
        globe = clamp(1.0 - ((circ + 0.045 * np.cos(seed)) * 0.917) ** 2 - (along * 0.925) ** 2)
        glow = 0.25 + 0.75 * globe**0.72
        glow += 0.087 * bell(circ + 0.095, 0.32) * bell(along, 0.42)
        glow = clamp(glow + mottle + fill) * (1.0 - 0.107 * rib) * fiber
        tint = real([130.0, 47.0, 12.0]) + s(0.08, 0.88, glow)[..., None] * real(
            [120.0, 117.0, 58.0]
        )
        tint += s(0.26, 1.22, glow)[..., None] * real([12.0, 48.0, 84.0])
        # Keep a rich amber falloff near the fittings and pale silk at the hottest part.
        trans = clamp((yy - 17.0) / 173.0)
        color = tint * (0.13 + 0.87 * trans[..., None] ** 0.84)
        color *= 1.0 - (0.23 * (1.0 - trans) * hit)[..., None] * real([0.07, 0.93, 1.37])
        color += real([0.0, 2.0, 7.0])
        if n == 21:
            # Start in the deep orange of the dim filament and approach the cream
            # of the brightest silk continuously. Keep the take's original ignition.
            warming = (1.0 - s(0.26, 0.95, trans)) * hit
            color += warming[..., None] * real([15.0, -5.0, -9.0])
            color *= 1.0 + warming[..., None] * real([0.114, -0.128, -0.38])
            color = mix(color, original, 0.28 * warming)
        fade = (0.82 if not boat else 0.77) * edge * hit * gain
        # Preserve the brightness discontinuity at each rib on the original shade.
        rel = yy - gauss(yy, 1.45)
        color += np.clip(rel, -13.0, 6.0)[..., None] * 0.61 * edge[..., None]
        lit = mix(original, color, gauss(fade, 0.57))
        if not boat:
            # Nonluminous wood+brass ring and silk tassel replace the flat light at the bottom.
            ring = taper(v, 1.0, 1.057, 1.188, 1.23) * s(0.62, 0.505, abs(u))
            width = 0.032 + 0.093 * s(1.18, 1.79, v) + 0.015 * bell(v - 1.31, 0.04)
            tassel = taper(v, 1.158, 1.21, 1.865, 1.908) * s(width + 0.024, width - 0.024, abs(u))
            bottom = np.maximum(ring, tassel)
            k = s(1.16, 1.27, v)
            brass = bell(v - 1.152, 0.029) * 0.61 + 0.29 * bell(v - 1.076, 0.051)
            spec = bell(u + 0.14, 0.19) * bell(v - 1.12, 0.028)
            threads = (
                0.41
                + 0.18 * np.cos((u + 0.013 * np.cos(13 * v)) * 75.0)
                + 0.062 * noise(u * 80, v * 8, seed)
            )
            tail = 0.37 + threads * (0.27 + 0.4 * s(1.98, 1.19, v)) - 0.23 * bell(v - 1.36, 0.07)
            hot = mix(0.23 + brass + spec, tail, k) * (0.17 + trans * 0.83)
            metal = real([246.0, 151.0, 53.0]) * hot[..., None]
            lit = mix(lit, metal, gauss(bottom * hit, 0.6) * 0.92 * gain)
        emit = gauss(edge * bright**2, 0.9)
        if boat:
            haze = gauss(emit, 3.4) * 0.64 + gauss(emit, 8.1) * 0.92
        else:
            haze = gauss(emit, w * 0.128) * 0.47 + gauss(emit, w * 0.45) * 0.59
        bloom = (0.13 + 0.87 * s(210.0, 46.0, yy)) * haze
        original[:] = (
            lit + bloom[..., None] * real([52.0, 25.0, 8.0] if boat else [46.0, 19.0, 5.5]) * gain
        )
