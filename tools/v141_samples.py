"""V14.1 低清动态小样：按镜头顺序拼接，配新混音中各镜对应的一段。
uv run --no-project --with pillow --with numpy python v141_samples.py <帧目录> <混音.wav> <输出目录> <镜…>"""
import subprocess as sp
import sys
from pathlib import Path

src, mix, out, shots = Path(sys.argv[1]), sys.argv[2], Path(sys.argv[3]), [int(x) for x in sys.argv[4:]]
sys.argv = sys.argv[:1] + ['', '', '', '960']                 # v140_full_film 在导入时读宽度
import v140_full_film as film

out.mkdir(parents=True, exist_ok=True)
at, start = 0, {}
for n, s in film.CUTS.items():
    start[n], at = at, at + s
names = []
for n in shots:
    count = round(film.CUTS[n] * 24)
    lost = [f for f in range(count) if not (src / f'{n:02}' / f'{film.FILM9.get(n, 0) + f:04}.png').is_file()]
    assert not lost, (n, lost[:5], len(lost))
    p = sp.Popen(['ffmpeg', '-nostdin', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{film.W}x{film.CROP}', '-r', '24', '-i', '-',
                  '-ss', str(start[n]), '-t', str(count / 24), '-i', mix, *film.ENC, '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', str(out / f'{n:02}.mp4')], stdin=sp.PIPE)
    for f in range(count):
        p.stdin.write(film.picture(n, f, count, src, src)[0].tobytes())
    p.stdin.close()
    assert p.wait() == 0
    names.append(f"file '{n:02}.mp4'\n")
    print('SHOT', n, count, start[n], flush=True)
(out / 'list.txt').write_text(''.join(names))
sp.run(['ffmpeg', '-nostdin', '-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', str(out / 'list.txt'), '-c', 'copy', '-movflags', '+faststart', str(out / 'v141-samples.mp4')], check=True)
probe = sp.run(['ffprobe', '-v', 'error', '-count_frames', '-select_streams', 'v', '-show_entries', 'stream=nb_read_frames,width,height', '-of', 'csv=p=0', str(out / 'v141-samples.mp4')], capture_output=True, text=True, check=True).stdout.strip()
print('SAMPLES', probe, '应有帧', sum(round(film.CUTS[n] * 24) for n in shots), flush=True)
