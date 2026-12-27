"""Verify checked-in review copies without Blender. Optionally decode every frame."""

import argparse
from pathlib import Path
import shutil
from fractions import Fraction
import subprocess
import sys

sys.dont_write_bytecode = True
from common import HERE, LENGTH, require, digest  # noqa: E402
from deliver import probe  # noqa: E402

PREVIEW = HERE / 'preview'
CLIPS = {16: 'Ink-16', 17: 'Fanghu-17'}


def samples(movie, ffmpeg, count):
    command = [
        ffmpeg,
        '-nostdin',
        '-xerror',
        '-v',
        'error',
        '-threads',
        '2',
        '-i',
        str(movie),
        '-map',
        '0:v:0',
        '-an',
        '-vsync',
        '0',
        '-pix_fmt',
        'yuv420p',
        '-threads',
        '1',
        '-f',
        'framehash',
        '-hash',
        'sha256',
        '-',
    ]
    lines = subprocess.check_output(command, text=True).splitlines()
    timebase = Fraction(next(row.split(':', 1)[1].strip() for row in lines if row.startswith('#tb 0:')))
    result = []
    for row in lines:
        if row.startswith('#') or not row.strip():
            continue
        fields = row.split(',')
        require(int(fields[2]) * timebase == Fraction(len(result), 24), 'Presentation order')
        result.append(fields[-1].strip())
    require(len(result) == len(set(result)) == count, 'Missing or repeated pictures')
    return result


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--decode', action='store_true', help='Check timecodes, colour tags and unique pictures')
    p.add_argument(
        '--join', type=str, help='Stream-copy both clips to a new 12-second silent MP4 and check it'
    )
    p.add_argument('--ffmpeg', default='ffmpeg')
    p.add_argument('--ffprobe', default='ffprobe')
    args = p.parse_args()
    wanted = {name + ext for name in CLIPS.values() for ext in ('.mp4', '.jpg')}
    for line in (PREVIEW / 'SHA256SUMS.txt').read_text(encoding='utf8').splitlines():
        sha, name = line.split('  ', 1)
        require(name in wanted and digest(PREVIEW / name) == sha, 'Check ' + name)
        wanted.remove(name)
    require(not wanted, 'Incomplete preview manifest')
    print('Preview checksums OK')
    pictures = []
    if args.decode or args.join:
        for n, name in CLIPS.items():
            movie = PREVIEW / (name + '.mp4')
            probe(args.ffprobe, movie, (1920, 804), LENGTH[n])
            pictures.extend(samples(movie, args.ffmpeg, LENGTH[n]))
            print('OK', name, LENGTH[n], 'unique frames at 24 fps', flush=True)
    if args.join:
        out = Path(args.join).resolve()
        require(out.suffix.lower() == '.mp4' and not out.exists(), 'Use a new MP4 path')
        out.parent.mkdir(parents=True, exist_ok=True)
        stage = out.with_suffix('.writing.mp4')
        subprocess.run(
            [
                str(Path(shutil.which(args.ffmpeg)).resolve()),
                '-v',
                'error',
                '-xerror',
                '-nostdin',
                '-n',
                '-f',
                'concat',
                '-safe',
                '1',
                '-i',
                'shots.ffconcat',
                '-map',
                '0:v:0',
                '-map_metadata',
                '-1',
                '-an',
                '-c:v',
                'copy',
                '-movflags',
                '+faststart',
                str(stage),
            ],
            cwd=PREVIEW,
            check=True,
        )
        probe(args.ffprobe, stage, (1920, 804), sum(LENGTH.values()))
        require(samples(stage, args.ffmpeg, len(pictures)) == pictures, 'Changed frames across the cut')
        require(not out.exists(), 'Destination already exists')
        stage.rename(out)
        print('OK', out.name, len(pictures), 'identical frames, cut at 120')


if __name__ == '__main__':
    main()
