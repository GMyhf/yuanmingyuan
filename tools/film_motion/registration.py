"""Use motion-capture contact events and camera calibration for the original 3D silhouettes."""

import numpy as np
import v152_walk as walk
from actors import cast, frame_walk

# Keys in actor local coordinates. Coordinates are x to the right, y towards the walk, z up.
HAT = np.array([(0, 0.068, 1.697), (-0.103, 0.068, 1.615), (0.103, 0.068, 1.615), (0, 0.054, 1.428)])

ARM = np.array(
    [(0.155, 0.03, 1.292), (0.232, -0.004, 1.085), (0.15, 0.15, 1.040), (0.035, 0.228, 1.045)]
)

HEM = np.array([(-0.26, -0.08, 0.18), (0, -0.19, 0.18), (0.26, -0.08, 0.18)])

RK = np.vstack(
    [
        HAT,
        ARM * (-1, 1, 1),
        ARM,
        [[-0.17, -0.02, 1.003], [0.17, -0.02, 1.003], [0, -0.13, 1.003], [0, 0, 0.86]],
    ]
)


def joints(n, b, t):
    cast(n)
    f = frame_walk(n, t)
    pts = walk.body(RK, f, b)
    feet = []
    for side in (-1, 1):
        foot = np.array([[side * 0.075, y, 0] for y in (-0.08, 0.082, 0.165)])
        feet.extend(walk.foot(foot, side, (side * 0.075, 0, 0.055), f, b))
    return np.vstack([pts, HEM, feet])
