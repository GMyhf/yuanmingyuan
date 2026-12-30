"""Check the three external PR #19 downloads without fetching anything."""

import argparse
import os
from pathlib import Path

from verify import verify_hash

VIDEOS = {
    "motion-compare.mp4": (660, (1920, 976)),
    "compare.mp4": (660, (1920, 976)),
    "five-shots.mp4": (708, (1920, 804)),
}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path, help="Folder containing the three downloaded MP4s")
    parser.add_argument("--decode", action="store_true", help="Also decode with FFprobe")
    args = parser.parse_args()
    manifest = Path(__file__).with_name("VIDEO_SHA256SUMS.txt")
    rows = manifest.read_text("utf-8").splitlines()
    sums = {name: sha for sha, name in (row.split() for row in rows)}
    if set(sums) != set(VIDEOS) or len(rows) != len(VIDEOS):
        raise ValueError("Unexpected video manifest")
    if args.decode:
        os.environ["OPENBLAS_NUM_THREADS"] = "1"
        from media import inspect_video

    for name, (count, size) in VIDEOS.items():
        clip = args.folder / name
        if not clip.is_file():
            parser.error(f"Missing download: {clip}")
        verify_hash(clip, sums[name])
        if args.decode:
            inspect_video(clip, count, size)
        print(f"Verified {name}")


if __name__ == "__main__":
    main()
