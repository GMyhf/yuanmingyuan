"""Video I/O for the 24 fps release and silent review clips. All offsets are zero-based."""

import hashlib
import json
import os
import subprocess
from fractions import Fraction
from pathlib import Path

import numpy as np

W, H, FPS = 1920, 804, 24
# First frame in the edited film, duration and even pixel bounds around the actors.
SHOTS = {
    4: (408, 168, (640, 160, 1664, 696)),
    13: (1428, 168, (688, 158, 1216, 714)),
    19: (2190, 144, (12, 452, 1132, 804)),
    21: (2454, 120, (620, 28, 1360, 802)),
    22: (2574, 108, (768, 216, 1432, 638)),
}
SOURCES = {
    "bf3c430407eb59c4781fba5ffc5d60372cc6c4521a8cd257605485161de3de32": "V17.5",
    "0231c8f6d535f122d90045fb3f67a90f2228f5dd3f48072e41535ebadbd58426": "V17.4",
    # The timing-matched V17.4 grade used to design the motion.
    "1012825895676a93bfca93288d1beb7a29eef6d8aa657b9571238e8a43e59081": "V17.4",
}
FF = os.getenv("FFMPEG_PATH", "ffmpeg")
FP = os.getenv("FFPROBE_PATH", "ffprobe")


def length(n):
    return SHOTS[n][1]


def digest(path: Path):
    sha = hashlib.sha256()
    with path.open("rb") as f:
        for block in iter(lambda: f.read(1 << 20), b""):
            sha.update(block)
    return sha.hexdigest()


def inspect_video(path, count, size=(W, H), *, source=False):
    """Check the framing, cadence and length. Decode every frame of a new export."""
    args = [] if source else ["-count_frames", "-threads", "1"]
    probe = subprocess.run(
        [FP, "-v", "error", *args, "-show_streams", "-of", "json", str(path)],
        check=True,
        capture_output=True,
    )
    streams = json.loads(probe.stdout)["streams"]
    videos = [s for s in streams if s["codec_type"] == "video"]
    if len(videos) != 1 or (not source and len(streams) != 1) or probe.stderr:
        raise ValueError(f"Unexpected stream(s) or decoding error in {path.name}: {probe.stderr!r}")
    v = videos[0]
    if not (
        (v["width"], v["height"]) == size
        and v["pix_fmt"] == "yuv420p"
        and v["color_space"] == "bt709"
        and v["color_range"] == "tv"
        and Fraction(v["avg_frame_rate"]) == Fraction(v["r_frame_rate"]) == FPS
        and int(v["start_pts"]) == 0
        and int(v["nb_frames"]) == count
        and int(v["duration_ts"]) * Fraction(v["time_base"]) == Fraction(count, FPS)
        and (source or (v["codec_name"] == "h264" and int(v["nb_read_frames"]) == count))
    ):
        raise ValueError(f"Unexpected framing or timing in {path.name}")


def identify(path):
    sha = digest(path)
    if sha not in SOURCES:
        raise ValueError(
            "Unrecognised film. Use the original V17.5 or V17.4 1080p release without transcoding."
        )
    inspect_video(path, 3150, source=True)
    return SOURCES[sha], sha


def crop(planes, box):
    x, y, i, j = box
    return tuple(a[y // s : j // s, x // s : i // s] for a, s in zip(planes, (1, 2, 2)))


def frames(path, start, count):
    """Yield fresh, writable Y, U, V planes with no RGB round-trip."""
    cmd = [
        FF,
        "-nostdin",
        "-v",
        "error",
        "-xerror",
        "-threads",
        "1",
        "-filter_threads",
        "1",
        "-ss",
        f"{start / FPS:.9f}",
        "-i",
        str(path),
        "-map",
        "0:v:0",
        "-an",
        "-sn",
        "-frames:v",
        str(count),
        "-threads",
        "1",
        "-pix_fmt",
        "yuv420p",
        "-f",
        "rawvideo",
        "pipe:1",
    ]
    pix = W * H
    size = pix * 3 // 2
    with subprocess.Popen(cmd, stdout=subprocess.PIPE, bufsize=size) as proc:
        try:
            for t in range(count):
                a = np.empty(size, np.uint8)
                if proc.stdout.readinto(a) != size:
                    raise OSError(f"Short read at frame {start + t} of {path.name}")
                yield (
                    a[:pix].reshape(H, W),
                    a[pix : pix * 5 // 4].reshape(H // 2, W // 2),
                    a[pix * 5 // 4 :].reshape(H // 2, W // 2),
                )
            if proc.stdout.read(1) or proc.wait():
                raise OSError(f"Decode failed for {path.name}")
        finally:
            if proc.poll() is None:
                proc.terminate()


class Plate:
    """Keep only the current shot's actor window for temporal reconstruction."""

    def __init__(self, n, source):
        self.n = n
        start, self.nt, self.box = SHOTS[n]
        self.x, self.y, self.xmax, self.ymax = self.box
        h, w = self.ymax - self.y, self.xmax - self.x
        self.data = tuple(np.empty((self.nt, h // s, w // s), np.uint8) for s in (1, 2, 2))
        for t, data in enumerate(frames(source, start, self.nt)):
            for plane, a in zip(self.data, crop(data, self.box)):
                plane[t] = a
        for plane in self.data:
            plane.flags.writeable = False
        self.yall = self.data[0]

    def get(self, t):
        return tuple(a[t] for a in self.data)


def encode(path, pictures, count, size=(W, H), crf=10.5):
    """Encode to a new path only. Validate the file before it leaves staging."""
    w, h = size
    cmd = [
        FF,
        "-v",
        "error",
        "-nostdin",
        "-n",
        "-xerror",
        "-filter_threads",
        "1",
        "-threads",
        "1",
        "-f",
        "rawvideo",
        "-pix_fmt",
        "yuv420p",
        "-s",
        f"{w}x{h}",
        "-r",
        str(FPS),
        "-i",
        "pipe:0",
        "-map",
        "0:v:0",
        "-map_metadata",
        "-1",
        "-an",
        "-vf",
        "setsar=1",
        "-c:v",
        "libx264",
        "-preset",
        "medium",
        "-crf",
        str(crf),
        "-threads",
        "1",
        "-profile:v",
        "high",
        "-pix_fmt",
        "yuv420p",
        "-color_primaries",
        "bt709",
        "-color_trc",
        "bt709",
        "-colorspace",
        "bt709",
        "-color_range",
        "tv",
        "-g",
        "48",
        "-keyint_min",
        "12",
        "-x264-params",
        "aq-mode=3:aq-strength=0.85:deblock=-1,-1:rc-lookahead=30:lookahead-threads=1",
        "-video_track_timescale",
        "12288",
        "-movflags",
        "+faststart",
        str(path),
    ]
    with subprocess.Popen(cmd, stdin=subprocess.PIPE) as proc:
        try:
            supplied = 0
            for planes in pictures:
                for a, s in zip(planes, (1, 2, 2), strict=True):
                    if a.shape != (h // s, w // s) or a.dtype != np.uint8:
                        raise ValueError(f"Wrong video plane for {path.name}")
                    proc.stdin.write(a.tobytes())
                supplied += 1
            proc.stdin.close()
            if proc.wait() or supplied != count:
                raise OSError(f"Encode failed for {path.name}, supplied {supplied}/{count}")
        finally:
            if proc.poll() is None:
                proc.terminate()
    inspect_video(path, count, size)
