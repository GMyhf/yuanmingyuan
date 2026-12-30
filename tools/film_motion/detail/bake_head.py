"""Rebuild the compact CC0 head data from three local MakeHuman files, without Blender."""

import argparse
from pathlib import Path
from studio import np, s, bell
from media import digest


def geom(d):
    for file, sha in [
        ("base.obj", "8e761e6624b8f54536409135d1636da63b32486a90d4897f84e121d144f6fb4c"),
        (
            "asian-male-young.target",
            "ed2e8c191cb6b87b4a2d97c80486acb2604fa549316c7aa2a738a5d5a14334dc",
        ),
        (
            "asian-male-old.target",
            "36dc5a3a135ded33885e814806b0e3668ca5bf44bddcebdee48ae75ae68bc3d3",
        ),
    ]:
        if digest(d / file) != sha:
            raise ValueError(file)
    raw = (d / "base.obj").read_text("utf8")
    p = np.array([row.split()[1:4] for row in raw.splitlines() if row.startswith("v ")], float)

    def faces(name):
        return [
            [int(t.split("/")[0]) - 1 for t in line.split()[1:]]
            for line in raw.split("\ng " + name + "\n")[1].split("\ng ")[0].splitlines()
            if line.startswith("f ")
        ]

    body = faces("body")
    q = p.copy()
    for name, w in [("young", 0.57), ("old", 0.43)]:
        a = np.loadtxt(d / f"asian-male-{name}.target")
        q[a[:, 0].astype(int)] += a[:, 1:] * w
    idx = np.flatnonzero((p[:, 1] > 5.94) & (abs(p[:, 0]) < 1.06) & (np.arange(len(p)) <= 13379))
    remap = {k: i for i, k in enumerate(idx)}
    fs = []
    for f in body:
        if not all(k in remap for k in f):
            continue
        for j in range(1, len(f) - 1):
            fs.append([remap[f[0]], remap[f[j + 1]], remap[f[j]]])
    fs = np.asarray(fs)
    eye = q[np.unique(np.concatenate(faces("joint-l-eye")))].mean(0)
    # Original short attendant's proportions, with the project's two adult morphs.
    a = (q[idx] - eye * (0, 1, 1))[:, [0, 2, 1]] * (0.106, 0.106, 0.103) + [0, 0.138, 1.5364]
    b = p[idx][:, [0, 2, 1]] * (0.098, 0.098, 0.099) + [0, 0.016, 1.536 - 0.099 * 7.28]
    pts = 0.72 * a + 0.28 * b
    x, y, z = pts.T
    neck = s(1.467, 1.416, z)
    y[:] += 0.014 * neck
    x[:] *= 1 - 0.15 * neck
    # The camera often sees the back of the ear and the temple, not the eyes.
    y[:] += 0.0028 * bell(x, 0.014) * bell(z - 1.505, 0.013) * s(0.145, 0.169, y)
    return pts, fs


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("assets", type=Path, help="Directory with base.obj and the two targets")
    parser.add_argument("output", type=Path, help="New .npz file, not an existing asset")
    args = parser.parse_args()
    vertices, faces = geom(args.assets)
    with args.output.open("xb") as stream:
        np.savez_compressed(stream, vertices=vertices.astype("<f8"), faces=faces.astype("<i4"))
