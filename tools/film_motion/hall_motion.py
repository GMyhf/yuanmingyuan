"""Direct a pair of Qing attendants on the existing 24 fps contact schedule.
Local metres. The ankles are immutable. The folded hands stay together.
"""

import math
from functools import lru_cache

import numpy as np
import v140_rower as hull
import v152_walk as walk
from actors import CAM, cast, ease4, frame_walk, marks
from kinetics import axis_rot, cup, drive, soft_cap, turn, two_bone
from media import length
from registration import ARM


@lru_cache(None)
def rhythms(n, b):
    # Continuous phase of *this* performer's unevenly spaced contacts.
    cast(n)
    steps = walk.DATA["steps" + str(b)]
    ts = np.arange(-32, length(n) + 18)
    fs = ts + frame_walk(n, 0)
    raw = []
    for f in fs:
        i = int(np.clip(np.searchsorted(steps[:, 0], f) - 1, 0, len(steps) - 2))
        t0, t1 = steps[i, 0], steps[i + 1, 0]
        side = steps[i, 2]
        phase = np.pi * (f - t0) / (t1 - t0)
        # Centre of pressure moves from the previous foot through double support.
        mid = side * np.sin(phase - 0.65)
        yaw = side * np.cos(phase - 0.25)
        heel = np.sum(cup(f, steps[:, 0] + 2.5, 2.45))
        lift = np.sum(cup(f, steps[:, 0] + 11.0, 4.0))
        c, _r = walk.pelvis(float(f), bool(b))
        raw.append([mid, yaw, heel, lift, c[0] / 0.032])
    mid, yaw, heel, lift, true = np.array(raw).T
    press = 0.61 * mid + 0.39 * true
    if (n, b) == (13, 0):
        # He checks his companion, then dips his chin after the response.
        notice = ease4(ts, 16, 37, 54, 82)
        answer = ease4(ts, 96, 110, 123, 150)
        dip = cup(ts, 116, 4.9) - 0.29 * cup(ts, 126, 5.2)
        tilt = 0.96 * notice + 0.54 * answer
        face = -(0.275 * notice + 0.115 * answer)
        neck = 0.079 * tilt - 0.015 * cup(ts, 84, 5.0)
        nod = 0.19 * dip + 0.04 * notice
    elif (n, b) == (13, 1):
        # His existing, captured glance to the left leads this response.
        reply = ease4(ts, 53, 75, 106, 133)
        tilt = -reply
        face = 0.126 * reply - 0.049 * cup(ts, 141, 8.0)
        neck = -0.081 * reply
        nod = 0.14 * cup(ts, 85, 5.2) - 0.049 * cup(ts, 96, 5.4) + 0.013 * reply
    elif (n, b) == (21, 0):
        light = ease4(ts, 16, 31, 36, 51)
        half = ease4(ts, 42, 61, 86, 112)
        tilt = half - 0.47 * light
        face = 0.16 * light - 0.105 * half
        neck = 0.073 * half - 0.036 * light
        nod = -0.14 * light + 0.088 * cup(ts, 77, 6.4)
    else:
        turnback = ease4(ts, 51, 70, 88, 116)
        toward = ease4(ts, 27, 41, 50, 65)
        tilt = -0.82 * turnback + 0.36 * toward
        face = 0.26 * turnback - 0.088 * toward
        neck = -0.078 * turnback + 0.031 * toward
        nod = 0.13 * cup(ts, 92.0, 5.5) - 0.044 * cup(ts, 101.0, 6.5) - 0.10 * toward
    breath = np.sin(math.tau * ts / (99.0 if b else 127.0) + 1.28 * b + 0.67 * (n == 21))
    q = {
        "weight": press,
        "waist": drive(press, 3.3, 0.88),
        "rib": drive(press, 2.75, 0.74),
        "head": drive(press, 2.14, 0.82),
        "step": yaw,
        "arm": drive(yaw, 2.05, 0.73),
        "hand": drive(yaw, 1.54, 0.68),
        "cloth": drive(press, 1.48, 0.63),
        "trail": drive(press, 1.06, 0.72),
        "heel": heel,
        "lift": lift,
        "armDrop": drive(heel - 0.46 * lift, 2.08, 0.62),
        "rise": drive(heel - 0.55 * lift, 2.83, 0.76),
        "breath": breath,
        "tilt": tilt,
        "neck": neck,
        "face": face,
        "nod": nod,
        "shoulder": drive(tilt, 1.91, 0.79),
        "turn": drive(face, 1.73, 0.85),
        "follow": drive(tilt, 1.38, 0.72),
    }
    return {k: v for k, v in q.items()}


def rhythm(n, b, t):
    return {k: float(v[int(t) + 32]) for k, v in rhythms(n, b).items()}


def origins(n, b, t):
    lateral, z, scale, d0 = CAM[n, b]
    speed = walk.speed(b) * scale - (0.403361344537815 if n == 13 else 0.0)
    return np.array((lateral, d0 + speed * t / 24, z)), scale


def links(n, b, t, gain=1.0):
    cast(n)
    k = frame_walk(n, t)
    q = rhythm(n, b, t)
    ww, sw, st = q["weight"], q["waist"], q["step"]
    c, base = walk.pelvis(float(k), bool(b))
    A = marks(n, b, t)
    pp = walk.body(
        np.array([[0, 0.02, 1.019], [0, 0.02, 1.268], [0, 0.02, 1.427], [0, 0.02, 1.55]]), k, b
    )
    waist0, chest0, neck0, head0 = pp

    # FK torso. Counter-rotate shoulders over the loaded hip. Adjust the
    # centre of mass only as much as the fixed foot positions allow.
    def R(x, y, z):
        return turn(x * gain, y * gain, z * gain)

    hp = R(-0.007 * q["heel"], -0.024 * ww, 0.026 * st)
    wr = R(
        -0.014 * q["rise"] - 0.004 * q["breath"],
        0.016 * sw + 0.012 * q["shoulder"],
        0.016 * st + 0.048 * q["turn"],
    )
    tr = R(
        -0.012 * q["rise"] + 0.008 * q["breath"] - 0.022 * q["shoulder"] ** 2,
        0.032 * q["rib"] + 0.038 * q["shoulder"] + 0.015 * (q["arm"] - st),
        -0.065 * st + 0.31 * q["turn"],
    )
    cr = R(
        -0.027 * q["rise"] + 0.012 * q["breath"] - 0.056 * q["nod"],
        0.024 * q["rib"] + 0.054 * q["shoulder"] - 0.010 * st,
        -0.068 * q["arm"] + 0.45 * q["turn"],
    )
    # Head leads the turn and stabilises pitch against the impact of the step.
    hr = R(
        -q["nod"] - 0.023 * q["rise"] + 0.016 * q["armDrop"],
        q["neck"] - 0.027 * q["head"] + 0.009 * q["breath"],
        q["face"] - 0.026 * st,
    )
    h1 = c + gain * np.array(
        [
            0.0114 * ww + 0.003 * q["arm"] + 0.002 * q["shoulder"],
            0.007 * st - 0.005 * q["lift"],
            -0.008 * q["heel"] + 0.0016 * q["lift"],
        ]
    )
    maxlen = walk.HIP - walk.ANKLE
    oldlimbs = []
    newlimbs = []
    for i, side in enumerate((-1, 1)):
        delta = base @ np.array((0.075 * side, 0.0, 0.0))
        endpoint = A[6 + i]
        pivot = hp @ delta
        dz = np.sqrt(
            max(0.0, (maxlen - 0.0005) ** 2 - np.sum((h1[:2] + pivot[:2] - endpoint[:2]) ** 2))
        )
        h1[2] = soft_cap(h1[2], endpoint[2] + dz - pivot[2], 0.00135)
    for i, side in enumerate((-1, 1)):
        delta = base @ np.array((0.075 * side, 0.0, 0.0))
        endpoint = A[6 + i]
        root = c + delta
        newroot = h1 + hp @ delta
        direction = np.array([0.1 * side, 1.0, 0])
        up, low = walk.HIP - walk.KNEE, walk.KNEE - walk.ANKLE
        knee, _ = two_bone(root, endpoint, up, low, root + direction)
        kn, reach = two_bone(newroot, endpoint, up, low, newroot + direction)
        if reach >= 1.0e-5:
            raise ValueError(("unreachable leg", n, b, t, side))
        oldlimbs.append([root, knee, endpoint])
        newlimbs.append([newroot, kn, endpoint])
    waist1 = h1 + wr @ (waist0 - c)
    chest1 = waist1 + tr @ (chest0 - waist0)
    neck1 = chest1 + cr @ (neck0 - chest0)
    # A small bow hinges through the upper back as well as the neck.
    head1 = neck1 + hr @ (head0 - neck0)
    # Individually solve each elbow about the joined hands. The attendant
    # keeps his court posture, but relaxed shoulders no longer share a rigid bar.
    arms = []
    for i, side in enumerate((-1, 1)):
        rest = ARM * np.array((side, 1.0, 1.0))
        pts = walk.body(rest, k, b)
        shoulder, elbow, wrist, grip = pts
        a1 = chest1 + cr @ (shoulder - chest0)
        a1 += gain * np.array(
            (
                0.002 * side * q["breath"],
                0.016 * side * q["arm"],
                0.007 * side * q["rib"] + 0.004 * q["breath"],
            )
        )
        g1 = waist1 + tr @ (grip - waist0)
        g1 += gain * np.array(
            (
                0.014 * q["hand"],
                0.006 * q["breath"],
                -0.018 * q["armDrop"] + 0.009 * q["breath"] + 0.012 * q["follow"] ** 2,
            )
        )
        upper = np.linalg.norm(shoulder - elbow)
        lower = np.linalg.norm(grip - elbow)
        swivel = gain * (
            0.175 * q["arm"]
            + 0.084 * side * q["armDrop"]
            + 0.055 * side * q["follow"]
            + 0.023 * q["breath"]
        )
        hint = a1 + axis_rot(g1 - a1, swivel) @ cr @ (elbow - shoulder)
        e1, stretch = two_bone(a1, g1, upper, lower, hint)
        if abs(stretch) >= 1e-5:
            raise ValueError(("unreachable hand", n, b, t, side))
        srot = hull.swing(elbow - shoulder, e1 - a1)
        frot = hull.swing(grip - elbow, g1 - e1)
        w1 = e1 + frot @ (wrist - elbow)
        arms.append((pts, np.array([a1, e1, w1, g1]), srot, frot))
    return {
        "p0": np.array([c, waist0, chest0, neck0, head0]),
        "p1": np.array([h1, waist1, chest1, neck1, head1]),
        "R": np.array([hp, wr, tr, cr, hr]),
        "arms": arms,
        "legs": np.array([oldlimbs, newlimbs]),
        "f": k,
        "braid": walk.braid(k, bool(b)),
        "q": q,
        "gain": gain,
        "original": A,
    }
