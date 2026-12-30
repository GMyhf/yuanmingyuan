"""Native lens and local boat coordinates, as in the v17.4/v17.5 voyage and v15.2 oarsman."""

import math

import numpy as np
import v140_rower as hull
import v152_rower as row
from actors import s, view
from kinetics import turn
from media import W

SEAT = turn(z=hull.YAW - math.pi / 2)

PIVOT = np.array((0, 0.035, 1.40))

CAP = np.array((0, 0.068, 1.697))


def orient(x):
    return np.array([math.cos(x), math.sin(x), 0])


def head(p, at=CAP):
    return hull.torso(PIVOT[None], p)[0] + p["look"] @ (at - PIVOT)


def stage(n, t):
    t = float(t)
    sec = t / 24
    surge, bob = row.surge(sec + 0.5)
    if n == 4:
        k = t / 119.0
        eye = np.array((789.8, 3.9, 0.8)) + k * np.array((1.2, 1.0, 0.0))
        aim = np.array((805.2, 9.9, 1.55)) + k * np.array((0.7, 0.0, 0.0))
        theta = math.atan2(3.6, 5.4)
        base = np.array((802.4, 7.6, 0.0)) + 3.43 * orient(theta)
        swivel = -math.pi / 4
        mid = np.array((803.6, 8.4, 0.0))
        boat = mid + turn(z=swivel) @ (base - mid)
        course = theta + swivel
        boat += orient(course) * (0.24 * sec + surge)
        boat[2] += 0.010 * math.sin(1.9 * sec) + bob
        lens, shift = 50.0, 0.55
    else:
        u = t / 143
        k = s(0.0, 1.0, u) * 0.35 + u * 0.65
        if n == 19:
            eye = np.array((985.0, 5.0, 4.8))
            aim = np.array((843.0, 68.0, 1.5))
            course = math.atan2(-142.0, -63.0) + math.pi
            aim[0] += 0.60 * k
            boat = np.array((946.0, 20.0, 0.0)) + orient(course) * (0.34 * (sec - 3.4) + surge)
            lens, shift = 80.0, 0.68
        else:
            eye = np.array((790.5, 1.5, 3.2)) + k * np.array((-0.4, 0, 0.2))
            aim = np.array((840.0, -5.0, 0.9)) + k * np.array((0.5, 0, -0.06))
            aim[0] += 0.02 * math.sin(sec * 0.9)
            course = 1.12
            boat = np.array((828.0, -4.0, 0.0)) + orient(course) * (0.36 * sec + surge)
            lens, shift = 48.0, 0.75
        boat[2] += 0.012 * math.sin(1.7 * sec) + bob
    return eye, aim, boat, course, lens, shift


def transform(n, t, mirror=False):
    eye, aim, boat, course, lens, shift = stage(n, t)
    mat = turn(z=course)
    root = boat + mat @ hull.SEAT
    m = mat @ SEAT
    if mirror:
        root[2] *= -1
        m[2] *= -1
    world = view(aim - eye)
    return (
        world @ (root - eye),
        world @ m,
        W * lens / 36.0,
        np.array((959.5, 539.5 - round(276 * shift))),
    )


def rawproject(n, t, p, mirror=False):
    base, M, l, c = transform(n, t, mirror)
    q = base + np.asarray(p) @ M.T
    return q[..., :2] * (l / q[..., 2:]) + c


def boatpose(t):
    return row.pose(t + 12)


def names(p):
    pairs = {
        "cap": head(p),
        "hat": head(p, np.array((0, 0.068, 1.593))),
        "neck": hull.torso(PIVOT[None], p)[0],
        "pelvis": p["pelvis"],
        "top": p["top"],
        "thole": hull.THOLE,
    }
    for side in (-1, 1):
        for name, v in zip(["shoulder", "elbow", "wrist", "grip"], p[side]):
            pairs[name + str(side)] = v
        for name, v in zip(["hip", "knee", "heel", "tip", "toe"], p["leg", side]):
            if name != "tip":
                pairs[name + str(side)] = v
    return pairs


def project_row(n, t, p, mirror=False):
    return rawproject(n, t, p, mirror)
