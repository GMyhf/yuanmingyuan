"""Contact and trajectory diagnostics. Calculation is on the joint models, not on compression noise."""

import numpy as np
from actors import project
from boat_camera import head, names, project_row
from boat_motion import rig
from hall_motion import links
from media import length


def lengths(a):
    return np.linalg.norm(np.diff(a, axis=-2), axis=-1)


def check(n, b):
    paths = []
    contacts = []
    error = []
    rows = []
    for t in range(length(n)):
        if n in (13, 21):
            pose = links(n, b, t)
            a = pose["p0"]
            c = pose["p1"]
            error.append(np.max(abs(lengths(a) - lengths(c))))
            ll = pose["legs"]
            contacts.append(np.max(abs(ll[1, :, -1] - ll[0, :, -1])))
            arm = pose["arms"]
            for u, v, *_ in arm:
                joints = [0, 1, 3]
                error.append(np.max(abs(lengths(u[joints]) - lengths(v[joints]))))
            paths.append(np.stack([project(n, b, t, v)[-1] for v in (a, c)]))
            s0 = np.concatenate([a, arm[0][0], arm[1][0], *ll[0]])
            s1 = np.concatenate([c, arm[0][1], arm[1][1], *ll[1]])
        else:
            p, q = rig(n, t)[:2]
            paths.append(np.stack([project_row(n, t, head(v)) for v in (p, q)]))
            for side in (-1, 1):
                for a, c in [(p[side], q[side]), (p["leg", side][:3], q["leg", side][:3])]:
                    error.append(abs(lengths(a) - lengths(c)).max())
                for j, k in [(side, 2), (side, 3), (("leg", side), 2), (("leg", side), 4)]:
                    contacts.append(np.max(np.abs(p[j][k] - q[j][k])))
            s0, s1 = (np.array(list(names(v).values())) for v in (p, q))
        rows.append(np.stack([s0, s1]))
    if max(error) >= 1.0e-6 or max(contacts) >= 1.0e-8:
        raise ValueError((n, b, "joint error", max(error), "anchor error", max(contacts)))
    paths = np.asarray(paths)
    speed = np.diff(paths, axis=0)
    acc = np.diff(paths, 2, axis=0)
    stats = {
        "max_joint_error_m": float(max(error)),
        "max_contact_change_m": float(max(contacts)),
        "head_centre_extent_xy_pixels": np.ptp(paths, axis=0).round(2).tolist(),
        "head_velocity_rms": np.sqrt((speed**2).sum(axis=2).mean(axis=0)).round(3).tolist(),
        "head_acceleration_rms": np.sqrt((acc**2).sum(axis=2).mean(axis=0)).round(3).tolist(),
        "max_head_delta_per_frame_px": np.max(np.linalg.norm(speed[:, 1] - speed[:, 0], axis=-1))
        .round(3)
        .item(),
    }
    results = np.asarray(rows)
    if not np.isfinite(results).all():
        raise ValueError((n, b, "non-finite motion"))
    return results, stats
