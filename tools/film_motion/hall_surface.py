"""Inverse-project the *current moving garment* to a 3D fitted relief, articulate,
then project to the same lens. No replacement texture, background or new poses for the feet."""

import numpy as np
from actors import RV, s
from hall_motion import links, origins
from kinetics import offset, ramp, relax, screen_motion, smooth_depth, turn, unproject
from media import W
from PIL import Image
from PIL.Image import Resampling as A
from scipy import ndimage as ndi


def grid(w, h, pix=2.75):
    nx, ny = round(w / pix), round(h / pix)
    yy, xx = np.mgrid[0:ny, 0:nx]
    return (xx + 0.5) * (w / nx) - 0.5, (yy + 0.5) * (h / ny) - 0.5


def resize(a, w, h):
    return np.array(Image.fromarray(ramp(a)).resize((w, h), A.BICUBIC))


def fields(n, b, t, xx, yy, edge, meta, origin_y, gain=1.0):
    m = links(n, b, t, gain)
    p0, p1, R = m["p0"], m["p1"], m["R"]
    q = m["q"]
    top, _end, w, ex, ey = meta
    base, scale = origins(n, b, t)
    # The recovered outline is the visible contour. Keep the relief convex along
    # the back of the cap, shoulders and sash; keep support heights in metres.
    left, right = (np.interp(yy - origin_y, np.arange(len(a)), a) for a in edge)
    coord = (xx - (left + right) * 0.5) / np.maximum(0.046 * w, (right - left) * 0.5)
    mid = np.clip(coord, -1.0, 1.0)
    # Camera correction estimated at the cap; taper it down to the floor.
    f = s(0.96, 0.17, (yy - top) / w)
    dx = f * (ex + (0.3 if not b else 0.0))
    if n == 21:
        dy = f * (ey - 4.4 + s(0, 114, t) * (10.6 if not b else 9.0))
    else:
        dy = f * (ey + 0.45)
    x, y = xx - dx, yy - dy
    v = unproject(x, y, RV, W * 52 / 36, base, scale)
    z = v[..., 2]
    surface = np.interp(z, p0[:, 2], p0[:, 1])
    depth = np.interp(
        z,
        [0.24, 0.75, 1.0, 1.26, 1.35, 1.437, 1.55, 1.62, 1.70],
        [0.219, 0.153, 0.139, 0.134, 0.105, 0.059, 0.088, 0.109, 0.061],
    )
    radius = smooth_depth(mid)
    depth *= radius
    p = unproject(x, y, RV, W * 52 / 36, base, scale, surface - depth)
    z = p[..., 2]
    lateral = p[..., 0] - np.interp(z, p0[:, 2], p0[:, 0])
    # The hand is forward of the chest. The forearm is largely self-occluded.
    # Use the arm rotations on the visible sleeves only.
    pelvis = offset(p, p0[0], p1[0], R[0])
    waist = offset(p, p0[0], p1[0], R[1])
    chest = offset(p, p0[1], p1[1], R[2])
    neck = offset(p, p0[2], p1[2], R[3])
    face = offset(p, p0[3], p1[3], R[4])
    # The silhouette of a rotating round cap is not a fixed point on its back.
    # Transfer only the visible fraction of azimuthal parallax near the contour.
    arc = offset(p, p0[3], p1[3], turn(-q["nod"] * gain, q["neck"] * gain, 0))
    face = relax(face, arc, 0.59 * s(0.2, 1.0, abs(coord)))
    d = relax(pelvis, waist, s(0.77, 0.974, z))
    d = relax(d, chest, s(0.915, 1.106, z))
    d = relax(d, neck, s(1.133, 1.34, z))
    d = relax(d, face, s(1.37, 1.486, z))
    # The lower half already contains the original simulated cloth. Carry the
    # change at each hip down the folds, letting the original hem and shoes lead.
    lower = s(0.96, 0.63, z)
    d += lower[..., None] * (waist - pelvis) * 0.56
    d[..., 0] += 0.010 * gain * lower * (q["cloth"] - q["waist"])
    d[..., 2] += 0.006 * gain * lower * mid * q["hand"]
    att = s(0.40, 0.91, z)
    d *= att[..., None]
    cloth = s(0.915, 0.63, z) * s(0.34, 0.61, z)
    d[..., 0] += gain * cloth * (0.0102 * q["trail"] + 0.005 * mid * q["armDrop"])
    # Angular swing and inertial delay in each folded sleeve. Preserve both elbow lengths.
    for i, side in enumerate((-1, 1)):
        arm, arm1, rs, rf = m["arms"][i]
        a = offset(p, arm[0], arm1[0], rs)
        b1 = offset(p, arm[1], arm1[1], rf)
        arm_offset = relax(a, b1, s(arm[1, 2] + 0.084, arm[1, 2] - 0.049, z) * 0.46)
        # The loose outer sleeve absorbs some of the motion around the elbow.
        arm_offset = relax(
            arm_offset, np.broadcast_to(arm1[1] - arm[1], arm_offset.shape), 0.43 * s(1.245, 1.079, z)
        )
        weight = s(0.100, 0.23, side * lateral) * s(0.91, 1.037, z) * s(1.37, 1.20, z)
        d = relax(d, arm_offset, weight)
    # Plait lags the nape, then catches up with the body. Its base stays attached.
    height = s(1.485, 0.934, z)
    plait = lateral - m["braid"] * height
    swish = 0.0125 * (q["trail"] - q["rib"]) + 0.007 * (q["follow"] - q["shoulder"])
    d[..., 0] += gain * swish * height * np.exp(-np.square(plait / 0.071)) * s(0.784, 0.94, z)
    flow = screen_motion(p, d, RV, base, scale)
    # Modulate existing folds slightly, leaving specular rims and luminous background alone.
    inside = s(0.98, 0.6, abs(coord))
    light = (
        gain
        * (
            0.028 * mid * q["step"]
            - 0.015 * q["rise"]
            + 0.022 * q["breath"]
            + 0.024 * q["shoulder"] * mid
        )
        * inside
        * s(0.60, 0.94, z)
        * s(1.39, 1.25, z)
    )
    return flow, light


class Hall:
    def __init__(self, plate):
        from walk_edges import solve

        self.n = plate.n
        self.p = plate
        self.edge, self.meta = solve(plate)
        # Dampen deflections into the other person's sleeve before rasterising.
        sep = self.edge[:, 1, 0] - self.edge[:, 0, 1]
        self.gap = ndi.gaussian_filter(ndi.minimum_filter(sep, (1, 5)), (1, 4))

    def frame(self, t, b, gain=1.0):
        n = self.n
        graph = self.edge[t, b]
        meta = self.meta[t, b]
        top, bot, ppm, *_ = meta
        y0 = max(self.p.y, int(top - 0.36 * ppm))
        y1 = min(self.p.ymax, int(bot - 0.066 * ppm))
        x0 = max(self.p.x, int(graph[0, y0 - self.p.y : y1 - self.p.y].min() - 0.298 * ppm))
        x1 = min(self.p.xmax, int(graph[1, y0 - self.p.y : y1 - self.p.y].max() + 0.298 * ppm))
        h, w = y1 - y0, x1 - x0
        xx, yy = grid(w, h)
        flow, light = fields(n, b, t, xx + x0, yy + y0, graph, meta, self.p.y, gain)
        y = np.arange(y0, y1)
        l, r = graph[:, y - self.p.y]
        x = np.arange(x0, x1, dtype="f4")[None, :]
        dx, dy = [resize(flow[..., k], w, h) for k in range(2)]
        # Limit only the silhouette facing a nearby sleeve, in crowded poses.
        sgn = 1 - 2 * b
        safe = np.clip((self.gap[t, y - self.p.y, None] - 2.0) * 0.415, 0.0, 1000)
        factor = s(0.152 * ppm, 0.0, (r[:, None] - x) if not b else (x - l[:, None]))
        dx -= sgn * factor * np.maximum(0, dx * sgn - safe)
        field = np.array([dx, dy], dtype="f4")
        # Suppress sub-pixel contours from the inversion of steep surface normals.
        field = ndi.gaussian_filter(field, (0, ppm * 0.009, ppm * 0.009))
        return (x0, y0, x1, y1), field, resize(light, w, h), l, r, meta
