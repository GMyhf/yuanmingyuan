"""Small, physically constrained secondary performance on the existing hull motion.
All calculations in metres, following the published v15.2 skeleton, before the camera."""

import math
from functools import lru_cache

import numpy as np
import v140_rower as hull
import v152_rower as row
from actors import ease4, s, unit
from boat_camera import boatpose
from kinetics import axis_rot, cup, drive, soft_cap, turn, two_bone
from media import length


def profile(n):
    # Per-shot acting beats. The launches share the photographed strokes but not
    # the same gaze. Detect the catch, thrust and recovery from the actual oar.
    t = np.arange(-55, 206, dtype=float)
    marks = [row.at(q + 12) for q in t]

    def grab(k):
        return np.array([m[k] for m in marks])

    push = grab("load")
    raised = grab("lift")
    handle = grab("go")
    back = grab("trunk")
    v = np.gradient(handle) * 8.8
    move = np.gradient(back) * 8.8
    # Bend before the blade bears load. Unweight as it rises, settle at the catch.
    cue = 0.0 * t
    ease = 0.0 * t
    carry = 0.0 * t
    release = 0.0 * t
    finish = 0.0 * t
    for start, on, off, pause, size, power in row.strokes():
        grab_at = (start - 0.50) * 24
        aft = grab_at + on * 24
        cue += power * cup(t, grab_at + 2.5, 5.3)
        ease += size * cup(t, grab_at - 3.0, 4.3)
        carry += size * cup(t, aft - 3.5, 7.2)
        release += size * cup(t, aft + 5.0, 5.5)
        finish += power * cup(t, aft + 15, 8.2)
    if n == 4:
        focus = 0.93 * ease4(t, 53, 68, 78, 92) + 0.48 * ease4(t, 114, 131, 138, 155)
        look = 0.90 * ease4(t, 76, 87, 100, 117) - 0.61 * ease4(t, 118, 134, 146, 169)
        breath = np.sin((t + 7) * 0.074) + 0.16 * np.sin(0.147 * t - 0.98)
    elif n == 19:
        focus = 0.55 * ease4(t, -9, 5, 11, 30) + 0.97 * ease4(t, 49, 66, 76, 95)
        look = -0.67 * ease4(t, 22, 41, 49, 67) + 0.84 * ease4(t, 90, 107, 119, 138)
        breath = np.sin((t - 10) * 0.081) + 0.13 * np.cos(0.163 * t + 1.4)
    else:
        focus = 0.68 * ease4(t, 4, 14, 20, 32) + 0.7 * ease4(t, 55, 65, 71, 86)
        look = -0.88 * ease4(t, 28, 41, 46, 65) + 0.47 * ease4(t, 78, 91, 99, 116)
        breath = np.sin((t - 18) * 0.075) + 0.23 * np.cos(0.162 * t + 1.4)
    # Rhythm and spacing have different extremes. At full extension, open
    # the chest and let the load pass the wrists, instead of diving at the roof.
    recoil = drive(0.52 * carry + 0.85 * release, 2.55, 0.64)
    flex = drive(0.91 * cue + 0.61 * push + 0.22 * ease - 0.10 * release, 3.6, 0.77)
    x_tilt = drive(0.65 * push + 0.45 * raised - 0.77 * cue - 0.31 * release, 2.9, 0.8)
    twist = drive(0.77 * v - 0.57 * raised - 0.20 * ease, 2.55, 0.8)
    yield_x = drive(1.16 * push + 0.23 * carry - 0.69 * raised - 0.50 * cue, 2.7, 0.72)
    advance = 0.0275 * move + 0.021 * push - 0.023 * release - 0.013 * raised + 0.006 * breath
    # The travelling camera in 22 looks across the end of the canopy. On
    # the last third of a stroke he looks up and lets his arms finish the push.
    opening = (cup(t, 32.6, 5.9) + cup(t, 98.8, 5.6)) * {4: 0.0, 19: 0.16, 22: 1.0}[n]
    advance -= 0.023 * opening
    shift = -0.018 * yield_x + 0.007 * breath + 0.005 * ease
    down = -0.037 * flex + 0.007 * carry - 0.009 * raised + 0.0035 * breath
    rotate = 0.085 * twist + 0.033 * focus + 0.02 * breath
    resist = {4: 0.062, 19: 0.082, 22: 0.138}[n]
    lean = drive(
        -0.080 * cue
        - 0.053 * push
        + resist * carry
        + 0.066 * release
        + 0.041 * raised
        - 0.016 * breath,
        2.95,
        0.70,
    )
    thorax = drive(
        lean * 0.8 + 0.042 * carry - 0.048 * focus + 0.025 * finish - 0.011 * move, 2.22, 0.715
    )
    eye = drive(
        0.205 * focus + 0.045 * flex + 0.026 * push - 0.052 * release + 0.023 * breath, 1.8, 0.70
    )
    lean += 0.136 * opening
    thorax += 0.130 * opening
    eye -= 0.043 * opening
    neck = drive(0.098 * look - 0.081 * twist + 0.029 * breath, 1.72, 0.73)
    counter = drive(0.052 * twist + 0.029 * focus + 0.016 * breath, 1.78, 0.68)
    sleeve = drive(x_tilt + 0.34 * v, 1.96, 0.63)
    scull = drive(0.91 * twist - 0.42 * raised - 0.18 * carry + 0.21 * look, 2.36, 0.65)
    relax_braid = drive(0.62 * twist - 0.18 * release + 0.63 * look, 1.31, 0.59)
    trailing = drive(advance + 0.20 * down - 0.012 * carry, 1.48, 0.73)
    settle = drive(down, 1.91, 0.72)
    weight = drive(advance, 2.4, 0.81)
    return {
        k: v[55 : 55 + length(n)]
        for k, v in locals().items()
        if isinstance(v, np.ndarray) and v.shape == t.shape
    }


@lru_cache(None)
def phases(n):
    return profile(n)


def influence(n, t):
    return float(s(35, 55, t) if n == 4 else 1.0)


def curve(n, t):
    return {k: float(v[t]) for k, v in phases(n).items()}


def rig(n, t, gain=1.0):
    a = boatpose(t)
    q = curve(n, t)
    g = gain * influence(n, t) * {4: 0.76, 19: 0.695, 22: 0.78}[n]
    # Shifts in pressure affect knees, waist, ribs, sleeve and cap at
    # successive instants. All external contact points retain the source timing.
    b = dict(a)
    b["pelvis"] = a["pelvis"] + g * np.array([q["shift"], q["advance"], q["down"]])
    hp = turn(z=0.64 * g * q["rotate"])
    wr = turn(g * q["lean"], g * (0.039 * q["x_tilt"] + 0.016 * q["breath"]), g * q["rotate"])
    cr = turn(
        g * q["thorax"],
        g * (-0.056 * q["yield_x"] + 0.021 * q["breath"]),
        g * (0.126 * q["twist"] + 0.033 * q["look"]),
    )
    hr = turn(-g * q["eye"], g * q["counter"], g * q["neck"])
    b["spine"] = wr @ a["spine"]
    b["chest"] = cr @ a["chest"]
    b["look"] = hr @ a["look"]
    # Limit pelvis height by the tighter of two legs. The planted toe and
    # the heel lift in the reference are independent of this balance correction.
    P = b["pelvis"]
    for side in (-1, 1):
        hip, knee, ankle, tip, toe = a["leg", side]
        hlocal = hp @ (hip - a["pelvis"])
        r = ankle - P - hlocal
        highest = (
            ankle[2]
            + math.sqrt(max(0.0, (hull.THIGH + hull.SHIN - 0.004) ** 2 - r[:2] @ r[:2]))
            - hlocal[2]
        )
        P[2] = P[2] + g * (soft_cap(P[2], highest, 0.002) - P[2])
    pivot = np.array((0, 0, 0.25))
    c0 = a["pelvis"] + a["spine"] @ pivot
    c1 = P + b["spine"] @ pivot
    b["neck"] = c1 + cr @ (a["neck"] - c0)
    reach = []
    for side in (-1, 1):
        hip, knee, ankle, tip, toe = a["leg", side]
        joint = P + hp @ (hip - a["pelvis"])
        hint = joint + axis_rot(
            ankle - joint, g * (0.087 * q["yield_x"] + 0.042 * side * q["flex"])
        ) @ hp @ (knee - hip)
        knee1, excess = two_bone(joint, ankle, hull.THIGH, hull.SHIN, hint)
        if abs(excess) > 1.0e-7:
            raise ArithmeticError((n, t, side, "leg", excess))
        b["leg", side] = (joint, knee1, ankle, tip, toe)
        sh, e, w, gr = a[side]
        sh1 = c1 + cr @ (sh - c0)
        sh1 += g * np.array(
            [
                side * 0.006 * q["breath"],
                side * 0.023 * q["scull"] + 0.006 * q["flex"],
                -0.013 * side * q["x_tilt"] + 0.009 * q["breath"] - 0.009 * q["push"],
            ]
        )
        arm = np.linalg.norm(sh1 - w)
        # Shoulder blade glides round the ribs when the wrist is at full reach.
        limit = hull.UPPER + hull.FORE - 0.006
        ref = np.linalg.norm(sh - w)
        slide = soft_cap(arm, limit, 0.003) - arm - (soft_cap(ref, limit, 0.003) - ref)
        sh1 += min(slide, hull.UPPER + hull.FORE - 0.0002 - arm) * unit(sh1 - w)
        pole = sh1 + axis_rot(
            w - sh1, side * g * (0.258 * q["sleeve"] + 0.092 * q["scull"] - 0.065 * q["breath"])
        ) @ cr @ (e - sh)
        e1, excess = two_bone(sh1, w, hull.UPPER, hull.FORE, pole)
        if abs(excess) > 1.0e-7:
            raise ArithmeticError((n, t, side, "arm", excess))
        b[side] = (sh1, e1, w, gr)
        reach.extend(
            [
                np.linalg.norm(sh1 - w) / (hull.UPPER + hull.FORE),
                np.linalg.norm(joint - ankle) / (hull.THIGH + hull.SHIN),
            ]
        )
    b["reach"] = reach
    b["braid"] = a["braid"] + g * 0.020 * (q["relax_braid"] - q["twist"])
    return a, b, (hp, wr, cr, hr), q, g
