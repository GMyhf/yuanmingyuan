"""Joint rasterization of the two projections, with narrow continuity zones
behind the photographed edges. Occlusion remains in camera space."""

import numpy as np
from actors import s
from composite import aligned, half, invert, line, lookup
from hall_surface import Hall
from scipy import ndimage as ndi


class Projection:
    def __init__(self, actor, box, d, g, l, r, meta, shape=None):
        box, d, g, l, r = aligned(box, d, g, l, r)
        self.p = actor
        x0, y0, x1, y1 = box
        top, end, w = meta[:3]
        self.metre = w
        x, y, u, v, _ = invert(*d)
        self.x = x0 - actor.x
        self.y = y0 - actor.y
        self.rx = x1 - actor.x
        self.ry = y1 - actor.y
        dx = u - x
        dy = v - y
        self.move = np.array([dx, dy])
        dist = shape if shape is not None else line(x + x0, y + y0, l, r, top, end)
        self.before = dist
        self.after = lookup(dist, u, v)
        self.light = g * s(1.0, 5.0, self.after)
        self.speed = np.maximum(np.abs(dx), np.abs(dy))


def blendfields(layers):
    ax = min(z.x for z in layers)
    ay = min(z.y for z in layers)
    bx = max(z.rx for z in layers)
    by = max(z.ry for z in layers)
    w = bx - ax
    h = by - ay
    n = layers[0].p.n
    strength = np.zeros((h, w), dtype="f4")
    den = np.zeros_like(strength)
    disp = np.zeros((3, h, w), dtype="f4")
    D = np.full_like(strength, -99.0)
    U = D.copy()
    for z in layers:
        x0, y0, x1, y1 = z.x - ax, z.y - ay, z.rx - ax, z.ry - ay
        reg = np.s_[y0:y1, x0:x1]
        a, b = z.before, z.after
        # Smooth continuation past the silhouette preserves bright rim pixels during
        # exposure of a previously occluded sliver. The wall outside the band is fixed.
        d = np.maximum(a, b)
        rad = ndi.gaussian_filter(np.maximum(4.0, z.speed * 1.13), 1.6)
        start = 3.3 if n == 13 else 2.6
        width = start + np.maximum(rad * 2.09, z.metre * 0.043)
        alpha = s(-width, -start, d)
        # End every field smoothly inside its guard region, including at
        # the largest turns. A hard crop is visible on ruled architectural lines.
        yy, xx = np.ogrid[: d.shape[0], : d.shape[1]]
        guards = np.minimum(np.minimum(yy, d.shape[0] - 1 - yy), np.minimum(xx, d.shape[1] - 1 - xx))
        alpha *= s(2.0, max(7.0, 0.048 * z.metre), guards)
        proximity = np.exp(np.clip(0.28 * b, -6, 5))
        q = alpha * proximity
        strength[reg] = np.maximum(strength[reg], alpha)
        D[reg] = np.maximum(D[reg], a)
        U[reg] = np.maximum(U[reg], b)
        den[reg] += q
        disp[:2, y0:y1, x0:x1] += z.move * q[None, :, :]
        disp[2, y0:y1, x0:x1] += z.light * q
    disp *= strength[None, :, :] / np.maximum(0.00001, den)[None, :, :]
    # Reduce deformation of architectural lines away from the garment.
    edge = np.maximum(D, U)
    outside = s(3.0, -4.0, edge)
    disp[1] *= 1.0 - 0.13 * outside - 0.36 * s(-1.65, -6.1, edge)
    sigma = 1.95 if n == 13 else 2.85
    smoothd = ndi.gaussian_filter(disp[:2], (0, sigma, sigma))
    disp[:2] += (smoothd - disp[:2]) * (0.19 + 0.69 * outside)
    disp[:2] = uncurl(disp[:2])
    yy, xx = np.ogrid[:h, :w]
    margin = np.minimum(np.minimum(yy, h - 1 - yy), np.minimum(xx, w - 1 - xx))
    disp *= s(1.0, 6.0, margin)
    return (ax, ay, bx, by), disp, D, U


def jacobian(a):
    dy, dx = np.gradient(a[0])
    ey, ex = np.gradient(a[1])
    return (1.0 + dx) * (1.0 + ey) - dy * ex


def uncurl(field):
    # If two independently posed sleeves get close, solve only the compressed
    # screen-space transition. Anchor the fabric and the surrounding set.
    for step in range(10):
        d = jacobian(field)
        if d.min() > 0.175:
            break
        w = s(0.54, 0.12, d)
        w = ndi.maximum_filter(w, 5)
        w = ndi.gaussian_filter(w, 1.7)
        blur = ndi.gaussian_filter(field, (0, 2.3, 2.3))
        field += w * (blur - field)
    return field


def grade_sample(plane, dx, dy, light=None):
    y, x = np.mgrid[: plane.shape[0], : plane.shape[1]].astype("f4")
    a = lookup(plane, x + dx, y + dy, order=3)
    if light is not None:
        a += (a - 16.0) * light
    return np.clip(a, float(plane.min()) - 1.0, float(plane.max()) + 1.0)


def raster(source, box, disp):
    x, y, k, j = box
    dx, dy, g = disp
    return [
        grade_sample(
            c[y // q : j // q, x // q : k // q],
            *((dx, dy, g) if q == 1 else (half(dx) * 0.5, half(dy) * 0.5)),
        )
        for c, q in zip(source, (1, 2, 2))
    ]


def putback(src, box, buff):
    x, y, k, j = box
    result = [a.copy() for a in src]
    for tar, area, q in zip(result, buff, (1, 2, 2)):
        tar[y // q : j // q, x // q : k // q] = np.clip(area + 0.5, 0.0, 255.0).astype("u1")
    return tuple(result)


class HallPass(Hall):
    def resolve(self, t, gain=1.0):
        layers = [Projection(self.p, *self.frame(t, b, gain)) for b in (0, 1)]
        return layers

    def render(self, t, gain=1.0, extras=False):
        layers = self.resolve(t, gain)
        box, disp, D, U = blendfields(layers)
        src = self.p.get(t)
        buff = raster(src, box, disp)
        if self.n == 13:
            from dayplate import repair

            repair(self, t, box, disp, D, U, src, buff)
        if self.n == 21:
            from lantern_plate import resurface

            resurface(self, t, box, disp, D, U, src, buff)
        out = putback(src, box, buff)
        if extras:
            return out, box, disp, layers
        return out
