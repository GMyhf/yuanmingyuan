"""The rear crossbeam in 13 is level in the corridor's camera.
Use only the scanlines in the very same frame, with no temporal averaging."""

import numpy as np
from actors import s
from composite import half, lookup
from scipy import ndimage as ndi


def repair(scene, t, box, disp, D, U, src, buff):
    x, y, k, j = box
    p = scene.p
    dx, dy = disp[:2]
    h, w = dx.shape
    Y, X = np.mgrid[:h, :w].astype("f4")
    X0 = X + p.x + x
    Y0 = Y + p.y + y
    alpha = s(0.95, -1.8, U)
    static = s(-2.3, -4.0, D) * s(-1.5, -3.25, U)
    # Extend along the beam, never from one moving sleeve to the other.
    # Each sample is the nearest horizontal neighbour that clears both costumes.
    valid = D < -3.3
    left = np.maximum.accumulate(np.where(valid, X, -1.0), axis=1)
    right = np.minimum.accumulate(np.where(valid, X, w)[:, ::-1], axis=1)[:, ::-1]
    left = np.where(left >= 0, left, right)
    right = np.where(right < w, right, left)
    loc = np.where(X - left <= right - X, left, right)
    # Keep the fixed lines in the bright gap even when the awning or sleeve
    # crosses a bright ornament. Let rim-lit hairs ride on the projection.
    band = s(347.0, 359.0, Y0) * s(404.0, 386.0, Y0) * s(1004.0, 968.0, X0)
    band *= s(836.0, 858.0, X0)
    salience = s(0.025, 0.4, np.maximum(abs(dx), abs(dy)))
    illum = src[0][y:j, x:k].astype("f4")
    rim = np.maximum(s(120.0, 161.0, buff[0]), s(114.0, 170.0, lookup(illum, X + dx, Y + dy)))
    for ch in range(3):
        q = 1 + int(ch > 0)
        old = src[ch][y // q : j // q, x // q : k // q].astype("f4")
        now = buff[ch]

        def pick(b, ch=ch):
            return b if not ch else half(b)

        u, v = (pick(X) + 0.5) / q - 0.5, (pick(Y) + 0.5) / q - 0.5
        # Both sides of the garment eventually see the same horizontal line.
        raw = lookup(ndi.gaussian_filter(old, (0.34, 1.15 / q)), (pick(loc) + 0.5) / q - 0.5, v)
        # Vertical motion near the bright edge may expose a few pixels of
        # the formerly hidden beam. Carry over the observed horizontal detail.
        adjusted = lookup(raw, u + pick(dx) / q, v)
        adjusted += np.clip(raw - adjusted, -9.0, 9.0) * 0.52
        near = pick(alpha * (1.0 - rim * 0.95) * band)
        result = now + near * (adjusted - now)
        result += pick(static * band * (1.0 - s(132.0, 188.0, illum))) * (old - result)
        now += pick(salience) * (result - now)
