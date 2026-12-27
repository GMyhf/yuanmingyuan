"""Sequential Blender Cycles render. Requires the packed candidate; no farm calls."""

from pathlib import Path
import argparse
import contextlib
import json
import math
import os
import shutil
import subprocess
import sys
import time

import bpy

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
sys.dont_write_bytecode = True
from common import OUT, MID, LENGTH, SHOTS, TAKE, frames, require, digest, png_size, exr_size  # noqa: E402
from build import settings  # noqa: E402


@contextlib.contextmanager
def exclusive(folder):
    # Use an OS lock so it is released when Blender exits, including a crash.
    with (folder / '.local-render.lock').open('a+b') as stream:
        if not stream.tell():
            stream.write(b'1')
            stream.flush()
        stream.seek(0)
        if os.name == 'nt':
            import msvcrt

            msvcrt.locking(stream.fileno(), msvcrt.LK_NBLCK, 1)
        else:
            import fcntl

            fcntl.flock(stream, fcntl.LOCK_EX | fcntl.LOCK_NB)
        yield


def line_power():
    """Optional Windows laptop guard. No OS or hardware settings are changed."""
    import ctypes

    status = (ctypes.c_ubyte * 12)()
    if not ctypes.windll.kernel32.GetSystemPowerStatus(ctypes.byref(status)):
        raise RuntimeError('Could not query Windows power supply')
    return status[0] == 1


def sensor():
    out = subprocess.check_output(
        [
            'nvidia-smi',
            '-i',
            '0',
            '--query-gpu=temperature.gpu,utilization.gpu,power.draw',
            '--format=csv,noheader,nounits',
        ],
        creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0),
        timeout=20,
    )
    t, u, w = out.decode('ascii').strip().split(',')
    t = float(t)
    u = float(u)
    require(0 < t < 125 and 0 <= u <= 100, 'GPU data')
    try:
        watts = round(float(w), 2)
    except ValueError:
        watts = None
    return dict(celsius=t, busy=u, watts=watts)


def machine_sample():
    """Native Windows aggregate counters. No process inspection or settings changes."""
    import ctypes

    kernel = ctypes.windll.kernel32

    def ticks():
        idle, core, user = [ctypes.c_ulonglong() for i in range(3)]
        require(
            kernel.GetSystemTimes(ctypes.byref(idle), ctypes.byref(core), ctypes.byref(user)), 'CPU telemetry'
        )
        return idle.value, core.value + user.value

    a, b = ticks()
    time.sleep(2.25)
    c, d = ticks()
    require(d > b, 'CPU ticks')
    status = (ctypes.c_ubyte * 64)()
    status[0] = 64
    require(kernel.GlobalMemoryStatusEx(ctypes.byref(status)), 'Memory telemetry')
    return dict(cpu=round(100 * (1.0 - (c - a) / (d - b)), 1), memory=status[4], ac=line_power())


def wait_ready(opts):
    if not opts.guard:
        return None
    for i in range(120):
        if (opts.out / 'PAUSE').exists():
            return None
        host = machine_sample() if opts.host_check else {}
        if host and not host['ac']:
            return None
        v = {**sensor(), **host}
        if v['celsius'] <= opts.resume_c and v['busy'] <= (22 if host else 30):
            if not host or (
                0 <= host['cpu'] <= 76 and host['memory'] <= 75 and (v['watts'] is None or v['watts'] <= 16)
            ):
                return v
        if not i % 6:
            print('COOLING', v, flush=True)
        time.sleep(15)
    raise TimeoutError('GPU is still busy. Resume after it cools.')


def write_new(path, data):
    with path.open('x', encoding='utf-8') as fp:
        json.dump(data, fp, indent=2, sort_keys=True)
        fp.write('\n')


def render(s, blend, opt):
    root = opt.out.resolve()
    n = int(s.get('sequence', 0))
    require(n in SHOTS, 'Load the packed film16_17 scene')
    sys.path.insert(0, str(HERE / SHOTS[n]))
    from validate import check

    wanted = frames(opt.frames if opt.frames is not None else str(MID[n]), n)
    size = (opt.width, opt.width * 804 // 1920)
    require(opt.width in (960, 1920, 2880, 3840), 'Use 960, 1920, 2880 or 3840')
    if opt.mains_only:
        require(sys.platform == 'win32', '--mains-only is Windows only')
    if opt.host_check:
        require(opt.guard and opt.mains_only, 'Use --guard and --mains-only with --host-check')
    if opt.gpu_denoise:
        require(opt.device in ('OPTIX', 'CUDA', 'METAL'), 'GPU denoise requested with CPU')
    require(
        1 <= opt.samples <= 2048 and math.isfinite(opt.pause) and opt.pause >= 0 and 38 <= opt.resume_c <= 67,
        'Options',
    )
    if opt.guard:
        require(opt.device_index == 0, 'The optional NVIDIA temperature guard checks device 0 only')
        require(opt.device in {'OPTIX', 'CUDA'} and shutil.which('nvidia-smi'), 'GPU 0 monitor unavailable')
    check(s)
    require((s.render.pixel_aspect_x, s.render.pixel_aspect_y) == (1, 1), 'Pixel shape')
    require(not s.render.use_border and not s.render.use_stamp, 'Unexpected render overlay/crop')
    settings(s, n, opt)
    # Same Open Image Denoise filter and albedo/normal guides. Keep CPU default portable.
    s.cycles.denoising_use_gpu = opt.gpu_denoise
    require(s.cycles.denoiser == 'OPENIMAGEDENOISE' and s.cycles.use_denoising, 'OIDN')
    s.render.filepath = f'//frames/manual/{n}/'
    if n == 17:
        require(s.render.use_compositing, 'Diffusion node tree')
    profile = dict(
        shot=n,
        take=TAKE[n],
        fps=24,
        start=0,
        end=LENGTH[n] - 1,
        width=size[0],
        height=size[1],
        linear=opt.linear,
        denoiser=s.cycles.denoiser,
        denoise_gpu=opt.gpu_denoise,
        backend=opt.device,
        blender=bpy.app.version_string,
        build=bpy.app.build_hash.decode(),
        samples=opt.samples,
        scene=digest(blend),
        renderer=digest(__file__),
        config=digest(HERE / 'build.py'),
        shared=digest(HERE / 'common.py'),
        device_index=opt.device_index,
        camera=s.camera.name,
        threshold=round(s.cycles.adaptive_threshold, 6),
    )
    p = root / 'profile.json'
    cache = root / 'checks'
    rgb = root / str(n)
    exr = root / 'linear' / str(n)
    if p.exists():
        require(
            json.loads(p.read_text(encoding='utf8')) == profile,
            'Use a separate folder for changed settings or code',
        )
    else:
        require(not root.exists() or not any(root.iterdir()), 'Use an empty output folder')
        for folder in [rgb, cache] + ([exr] if opt.linear else []):
            folder.mkdir(exist_ok=True, parents=True)
        write_new(p, profile)
    signature = digest(p)
    fmt = s.render.image_settings
    previous = 0
    last_temp = 0.0
    last_finish = max((p.stat().st_mtime for p in cache.glob('[0-9][0-9][0-9][0-9].json')), default=0.0)
    for f in wanted:
        stem = f'{f:04d}'
        png = rgb / (stem + '.png')
        linear = exr / (stem + '.exr')
        receipt = cache / (stem + '.json')
        if receipt.exists():
            old = json.loads(receipt.read_text(encoding='utf8'))
            require(
                old['frame'] == f
                and old['profile'] == signature
                and digest(png) == old['sha256']
                and png_size(png) == size,
                stem,
            )
            if opt.linear:
                require(digest(linear) == old['exr'] and exr_size(linear) == size, 'EXR ' + stem)
            print('CHECK OK', stem, flush=True)
            continue
        require(not png.exists() and not linear.exists(), 'Frame without receipt ' + stem)
        if (root / 'PAUSE').exists():
            print('Paused before ' + stem, flush=True)
            return
        if previous or last_finish:
            rest = max(
                opt.pause,
                (previous * 0.94 if opt.guard else 0),
                185.0 if opt.host_check and last_temp >= 71 else 0.0,
            )
            delay = max(0.0, rest - max(0.0, time.time() - last_finish))
            if delay:
                time.sleep(delay)
        if opt.mains_only and not line_power():
            print('Paused on battery before ' + stem, flush=True)
            return
        before = wait_ready(opt)
        if opt.guard and before is None:
            print('Paused before ' + stem, flush=True)
            return
        if opt.mains_only and not line_power():
            print('Paused on battery before ' + stem, flush=True)
            return
        if (root / 'PAUSE').exists():
            print('Paused before ' + stem, flush=True)
            return
        require(shutil.disk_usage(root).free > 6 * 1024**3, 'Low disk space')
        s.frame_set(f)
        begin = time.time()
        start = time.monotonic()
        print('START', stem, opt.device, before, flush=True)
        require('FINISHED' in bpy.ops.render.render(write_still=False), 'Render ' + stem)
        elapsed = round(time.monotonic() - start, 3)
        after = sensor() if opt.guard else None
        im = bpy.data.images['Render Result']
        pending = cache / (stem + '.part.png')
        require(not pending.exists(), 'Inspect partial ' + pending.name)
        im.save_render(str(pending), scene=s)
        require(png_size(pending) == size, 'PNG ' + stem)
        sha = digest(pending)
        exrsha = None
        if opt.linear:
            scratch = cache / (stem + '.part.exr')
            require(not scratch.exists(), 'Inspect partial ' + scratch.name)
            fmt.file_format = 'OPEN_EXR'
            fmt.color_mode = 'RGB'
            fmt.color_depth = '16'
            fmt.exr_codec = 'PIZ'
            im.save_render(str(scratch), scene=s)
            fmt.file_format = 'PNG'
            fmt.color_mode = 'RGB'
            fmt.color_depth = '8'
            fmt.compression = 11
            require(exr_size(scratch) == size, 'OpenEXR ' + stem)
            exrsha = digest(scratch)
            require(not linear.exists(), linear)
            scratch.rename(linear)
        require(not png.exists(), png)
        pending.rename(png)
        seconds = round(time.monotonic() - start, 3)
        row = dict(
            profile=signature,
            frame=f,
            sha256=sha,
            exr=exrsha,
            seconds=seconds,
            render_seconds=elapsed,
            sensor_before=before,
            sensor_after=after,
            start_time=begin,
            rest_seconds=round(begin - last_finish, 3) if last_finish else None,
        )
        write_new(receipt, row)
        print('FRAME OK', stem, seconds, after, flush=True)
        previous = seconds
        last_finish = time.time()
        last_temp = after['celsius'] if after else 0.0


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--out', required=True, type=Path)
    parser.add_argument('--frames', help='0 or 0,2-5 or all. Defaults to a single frame.')
    parser.add_argument('--device-index', type=int, default=0)
    parser.add_argument('--width', type=int, default=960)
    parser.add_argument('--samples', type=int, default=12)
    parser.add_argument('--device', choices=['CPU', 'OPTIX', 'CUDA', 'METAL'], default='CPU')
    parser.add_argument('--linear', action='store_true')
    parser.add_argument('--gpu-denoise', action='store_true', help='Use GPU Open Image Denoise if available')
    parser.add_argument(
        '--host-check', action='store_true', help='Windows laptop: extra CPU, RAM and GPU checks'
    )
    parser.add_argument(
        '--mains-only', action='store_true', help='Windows: stop between frames when AC is unavailable'
    )
    parser.add_argument(
        '--guard', action='store_true', help='Wait for NVIDIA GPU 0 to cool before each frame'
    )
    parser.add_argument('--resume-c', type=float, default=58)
    parser.add_argument('--pause', type=float, default=10)
    opt = parser.parse_args(sys.argv[sys.argv.index('--') + 1 :])
    blend = Path(bpy.data.filepath).resolve()
    require(bpy.app.background and blend.is_file(), 'Load the packed .blend in background mode')
    OUT.mkdir(parents=True, exist_ok=True)
    with exclusive(OUT):
        render(bpy.context.scene, blend, opt)
