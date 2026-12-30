"""Standalone motion candidates for the released edit. No Blender or network access."""

import argparse
import json
import os
import sys
import tempfile
from pathlib import Path


def main():
    # Deterministic single-shot processing. Set thread limits before importing NumPy.
    for var in ("OPENBLAS_NUM_THREADS", "OMP_NUM_THREADS", "MKL_NUM_THREADS", "VECLIB_MAXIMUM_THREADS"):
        os.environ[var] = "1"
    sys.path.insert(1, str(Path(__file__).resolve().parents[1]))
    import numpy as np
    from media import SHOTS, digest, identify

    parser = argparse.ArgumentParser(description=__doc__)
    inputs = parser.add_mutually_exclusive_group(required=True)
    inputs.add_argument("--source", type=Path, help="Original V17.5 or V17.4 1080p release")
    inputs.add_argument(
        "--rig-only", action="store_true", help="Check and export V17.5 motion without a film or FFmpeg"
    )
    parser.add_argument(
        "--out",
        required=True,
        type=Path,
        help="A new directory. Existing directories are never replaced.",
    )
    parser.add_argument("--shots", nargs="+", type=int, choices=tuple(SHOTS), default=list(SHOTS))
    parser.add_argument("--compare", action="store_true", help="Also produce the five-shot comparison")
    args = parser.parse_args()
    out = args.out.resolve()
    if out.exists():
        parser.error("Choose a new output directory.")
    if len(set(args.shots)) != len(args.shots):
        parser.error("Repeated shot number.")
    if args.compare and (args.rig_only or set(args.shots) != set(SHOTS)):
        parser.error("--compare needs the source video and all five shots.")
    if args.source:
        args.source = args.source.resolve(strict=True)
        version, sha = identify(args.source)
    else:
        version, sha = "V17.5", None
    # v152_walk reads these at import time. Match the film even in a shell used for other experiments.
    os.environ.pop("V175_WALK", None)
    os.environ["V175_OFF"] = "1" if version == "V17.4" else "0"
    from check_rig import check

    if args.source:
        from render import render_shot
    if args.compare:
        from compare import comparison
    print(version, "shots", *args.shots, flush=True)
    report = {"version": version, "source_sha256": sha, "rigs": {}, "shots": {}}
    curves = {}
    for n in args.shots:
        for actor in range(2 if n in (13, 21) else 1):
            key = f"s{n:02d}_{actor}"
            curves[key], report["rigs"][key] = check(n, actor)
    out.mkdir(parents=True)
    np.savez_compressed(out / "motion-curves.npz", **curves)
    print(f"Checked {len(curves)} tracks.", flush=True)
    if args.source:
        with tempfile.TemporaryDirectory(dir=out) as tmp:
            for n in args.shots:
                name = f"{n:02d}.mp4"
                stats = render_shot(args.source, n, Path(tmp) / name)
                (Path(tmp) / name).rename(out / name)
                report["shots"][str(n)] = stats
            if args.compare:
                path = Path(tmp) / "compare.mp4"
                comparison(args.source, out, version, path)
                report["comparison_sha256"] = digest(path)
                path.rename(out / path.name)
    (out / "report.json").write_text(
        json.dumps(report, indent=2, allow_nan=False) + "\n", encoding="utf-8"
    )
    print(f"Verified outputs in {out}")


if __name__ == "__main__":
    main()
