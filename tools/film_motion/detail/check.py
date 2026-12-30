"""Check this package offline. The default checksum check uses only the standard library."""

import argparse
import hashlib
import json
import os
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
FILES = {
    "head.npz",
    "preview/index.html",
    "preview/details.jpg",
}
COUNTS = {4: 168, 13: 168, 19: 144, 21: 120, 22: 108}
TOTAL = sum(COUNTS.values())


def checksum(path):
    sha = hashlib.sha256()
    with path.open("rb") as f:
        for block in iter(lambda: f.read(1 << 20), b""):
            sha.update(block)
    return sha.hexdigest()


def match(path, expected):
    if checksum(path) != expected:
        raise ValueError(f"Checksum mismatch for {path.name}")


def check_files():
    rows = (HERE / "SHA256SUMS.txt").read_text("utf-8").splitlines()
    values = {path: sha for sha, path in (line.split() for line in rows)}
    if set(values) != FILES or len(rows) != len(FILES):
        raise ValueError("Unexpected asset list")
    for rel, sha in values.items():
        match(HERE / rel, sha)


def frames_of(clip, count):
    from media import frames

    for planes in frames(clip, 0, count):
        sha = hashlib.sha256()
        for plane in planes:
            sha.update(plane)
        yield sha.digest()


def check_result(folder, decode=False):
    report = json.loads((folder / "report.json").read_text("utf-8"))
    if (
        report["version"] != "V17.5"
        or report["fps"] != 24
        or not report["shots"]
        or report["source_sha256"]
        != "bf3c430407eb59c4781fba5ffc5d60372cc6c4521a8cd257605485161de3de32"
    ):
        raise ValueError("Expected V17.5 detail results")
    if decode:
        from media import inspect_video
    still = report["stills"]
    if not isinstance(still, bool) or not report["shots"].keys() <= set(map(str, COUNTS)):
        raise ValueError("Unexpected output type or shot")
    for key, item in report["shots"].items():
        n = int(key)
        expected = f"{n:02d}.png" if still else f"{n:02d}.mp4"
        if item["file"] != expected or item["frames"] != (1 if still else COUNTS[n]):
            raise ValueError(f"Invalid shot {key}")
        path = folder / ("stills" if still else "shots") / expected
        match(path, item["sha256"])
        if decode and not still:
            inspect_video(path, COUNTS[n])
        if decode and still:
            from PIL import Image

            with Image.open(path) as image:
                if image.size != (1920, 804) or image.format != "PNG":
                    raise ValueError(f"Bad proof for shot {n}")
                image.verify()
    if "comparison_sha256" in report or "reel_sha256" in report:
        if still or set(map(int, report["shots"])) != set(COUNTS):
            raise ValueError("A reel requires all five clips")
        reel = folder / "five-shots.mp4"
        match(reel, report["reel_sha256"])
        match(folder / "compare.mp4", report["comparison_sha256"])
        if decode:
            inspect_video(folder / "compare.mp4", 660, (1920, 976))
            inspect_video(reel, TOTAL)
            expected_frames = (
                frame
                for n, count in COUNTS.items()
                for frame in frames_of(folder / "shots" / f"{n:02d}.mp4", count)
            )
            for k, (a, b) in enumerate(zip(expected_frames, frames_of(reel, TOTAL), strict=True)):
                if a != b:
                    raise ValueError(f"Reel frame {k} differs from the standalone shot")
            print(f"{TOTAL} decoded frames match the standalone clips.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--decode", action="store_true", help="Also decode the media")
    parser.add_argument("--result", type=Path, help="Result of detail/run.py")
    args = parser.parse_args()
    if args.decode and not args.result:
        parser.error("--decode needs --result. For downloads use verify_previews.py DIR --decode.")
    check_files()
    print("Head, preview image and player hashes verified.", flush=True)
    if args.decode:
        os.environ["OPENBLAS_NUM_THREADS"] = "1"
        sys.path.insert(1, str(HERE.parent))
    if args.result:
        check_result(args.result, args.decode)
        print("Result verified.")


if __name__ == "__main__":
    main()
