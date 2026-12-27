"""Real moving twigs and pollen in the light, held in scene space."""

import math
import random
import numpy as np
from math import sin, cos, tau
from studio import M, mesh, vv


def build(sun):
    material = M('枝 · 遮光', (0.031, 0.021, 0.009), 0.88)
    h = 179.0
    verts = []
    faces = []

    def contour(seq):
        faces.append(tuple(range(len(verts), len(verts) + len(seq))))
        for x, y in seq:
            verts.append((x, y, 0))

    def leaf(x, y, length, ang, width, bow):
        p = []
        for i in range(33):
            t = i * tau / 33
            u = 0.5 - 0.5 * cos(t)
            w = width * sin(t) * (0.4 + 0.60 * u) + bow * u * (1 - u)
            p.append((x + cos(ang) * length * u - sin(ang) * w, y + sin(ang) * length * u + cos(ang) * w))
        contour(p)

    def stem(seg, d):
        for i, ((x, y), (u, w)) in enumerate(zip(seg, seg[1:])):
            r = d * (1 - 0.88 * i / (len(seg) - 1))
            s = r * (1 - 0.88 / (len(seg) - i))
            a = math.atan2(u - x, y - w)
            dx, dy = cos(a), sin(a)
            contour(
                [
                    (x - dx * r, y - dy * r),
                    (x + dx * r, y + dy * r),
                    (u + dx * s, w + dy * s),
                    (u - dx * s, w - dy * s),
                ]
            )

    stem([(-170, 75), (-80, 30), (-45, 12), (-33, 11), (-13, 3), (1, 4), (16, -3), (27, -5), (36, -12)], 3.8)
    stem([(-69, 25), (-49, 3), (-46, -10), (-28, -21), (-25, -27)], 2.55)
    stem([(-39, 12), (-23, 23), (-6, 30), (2, 37)], 1.55)
    stem([(-29, 10), (-21, -5), (-12, -9)], 1.21)
    leaf(-34, 12, 33, -1.75, 7, -6)
    leaf(-37, 10, 31, -0.99, 6, 3)
    leaf(-12, 4, 40, 0.4, 5, 5)
    leaf(-42, 14, 43, 1.32, 5, 1)
    leaf(-43, -11, 27, -1.66, 6.6, 6)
    for x, y, k, a in [(32, -11, 10.0, 0.9), (-8, 30, 13.0, 1.2), (-26, -27, 10.5, 0.3), (4, 3, 7.3, 0)]:
        for j in range(5):
            leaf(x, y, k, a + j * tau / 5, 0.49 * k, 1.2 * cos(j * 3.0))
    obj = mesh('窗外 · 斜枝', verts, faces, material, False)
    obj.visible_camera = False
    for f in range(-2, 123, 2):
        t = f / 24
        u = math.sin(t * 1.44 - 0.86)
        obj.location = vv(
            (
                sun.x * h - 12 + 6.42 * u + 1.4 * sin(3 * t + 0.2) + 2.9 * t,
                sun.y * h + 1.3 - 6.6 * u - 1.54 * sin(2.84 * t),
                h + 2 * cos(t * 1.2),
            )
        )
        obj.rotation_euler.z = 0.095 * cos(1.79 * t) + 0.16
        obj.keyframe_insert(data_path='location', frame=f)
        obj.keyframe_insert(data_path='rotation_euler', frame=f)
    rng = random.Random(1187)
    m = M('微尘 · 光点', (0.78, 0.59, 0.318), 0.65)
    m.apply(Emission_Color=(0.95, 0.725, 0.38), Emission_Strength=0.65)
    v = [(1, 0, 0), (0, 1, 0), (-1, 0, 0), (0, -1, 0), (0, 0, 1), (0, 0, -1)]
    faces = [(i, (i + 1) % 4, 4) for i in range(4)] + [((i + 1) % 4, i, 5) for i in range(4)]
    for i in range(68):
        radius = 0.041 + min(0.20, rng.expovariate(16))
        o = mesh('微尘', np.array(v) * radius, faces, m)
        o.visible_shadow = False
        phase = rng.uniform(0, tau)
        x = rng.uniform(-105, 217)
        y = rng.uniform(-111, 116)
        z = rng.uniform(19, 91)
        rate = rng.uniform(3, 16)
        for f in range(-5, 126, 5):
            t = f / 24
            o.location = vv(
                [
                    x + rate * t + 2.4 * sin(t * 1.72 + phase),
                    y + 9.8 * cos(t * 0.91 + phase),
                    z - 1.7 * t + 5.3 * sin(phase + t * 1.33),
                ]
            )
            o.keyframe_insert(data_path='location', frame=f)
