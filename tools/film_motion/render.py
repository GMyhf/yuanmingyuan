"""Validate contact pixels on the uncompressed windows and replace them in complete shots."""

import numpy as np
from actors import predict
from boat_camera import boatpose, project_row
from boat_surface import BoatPass
from media import SHOTS, Plate, crop, digest, encode, frames
from reproject import HallPass, jacobian


def anchors(n, t):
    if n in (13, 21):
        return {"ankles": np.vstack([predict(n, b, t)[-2:] for b in (0, 1)])}
    pose = boatpose(t)
    grip = np.array([pose[side][-1] for side in (-1, 1)])
    ankles = np.array([pose["leg", side][2] for side in (-1, 1)])
    handle = pose["top"] + np.linspace(0.01, 0.67, 9)[:, None] * pose["axis"]
    return {
        "grip": project_row(n, t, grip),
        "shaft": project_row(n, t, handle),
        "deck": project_row(n, t, ankles),
    }


def check_pixels(plate, t, changed):
    """Test 9x9 (hall) or 5x5 (boat) luma windows and co-sited chroma samples."""
    before = plate.get(t)
    samples = 0
    for name, points in anchors(plate.n, t).items():
        for point in points:
            for ch, scale in enumerate((1, 2, 2)):
                r = (4 if name == "ankles" else 2) // scale
                center = (point - [plate.x, plate.y] - 0.5 * (scale - 1)) / scale
                x, y = np.rint(center).astype(int)
                h, w = before[ch].shape
                if not (r <= x < w - r and r <= y < h - r):
                    raise ValueError(("contact outside window", plate.n, t, name, point))
                region = np.s_[y - r : y + r + 1, x - r : x + r + 1]
                if not np.array_equal(before[ch][region], changed[ch][region]):
                    raise ValueError(("changed contact", plate.n, t, name, point, ch))
            samples += 1
    return samples


def render_shot(source, n, path):
    p = Plate(n, source)
    seq = HallPass(p) if n in (13, 21) else BoatPass(p)
    stats = {
        "frames": p.nt,
        "contact_windows": 0,
        "changed_frames": 0,
        "min_jacobian": 1.0,
        "max_displacement_px": 0.0,
    }

    def pictures():
        for t, original in enumerate(frames(source, SHOTS[n][0], p.nt)):
            adjusted, box, d, _ = seq.render(t, extras=True)
            x, y, i, j = box
            h, w = p.yall.shape[1:]
            if not (0 <= x < i <= w and 0 <= y < j <= h and all(v % 2 == 0 for v in box)):
                raise ValueError(("invalid patch", n, t, box))
            det = float(jacobian(d).min())
            if not np.isfinite(d).all() or not det > 0:
                raise ValueError(("invalid mapping", n, t, det))
            if np.any(d[:2, :, [0, -1]]) or np.any(d[:2, [0, -1], :]):
                raise ValueError(("non-zero displacement at edge", n, t))
            stats["min_jacobian"] = min(stats["min_jacobian"], det)
            stats["max_displacement_px"] = max(stats["max_displacement_px"], float(np.abs(d[:2]).max()))
            stats["contact_windows"] += check_pixels(p, t, adjusted)
            stats["changed_frames"] += int(not np.array_equal(p.yall[t], adjusted[0]))
            target = crop(original, p.box)
            for dest, reference, new in zip(target, p.get(t), adjusted, strict=True):
                if not np.array_equal(dest, reference):
                    raise ValueError(("source frame mismatch", n, t))
                dest[:] = new
            if (t + 1) % 48 == 0 or t + 1 == p.nt:
                print(f"  {n:02d}  {t + 1}/{p.nt}", flush=True)
            yield original

    encode(path, pictures(), p.nt)
    if not stats["changed_frames"]:
        raise ValueError(f"No motion in shot {n:02d}")
    stats["sha256"] = digest(path)
    return stats
