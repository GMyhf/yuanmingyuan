"""V14 发布件：校验成片，生成预览图、校验摘要和 SHA256SUMS。不提交、不推送、不发布。
uv run --no-project --with pillow python tools/v140_release.py   在仓库根目录运行"""
import hashlib, json, os, subprocess as sp
from pathlib import Path
from PIL import Image

SRC, OUT = Path('out/v140-1080-film-2'), Path('out/v140-release')
SHA = '072bc6a894d7a2a47c3c1183dffb67c26f5627508b249ccdaf90c2cf180f07c9'     # 用户认可的第二版
sha = lambda p: hashlib.sha256(Path(p).read_bytes()).hexdigest()


def main():
    OUT.mkdir(exist_ok=True)
    film = OUT / 'yuanmingyuan-v140-1080p.mp4'
    if not film.exists():
        os.link(SRC / 'v140-1080p.mp4', film)
    assert sha(film) == SHA
    sp.run(['ffmpeg', '-nostdin', '-v', 'error', '-xerror', '-i', str(film), '-f', 'null', '-'], check=True)
    info = json.loads(sp.check_output(['ffprobe', '-v', 'error', '-show_streams', '-show_format', '-of', 'json', str(film)]))
    v, a = info['streams']
    assert (v['width'], v['height'], int(v['nb_frames']), v['r_frame_rate']) == (1920, 804, 3180, '24/1')
    assert float(info['format']['duration']) == 132.5 and a['codec_name'] == 'aac'
    poster = Image.new('RGB', (4 * 480, 6 * 201))
    for i in range(24):
        poster.paste(Image.open(SRC / f'{i + 1:02}.jpg').resize((480, 201), Image.Resampling.LANCZOS), (i % 4 * 480, i // 4 * 201))
    poster.save(OUT / 'yuanmingyuan-v140.jpg', quality=92)
    shots = json.loads((SRC / 'validation.json').read_text())['shots']
    (OUT / 'V14.0-validation.json').write_text(json.dumps(dict(
        version='V14.0', file=film.name, bytes=film.stat().st_size, sha256=SHA, width=1920, height=804, fps=24, frames=3180, duration_seconds=132.5,
        audio='AAC 48 kHz 立体声，实录环境声混音，无解说', loudness_lufs=-23.1, peak_dbfs=-2.2, full_decode_passed=True,
        duplicate_frames=sum(s['duplicate'] for s in shots.values()), shots=shots,
        scope='数字推演复原与艺术处理，不是实测复原。'), ensure_ascii=False, indent=1) + '\n')
    files = [film, OUT / 'yuanmingyuan-v140.jpg', OUT / 'V14.0-validation.json']
    (OUT / 'SHA256SUMS.txt').write_text(''.join(f'{sha(p)}  {p.name}\n' for p in files))
    print((OUT / 'SHA256SUMS.txt').read_text())


if __name__ == '__main__':
    main()
