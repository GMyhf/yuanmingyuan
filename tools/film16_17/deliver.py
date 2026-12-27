"""Encode a complete shot with FFmpeg or check a delivery. Standard library only."""

import argparse
import json
import statistics
import subprocess
import sys
from pathlib import Path
from fractions import Fraction

sys.dont_write_bytecode = True
from common import require, digest, png_size, exr_size, LENGTH, TAKE, frames  # noqa: E402


def verify(root):
    path = root / 'profile.json'
    profile = json.loads(path.read_text(encoding='utf8'))
    signature = digest(path)
    dim = (profile['width'], profile['height'])
    shot = profile['shot']
    require(shot in LENGTH and profile['take'] == TAKE[shot] and profile['fps'] == 24, 'Shot spec')
    require((profile['start'], profile['end']) == (0, LENGTH[shot] - 1), 'Frame spec')
    require(dim[0] * 804 == dim[1] * 1920, 'Aspect')
    rows = []
    for f in frames('all', shot):
        stem = f'{f:04d}'
        img = root / str(shot) / (stem + '.png')
        rec = json.loads((root / 'checks' / (stem + '.json')).read_text(encoding='utf8'))
        require(rec['profile'] == signature and rec['frame'] == f, 'Profile ' + stem)
        require(png_size(img) == dim and rec['sha256'] == digest(img), 'PNG ' + stem)
        if profile['linear']:
            exr = root / 'linear' / str(shot) / (stem + '.exr')
            require(exr_size(exr) == dim and rec['exr'] == digest(exr), 'EXR ' + stem)
        rows.append(rec)
    require(len(set(r['sha256'] for r in rows)) == len(rows), 'Duplicate frames')
    return profile, rows


def probe(ffprobe, video, size, frames):
    data = json.loads(
        subprocess.check_output(
            [
                str(ffprobe),
                '-v',
                'error',
                '-threads',
                '2',
                '-show_streams',
                '-show_frames',
                '-show_entries',
                'stream=codec_name,codec_type,width,height,avg_frame_rate,r_frame_rate,sample_aspect_ratio,pix_fmt,color_space,color_primaries,color_transfer,time_base,nb_frames,duration:frame=best_effort_timestamp',
                '-of',
                'json',
                str(video),
            ]
        )
    )
    streams = data['streams']
    require(len(streams) == 1, 'Expected silent video')
    v = streams[0]
    require(
        (v['width'], v['height']) == size and v['codec_name'] == 'h264' and v['pix_fmt'] == 'yuv420p',
        'Video format',
    )
    require(
        v['avg_frame_rate'] == v['r_frame_rate'] == '24/1' and v['sample_aspect_ratio'] == '1:1',
        'FPS / pixel aspect',
    )
    require(
        all(v[k] == 'bt709' for k in ('color_space', 'color_primaries', 'color_transfer')),
        'Colour information',
    )
    require(
        int(v['nb_frames']) == len(data['frames']) == frames
        and abs(float(v['duration']) - frames / 24) < 0.00001,
        'Length',
    )
    step = Fraction(v['time_base'])
    for f, obj in enumerate(data['frames']):
        require(step * int(obj['best_effort_timestamp']) == Fraction(f, 24), 'Timestamp ' + str(f))
    return v


def compress(dest, source, dim, width, ffmpeg, ffprobe, frame_count, crf=13):
    height = width * 804 // 1920
    require(width % 2 == height % 2 == 0 and width * 804 == height * 1920 and width <= dim[0], 'Target')
    if dest.exists():
        raise FileExistsError(dest)
    dest.parent.mkdir(exist_ok=True, parents=True)
    temp = dest.with_name(dest.stem + '.writing.mp4')
    if temp.exists():
        raise FileExistsError(temp)
    vf = f'scale={width}:{height}:in_range=pc:out_range=tv:out_color_matrix=bt709:flags=lanczos+accurate_rnd,setsar=1,format=yuv420p'
    command = [
        str(ffmpeg),
        '-nostdin',
        '-n',
        '-v',
        'error',
        '-xerror',
        '-threads',
        '2',
        '-framerate',
        '24',
        '-start_number',
        '0',
        '-i',
        str(source),
        '-map',
        '0:v:0',
        '-map_metadata',
        '-1',
        '-frames:v',
        str(frame_count),
        '-an',
        '-filter_threads',
        '1',
        '-vf',
        vf,
        '-c:v',
        'libx264',
        '-crf',
        str(crf),
        '-preset',
        'medium',
        '-threads',
        '2',
        '-g',
        '24',
        '-color_primaries',
        'bt709',
        '-colorspace',
        'bt709',
        '-color_trc',
        'bt709',
        '-color_range',
        'tv',
        '-movflags',
        '+faststart',
        str(temp),
    ]
    subprocess.run(command, check=True)
    print('STREAM', probe(ffprobe, temp, (width, height), frame_count), flush=True)
    sha = digest(temp)
    require(not dest.exists(), 'Already exists')
    temp.rename(dest)
    print('MOVIE OK', dest.name, dest.stat().st_size, sha, flush=True)


def main():
    p = argparse.ArgumentParser()
    p.add_argument('--source', type=Path, required=True, help='Directory with profile.json and 16/ or 17/')
    p.add_argument('--dest', type=Path)
    p.add_argument('--width', type=int, choices=[960, 1920, 3840], default=1920)
    p.add_argument('--ffmpeg', default='ffmpeg')
    p.add_argument('--ffprobe', default='ffprobe')
    p.add_argument('--check-only', action='store_true')
    p.add_argument('--crf', type=int, choices=range(1, 31), default=13)
    opt = p.parse_args()
    profile, rows = verify(opt.source)
    dim = profile['width'], profile['height']
    print(
        'SEQUENCE OK',
        dim,
        len(rows),
        'linear',
        profile['linear'],
        'median_s',
        statistics.median(r['seconds'] for r in rows),
        flush=True,
    )
    if not opt.check_only:
        require(opt.dest and opt.dest.suffix == '.mp4', 'Specify a new --dest ending with .mp4')
        source = opt.source / str(profile['shot']) / '%04d.png'
        compress(opt.dest, source, dim, opt.width, opt.ffmpeg, opt.ffprobe, len(rows), opt.crf)


if __name__ == '__main__':
    main()
