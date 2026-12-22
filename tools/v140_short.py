"""V14 单镜短样：与整片同一套调色、裁切和字幕，配实录混音的对应段落。在 Mac Studio 运行。
uv run --no-project --with pillow --with numpy python <代码>/v140_short.py <帧目录> <film9 帧目录> <混音.wav> <输出目录> <镜...>"""
import json, subprocess as sp, sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from PIL import Image
sys.argv[4:4] = ['1920']                         # v140_full_film 从第 4 个参数读宽
import v140_full_film as film
from v140_sound import AT, CUTS


def main():
    src, film9, mix = map(Path, sys.argv[1:4])
    out, shots = Path(sys.argv[5]), [int(n) for n in sys.argv[6:]]
    (out / 'check').mkdir(parents=True, exist_ok=True)
    with ThreadPoolExecutor(3) as pool:
        report = dict(pool.map(lambda n: film.shot(n, src, film9, out), shots))
    rows = []
    for n in shots:
        d, name = CUTS[n], out / f'v140-shot{n:02}.mp4'
        sp.run(['ffmpeg', '-nostdin', '-v', 'error', '-y', '-i', str(out / f'{n:02}.mp4'), '-ss', str(AT[n][0]), '-t', str(d), '-i', str(mix), '-map', '0:v', '-map', '1:a', '-c:v', 'copy',
                '-af', f'afade=t=in:d=0.15,afade=t=out:st={d - .25}:d=0.25', '-c:a', 'aac', '-b:a', '256k', '-movflags', '+faststart', str(name)], check=True)
        sp.run(['ffmpeg', '-nostdin', '-v', 'error', '-xerror', '-i', str(name), '-f', 'null', '-'], check=True)
        got = int(sp.check_output(['ffprobe', '-v', 'error', '-count_frames', '-select_streams', 'v', '-show_entries', 'stream=nb_read_frames', '-of', 'csv=p=0', str(name)]).decode().strip().strip(','))
        assert got == round(d * 24), (n, got)
        rows.append([Image.open(out / 'check' / f'{n:02}-{k}.jpg') for k in range(4)])
        print(n, got, report[n], flush=True)
    sheet = Image.new('RGB', (1600, 168 * len(rows)))
    for i, row in enumerate(rows):
        for k, im in enumerate(row):
            sheet.paste(im, (400 * k, 168 * i))
    sheet.save(out / 'check' / 'sheet.jpg', quality=88)
    (out / 'validation.json').write_text(json.dumps(report, indent=1))


if __name__ == '__main__':
    main()
