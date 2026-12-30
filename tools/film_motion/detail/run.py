"""Optional material and light pass over the V17.5 motion candidates. No Blender required."""

import argparse
import json
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

from studio import MOTION, Image, byte, rgb
from media import FF, FPS, SHOTS, digest, encode, frames, identify, inspect_video, length
from verify import verify_result
from optics import process
from register import registration
from review import comparison

PROOFS = {4: 80, 13: 52, 19: 58, 21: 99, 22: 51}
PREVIEW = Path(__file__).resolve().parent / "preview"


def validate_motion(folder, source_hash, selected):
    data = json.loads((folder / "report.json").read_text("utf-8"))
    if data.get("version") != "V17.5" or data.get("source_sha256") != source_hash:
        raise ValueError("Expected motion candidates made from this V17.5 release")
    if not all(str(n) in data.get("shots", {}) for n in selected):
        raise ValueError("Missing requested shot in motion report")
    # The parent verifier checks contact windows, original tracks and per-file hashes.
    # Match the accompanying report, not an MP4 digest from a particular libx264 build.
    verify_result(folder, decode=False)
    for n in selected:
        inspect_video(folder / f"{n:02d}.mp4", length(n))
    return data["shots"]


def develop(source, motion, n, directory, still):
    """Release the plate before starting the next shot."""
    hall = registration(source, n)
    clip = motion / f"{n:02d}.mp4"
    path = directory / (f"{n:02d}.png" if still else clip.name)
    start, count = (PROOFS[n], 1) if still else (0, length(n))

    def pictures():
        for t, native in enumerate(frames(clip, start, count), start):
            changed = process(native, n, t, hall)
            if n == 4 and t <= 35 and changed is not native:
                raise ValueError("Unexpected edit before the dissolve")
            if (t + 1) % 48 == 0 or t + 1 == length(n):
                print(f"  {n:02d}  {t + 1}/{length(n)}", flush=True)
            yield changed

    if still:
        (frame,) = pictures()
        Image.fromarray(byte(rgb(frame))).save(path)
    else:
        encode(path, pictures(), count, crf=10.5)
    result = {"file": path.name, "sha256": digest(path), "frames": count}
    if still:
        result["index"] = start
    return result


def assemble(shots, dest):
    """Join only the five known filenames, in edit order, without a second encode."""
    spec = shots / "clips.ffconcat"
    with spec.open("x", encoding="ascii", newline="\n") as f:
        for n in SHOTS:
            f.write(f"file '{n:02d}.mp4'\n")
    try:
        subprocess.run(
            [
                FF,
                "-v",
                "error",
                "-nostdin",
                "-xerror",
                "-n",
                "-threads",
                "1",
                "-f",
                "concat",
                "-safe",
                "1",
                "-i",
                # FFmpeg resolves entries relative to a URL and needs forward slashes on Windows.
                spec.resolve().as_posix(),
                "-an",
                "-map",
                "0:v:0",
                "-map_metadata",
                "-1",
                "-c:v",
                "copy",
                "-video_track_timescale",
                "12288",
                "-movflags",
                "+faststart",
                str(dest),
            ],
            check=True,
        )
    finally:
        spec.unlink()
    inspect_video(dest, sum(length(n) for n in SHOTS))
    return dest


def arguments():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, required=True, help="Original V17.5 1080p film")
    parser.add_argument(
        "--motion", type=Path, help="Existing output of ../run.py. Otherwise make it first."
    )
    parser.add_argument("--out", type=Path, required=True, help="New output directory")
    parser.add_argument("--shots", type=int, nargs="+", choices=tuple(SHOTS), default=list(SHOTS))
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument(
        "--stills", action="store_true", help="One diagnostic frame per selected shot"
    )
    mode.add_argument(
        "--compare",
        action="store_true",
        help="Also make the full reel, comparison and offline player",
    )
    args = parser.parse_args()
    if args.out.exists() or args.out.is_symlink():
        parser.error("Choose a new output directory.")
    if len(set(args.shots)) != len(args.shots):
        parser.error("Duplicate shot number.")
    if args.compare and set(args.shots) != set(SHOTS):
        parser.error("--compare requires all five shots.")
    if args.stills and not args.motion:
        parser.error("--stills needs --motion to avoid silently rendering full motion clips.")
    return args


def main():
    args = arguments()
    source = args.source.resolve(strict=True)
    version, sha = identify(source)
    if version != "V17.5":
        raise ValueError("The detail pass is calibrated to V17.5 only")
    out = args.out.resolve()
    # Preserve completed shots if a later encode, comparison or remux fails.
    if args.motion:
        motion = args.motion.resolve(strict=True)
        incoming = validate_motion(motion, sha, args.shots)
        out.mkdir(parents=True)
    else:
        out.mkdir(parents=True)
        motion = out / "motion"
        subprocess.run(
            [
                sys.executable,
                "-B",
                str(MOTION / "run.py"),
                "--source",
                str(source),
                "--out",
                str(motion),
                "--shots",
                *map(str, args.shots),
            ],
            check=True,
        )
        incoming = validate_motion(motion, sha, args.shots)
    report = {
        "version": version,
        "source_sha256": sha,
        "fps": FPS,
        "shots": {},
        "stills": args.stills,
    }
    directory = out / ("stills" if args.stills else "shots")
    directory.mkdir()
    with tempfile.TemporaryDirectory(dir=out) as temp:
        stage = Path(temp)
        for n in args.shots:
            print(f"Detail {n:02d}", flush=True)
            item = develop(source, motion, n, stage, args.stills)
            (stage / item["file"]).rename(directory / item["file"])
            item["motion_sha256"] = incoming[str(n)]["sha256"]
            report["shots"][str(n)] = item
        if args.compare:
            reel = assemble(directory, stage / "five-shots.mp4")
            split = stage / "compare.mp4"
            comparison(motion, directory, split)
            report["reel_sha256"] = digest(reel)
            report["comparison_sha256"] = digest(split)
            reel.rename(out / reel.name)
            split.rename(out / split.name)
            shutil.copyfile(PREVIEW / "index.html", out / "index.html")
        # The report is the completion marker.
        receipt = stage / "report.json"
        receipt.write_text(json.dumps(report, indent=2, allow_nan=False) + "\n", encoding="utf-8")
        receipt.rename(out / receipt.name)
    print("Verified outputs in", out)


if __name__ == "__main__":
    main()
