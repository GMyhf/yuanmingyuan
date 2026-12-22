"""V14.0 动态样片：片基感调色、2.39:1、24 fps，三段各 5 秒并合成 15 秒连播。
uv run --no-project --with pillow --with numpy python tools/v140_film.py <1080p 帧目录> <输出目录> [镜头 首帧 末帧]
末尾三个参数用于对未完成的连续帧试合成。原始帧不改；同时写逐帧亮度与帧间差检查。"""
import hashlib, json, os, subprocess as sp, sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
import numpy as np
from PIL import Image
from v140_review import finish

NAMES = {5: 'fanghu', 13: 'corridor', 16: 'boat'}
ORDER = (16, 13, 5)                          # 晨、午后、落日
SIZE = 1920, 804
SHIFT = {5: .95, 13: .5, 16: .95}           # 两个水景下移画幅，留住倒影与竹篙入水处


def grade(src, seed, shift):
    raw = src.read_bytes()
    with Image.open(src) as im:
        im.load()
        assert im.size == (1920, 1080), src
        im = im.convert('RGB')
    small = np.asarray(im.resize((480, 270), Image.Resampling.BOX), 'f4')
    im = finish(im, seed, shift)
    assert im.size == SIZE
    return im.tobytes(), small, hashlib.sha256(raw).hexdigest()


def encode(frames, out, shot, first, last):
    todo = [frames / str(shot) / f'{f:04}.png' for f in range(first, last + 1)]
    missing = [p.name for p in todo if not p.exists()]
    assert not missing, (shot, missing)
    path = out / f'v140-{NAMES[shot]}-1080p.mp4'
    pipe = sp.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', '%dx%d' % SIZE, '-r', '24', '-i', '-',
                     '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p', '-c:v', 'libx264', '-preset', 'slow', '-crf', '15',
                     '-threads', '6', '-x264-params', 'keyint=48', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
                     '-movflags', '+faststart', str(path)], stdin=sp.PIPE)
    luma, diff, sha, prev = [], [], {}, None
    with ProcessPoolExecutor(min(8, os.cpu_count())) as pool:
        for p, (raw, small, digest) in zip(todo, pool.map(grade, todo, [int(p.stem) for p in todo], [SHIFT[shot]] * len(todo))):
            pipe.stdin.write(raw)
            luma.append(float(small.mean()))
            diff.append(0. if prev is None else float(abs(small - prev).mean()))
            sha[p.name], prev = digest, small
    pipe.stdin.close()
    assert pipe.wait() == 0
    count = int(sp.check_output(['ffprobe', '-v', 'error', '-count_frames', '-select_streams', 'v', '-show_entries', 'stream=nb_read_frames',
                                 '-of', 'csv=p=0', str(path)], text=True).strip().strip(','))
    assert count == len(todo), (path, count)
    # 整幅亮度相对前后帧均值的跳动；与前后帧差的突变，分别反映闪烁和坏帧
    y, d = np.array(luma), np.array(diff[1:])
    flick = abs(y[1:-1] - (y[:-2] + y[2:]) / 2)
    spike = d / np.median(d)
    report = dict(frames=count, luma_flicker_max=round(float(flick.max()), 3), luma_flicker_frame=first + 1 + int(flick.argmax()),
                  diff_median=round(float(np.median(d)), 3), diff_spike_max=round(float(spike.max()), 2),
                  diff_spike_frame=first + 1 + int(spike.argmax()), duplicate_frames=len(sha) - len(set(sha.values())), sha256=sha)
    return path, report


def main():
    frames, out = map(Path, sys.argv[1:3])
    out.mkdir(parents=True, exist_ok=True)
    if len(sys.argv) > 3:
        shot, first, last = map(int, sys.argv[3:6])
        path, report = encode(frames, out, shot, first, last)
        print(path, {k: v for k, v in report.items() if k != 'sha256'})
        return
    checks, paths = {}, []
    for shot in ORDER:
        path, checks[shot] = encode(frames, out, shot, 90, 209)
        paths.append(path)
        print(path, {k: v for k, v in checks[shot].items() if k != 'sha256'}, flush=True)
    listing = out / 'concat.txt'
    listing.write_text(''.join(f"file '{p.name}'\n" for p in paths))
    sp.run(['ffmpeg', '-v', 'error', '-y', '-f', 'concat', '-i', str(listing), '-c', 'copy', '-movflags', '+faststart', str(out / 'v140-motion-1080p.mp4')], check=True)
    (out / 'checks.json').write_text(json.dumps(checks, indent=2))


if __name__ == '__main__':
    main()
