"""Decode the full RGB half OpenEXR sequence with Blender and check for nonfinite values."""

import sys
import json
import argparse
import time
from pathlib import Path
import bpy
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.dont_write_bytecode = True
from common import require, digest, exr_size, frames  # noqa: E402


def check(root, spec, pause):
    require(bpy.app.background and not bpy.data.filepath, 'Start in empty background mode')
    cfg = root / 'profile.json'
    profile = json.loads(cfg.read_text(encoding='utf-8'))
    require(profile['linear'], 'No linear pass in this profile')
    signature = digest(cfg)
    size = profile['width'], profile['height']
    data = np.zeros(size[0] * size[1] * 4, dtype='f')
    min_rgb, max_rgb = np.inf, -np.inf
    numbers = frames(spec, profile['shot'])
    for f in numbers:
        expected = json.loads((root / 'checks' / f'{f:04d}.json').read_text(encoding='utf8'))
        path = root / 'linear' / str(profile['shot']) / f'{f:04d}.exr'
        require(
            expected['frame'] == f and expected['profile'] == signature and digest(path) == expected['exr'],
            'EXR ' + str(f),
        )
        require(exr_size(path) == size, 'EXR header ' + str(f))
        img = bpy.data.images.load(str(path), check_existing=False)
        try:
            require(tuple(img.size) == size and img.is_float, str(f))
            img.pixels.foreach_get(data)
            require(np.isfinite(data).all(), f'Nonfinite {f}')
            rgb = data.reshape(-1, 4)[:, :3]
            lo = float(rgb.min())
            hi = float(rgb.max())
            require(hi > lo and hi > 0, 'Flat ' + str(f))
            min_rgb = min(min_rgb, lo)
            max_rgb = max(max_rgb, hi)
        finally:
            bpy.data.images.remove(img)
        print('LINEAR OK', f, round(lo, 6), round(hi, 4), flush=True)
        time.sleep(pause)
    print('DECODED', len(numbers), size, min_rgb, max_rgb, flush=True)


if __name__ == '__main__':
    p = argparse.ArgumentParser()
    p.add_argument('--root', type=Path, required=True)
    p.add_argument('--frames', default='all')
    p.add_argument('--pause', type=float, default=0.5)
    opt = p.parse_args(sys.argv[sys.argv.index('--') + 1 :])
    check(opt.root, opt.frames, opt.pause)
