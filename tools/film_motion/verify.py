"""Offline validation for the published preview, motion keys and local results."""

import argparse
import hashlib
import json
import os
from pathlib import Path

PREVIEW = Path(__file__).resolve().parent / "preview"
# duration, actors, points, protected indices, anchors per picture
EXPECTED = {
    4: (168, 1, 22, (4, 5, 8, 9, 12, 13, 16, 17, 20, 21), 13),
    13: (168, 2, 19, (15, 18), 4),
    19: (144, 1, 22, (4, 5, 8, 9, 12, 13, 16, 17, 20, 21), 13),
    21: (120, 2, 19, (15, 18), 4),
    22: (108, 1, 22, (4, 5, 8, 9, 12, 13, 16, 17, 20, 21), 13),
}


def verify_hash(path, sha):
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    if h.hexdigest() != sha:
        raise ValueError(f"Checksum mismatch: {path.name}")


def check_curves(directory, tracks, version):
    import numpy as np

    with (
        np.load(PREVIEW / "motion-curves.npz", allow_pickle=False) as reference,
        np.load(directory / "motion-curves.npz", allow_pickle=False) as result,
    ):
        if set(result.files) != tracks:
            raise ValueError("Unexpected tracks")
        for key in sorted(tracks):
            n = int(key[1:3])
            count, _, points, anchors, _ = EXPECTED[n]
            a = result[key]
            if a.shape != (count, 2, points, 3) or not np.isfinite(a).all():
                raise ValueError(f"Invalid samples: {key}")
            if not np.array_equal(a[:, 0, anchors, :], a[:, 1, anchors, :]):
                raise ValueError(f"Moved contact: {key}")
            if np.array_equal(a[:, 0], a[:, 1]):
                raise ValueError(f"Missing motion: {key}")
            if version == "V17.5" or n not in (13, 21):
                np.testing.assert_allclose(a, reference[key], atol=1.0e-7, rtol=0, err_msg=key)
    print(f"{len(tracks)} tracks checked.")


def verify_result(directory, decode):
    report = json.loads((directory / "report.json").read_text("utf-8"))
    version = report["version"]
    if version not in ("V17.5", "V17.4"):
        raise ValueError("Unexpected version")
    shots = report["shots"]
    if report["source_sha256"]:
        from media import SOURCES

        if SOURCES.get(report["source_sha256"]) != version or not shots:
            raise ValueError("Unexpected source or missing shots")
        ids = {int(s) for s in shots}
    else:
        if shots or version != "V17.5":
            raise ValueError("Unexpected rig-only result")
        ids = {int(s[1:3]) for s in report["rigs"]}
    tracks = {f"s{n:02d}_{actor}" for n in ids for actor in range(EXPECTED[n][1])}
    if not tracks or set(report["rigs"]) != tracks:
        raise ValueError("Incomplete rig report")
    check_curves(directory, tracks, version)
    if decode:
        from media import inspect_video
    for key, item in shots.items():
        n = int(key)
        count, *_, num = EXPECTED[n]
        if not (
            item["frames"] == count
            and item["contact_windows"] == num * count
            and 0 < item["changed_frames"] <= count
            and item["min_jacobian"] > 0
        ):
            raise ValueError(f"Invalid shot metrics: {n:02d}")
        path = directory / f"{n:02d}.mp4"
        verify_hash(path, item["sha256"])
        if decode:
            inspect_video(path, count)
    if "comparison_sha256" in report:
        if ids != set(EXPECTED):
            raise ValueError("Incomplete comparison")
        verify_hash(directory / "compare.mp4", report["comparison_sha256"])
        if decode:
            inspect_video(directory / "compare.mp4", 660, (1920, 976))
    print(f"{version}: {len(shots)} local clip(s) verified.")


def main():
    os.environ["OPENBLAS_NUM_THREADS"] = "1"
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--result", type=Path, help="Directory created by run.py")
    parser.add_argument(
        "--decode", action="store_true", help="Also check the video streams with FFprobe"
    )
    args = parser.parse_args()
    manifest = (PREVIEW / "SHA256SUMS.txt").read_text("utf-8").splitlines()
    sums = {name: sha for sha, name in (line.split() for line in manifest)}
    if args.decode and not args.result:
        parser.error("--decode needs --result. For downloads use verify_previews.py DIR --decode.")
    if set(sums) != {"cover.jpg", "motion-curves.npz"} or len(manifest) != len(sums):
        raise ValueError("Unexpected preview manifest")
    for name, sha in sums.items():
        verify_hash(PREVIEW / name, sha)
    print("Cover and motion track checksums verified.")
    if args.result:
        verify_result(args.result, args.decode)


if __name__ == "__main__":
    main()
