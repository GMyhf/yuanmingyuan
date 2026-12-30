"""3-D reference skeletons, in the original film's metre and frame conventions."""

from functools import lru_cache

import numpy as np
import v152_walk as walk
from media import W


def smooth(x):
    t = np.clip(x, 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def s(a, b, v):
    return smooth((v - a) / (b - a))


def ease4(t, a, b, c, d):
    return s(a, b, t) * s(d, c, t)


def unit(v):
    v = np.array(v, dtype=float)
    return v / max(np.linalg.norm(v), 1.0e-9)


def view(direction):
    f = unit(direction)
    x = unit(np.cross([0, 0, 1], f))
    # Camera basis in (rightward, forward, up). Looking along +y.
    x = -x
    return np.array([x, -np.cross(x, f), f])


def persp(x, rot, lens=52.0, centre=(959.5, 401.5)):
    q = x @ rot.T
    return q[..., :2] * (W * lens / 36.0) / q[..., 2:3] + np.asarray(centre)


def frame_walk(n, t):
    return t + {13: 148, 21: 156}[n]


def cast(n):
    a = {13: {True: ((205, 222, 262, 284), 0.42)}, 21: {False: ((196, 214, 246, 268), -0.36)}}[n]
    if walk.GLANCE != a:
        walk.GLANCE = a
        walk.spine.cache_clear()
        walk._braid.cache_clear()


RV = view([0.75, 20.6, 0.42])


def project(n, b, t, p, par=None):
    lateral, z, scale, dist0 = CAM[n, b] if par is None else par
    cam = 0.403361344537815 if n == 13 else 0.0
    dist = dist0 + (walk.speed(b) * scale - cam) * (t / 24)
    base = np.array([lateral, dist, z])
    return persp(np.asarray(p) * scale + base, RV)


@lru_cache(2048)
def marks(n, b, t):
    cast(n)
    k = frame_walk(n, t)
    select = np.array(
        [
            (0.0, 0.068, 1.697),
            (0, 0.030, 1.585),
            (0, 0.030, 1.43),
            (0, 0.02, 1.26),
            (0, -0.09, 1.003),
            (0.0, 0.02, 0.86),
        ]
    )
    q = walk.body(select, k, b)
    ankles = np.array([walk.heel(side, k, b) for side in (-1, 1)])
    return np.concatenate((q, ankles))


def predict(n, b, t, par=None):
    return project(n, b, t, marks(n, b, t), par)


CAM = {
    (13, 0): (0.269, -0.645, 1.0, 19.89),
    (13, 1): (0.93, -0.637, 0.94, 22.30),
    (21, 0): (0.284, -0.819, 1.0, 9.63),
    (21, 1): (0.934, -0.812, 0.94, 10.23),
}
