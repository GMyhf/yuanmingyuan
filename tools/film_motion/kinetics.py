"""Reference-preserving joints, centre of pressure and damped motion."""

import itertools
import math

import numpy as np
import v140_rower as hull
import v152_walk as walk
from actors import persp, unit


def turn(x=0.0, y=0.0, z=0.0):
    return hull.turn("z", z) @ hull.turn("y", y) @ hull.turn("x", x)


def axis_rot(direction, angle):
    return walk.matrix(unit(direction) * angle)


def offset(q, ref, goal, rot):
    return (q - ref) @ rot.T + goal - q


def cup(t, centre, r):
    return np.exp(-0.5 * ((t - centre) / r) ** 2)


def two_bone(root, end, u, l, pole):
    d = end - root
    n = np.linalg.norm(d)
    line = d / n
    n1 = np.clip(n, abs(u - l) + 1.0e-6, u + l - 1.0e-6)
    center = (u * u - l * l + n1 * n1) / (2 * n1)
    h = np.sqrt(max(0.0, u * u - center * center))
    normal = unit(pole - root - line * np.dot(pole - root, line))
    return root + line * center + normal * h, n - n1


def drive(values, freq=2.0, damping=0.75, sub=8):
    """Second order follower, 24 Hz samples, integrates in seconds."""
    v = 0.0
    pos = float(values[0])
    w = math.tau * freq
    dt = 1 / (24 * sub)
    r = [pos]
    for a, b in itertools.pairwise(values):
        for i in range(sub):
            target = a + (b - a) * (i + 1) / sub
            v += (w * w * (target - pos) - 2 * damping * w * v) * dt
            pos += dt * v
        r.append(pos)
    return np.array(r)


def soft_cap(t, hi, radius=0.004):
    return min(t, hi) - radius * np.log1p(np.exp(-abs(t - hi) / radius))


def relax(a, b, u):
    if np.ndim(u) > 0:
        u = u[..., None]
    return (1.0 - u) * a + u * b


def ramp(x):
    return np.asarray(x, dtype="f4")


def keep(x, y=1.0):
    return np.clip(x, 0.0, y)


def unproject(sx, sy, look, focal, base, scale=1.0, depth=0.0, c=(959.5, 401.5)):
    X, Y = np.broadcast_arrays(sx, sy)
    ray = np.stack(((X - c[0]) / focal, (Y - c[1]) / focal, np.ones_like(X)), -1) @ look
    r = (base[1] + depth * scale) / ray[..., 1]
    return (ray * r[..., None] - base) / scale


def screen_motion(p, offs, mat, origin, scale, lens=52.0, centre=(959.5, 401.5)):
    a = persp(origin + p * scale, mat, lens, centre)
    b = persp(origin + (p + offs) * scale, mat, lens, centre)
    return (b - a).astype("f4")


def smooth_depth(u):
    # Bounded gradient at a turning contour. Avoid extending unseen surface texture.
    return 0.34 + 0.66 * np.sqrt(np.maximum(0.10, 1 - 0.9 * np.minimum(u * u, 1.0)))
