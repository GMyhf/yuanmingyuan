"""V14–V18 发布件：校验成片，生成预览图、校验摘要和 SHA256SUMS。不提交、不推送、不发布。
uv run --no-project --with pillow python tools/v140_release.py [V14.0|V14.1|V14.2|V15.0|V15.2|V16.0|V17.0|V17.1|V17.2|V17.3|V17.4|V17.5|V17.6|V17.7|V17.8|V17.9|V18.0|V18.2]   在仓库根目录运行，缺省 V18.2"""
import hashlib, json, os, re, subprocess as sp, sys
from pathlib import Path
from PIL import Image

FILMS = {'V14.0': ('out/v140-1080-film-2', '072bc6a894d7a2a47c3c1183dffb67c26f5627508b249ccdaf90c2cf180f07c9'),     # 用户认可的第二版
         'V14.1': ('out/v141-1080-film-4', '696c0730c04fd5588b42e7424d508b5de9a38cb2877c0e33960a08c3604a27fd'),     # 第四版
         'V14.2': ('out/v142-1080-film', '562c165c933d6e9964a9888756a9f975aa763a1f93f2a36128324781afce75ca'),
         'V15.0': ('out/v150-1080-film', 'ee2121d3755d3c8ca9c69a6e9cf92ea1fbe0c93d3f1d0d2a4d8f5ad4c5c76885'),
         'V15.2': ('out/v152-1080-film', 'f2461f28acd51bfc9d4493235cc72abd4a617824107b65462ffcd616ad5671ca'),
         'V16.0': ('out/v160-film-3', '3b3711ad00dda92ca2f4c7544a06ff72baef0a41eb6d1e967d15f92ae2fc25b2'),
         'V17.0': ('out/v170-film-2', '59c52337ce7ff8e52d9096d80292347c93159ee660fda07db79a84476b5ea01d'),
         'V17.1': ('out/v171-film-3', 'c95b2e89bcf659973b476dfca8f7150fa18832e1b500791bdb1528d70eda939b'),
         'V17.2': ('out/v172-film-1', '730370f044ee01a1ac5acbdea60b2916e4b3158a82e34214a0b33a14985bfe83'),
         'V17.3': ('out/v173-film-1', '875f399823833b55385f3740b017dbdd147b6b87b73abd032555268f2a5ccd51'),
         'V17.4': ('out/v174-film-1', '0231c8f6d535f122d90045fb3f67a90f2228f5dd3f48072e41535ebadbd58426'),
         'V17.5': ('out/v175-film-2', 'bf3c430407eb59c4781fba5ffc5d60372cc6c4521a8cd257605485161de3de32'),
         'V17.6': ('out/v176-film-1', '966ff0ef424acb47bcfcd8e0d27f0ce0c9a1709bb842f1361500eefbfaac5423'),
         'V17.7': ('out/v177-film-1', '5a62977976f1c61a61f24c5b69c769144388135235891024c168a36cc79f76f2'),
         'V17.8': ('out/v178-film-3', '2e33a10f7b0fdc5af22a79e1f660f31d612e677df9af2d12a56c85b27d06e075'),
         'V17.9': ('out/v179-film-1', 'ac38ce00f5e72de29b5639f3c6a02713bbe368f804c75b22f7026249089cf4af'),
         'V18.0': ('out/v180-film-1', '445a01063c204bd31bff5c8f82d07f0e6c1cf96ea87d78d9c46b3f07bc7eb85a'),
         'V18.2': ('out/v182-film-2', '83a345381b8366aff226d5de6cd4a6c0df186c7abfe541109cfb2b945ac761f6')}
VER = sys.argv[1] if len(sys.argv) > 1 else 'V18.2'
TAG = VER.lower().replace('.', '')
SRC, SHA = Path(FILMS[VER][0]), FILMS[VER][1]
FRAMES = {'V16.0': 3150, 'V17.0': 3150, 'V17.1': 3150, 'V17.2': 3150, 'V17.3': 3150, 'V17.4': 3150, 'V17.5': 3150, 'V17.6': 3150, 'V17.7': 3150, 'V17.8': 3150, 'V17.9': 3150, 'V18.0': 3150, 'V18.2': 3150}.get(VER, 3180)      # V16.0 起剪短
OUT = Path(f'out/{TAG}-release')
sha = lambda p: hashlib.sha256(Path(p).read_bytes()).hexdigest()


def main():
    OUT.mkdir(exist_ok=True)
    film = OUT / f'yuanmingyuan-{TAG}-1080p.mp4'
    if not film.exists():
        os.link(SRC / f'{TAG}-1080p.mp4', film)
    assert sha(film) == SHA
    sp.run(['ffmpeg', '-nostdin', '-v', 'error', '-xerror', '-i', str(film), '-f', 'null', '-'], check=True)
    info = json.loads(sp.check_output(['ffprobe', '-v', 'error', '-show_streams', '-show_format', '-of', 'json', str(film)]))
    v, a = info['streams']
    assert (v['width'], v['height'], int(v['nb_frames']), v['r_frame_rate']) == (1920, 804, FRAMES, '24/1')
    assert float(info['format']['duration']) == FRAMES / 24 and a['codec_name'] == 'aac'
    heard = sp.run(['ffmpeg', '-nostdin', '-hide_banner', '-nostats', '-i', str(film), '-vn', '-af', 'ebur128=peak=true:framelog=quiet', '-f', 'null', '-'], capture_output=True, text=True, check=True).stderr
    lufs, peak = (float(re.findall(k + r':\s+(-?[\d.]+) ', heard)[-1]) for k in ('I', 'Peak'))
    poster = Image.new('RGB', (4 * 480, 6 * 201))
    for i in range(24):
        poster.paste(Image.open(SRC / f'{i + 1:02}.jpg').resize((480, 201), Image.Resampling.LANCZOS), (i % 4 * 480, i // 4 * 201))
    poster.save(OUT / f'yuanmingyuan-{TAG}.jpg', quality=92)
    shots = json.loads((SRC / 'validation.json').read_text())['shots']
    (OUT / f'{VER}-validation.json').write_text(json.dumps(dict(
        version=VER, file=film.name, bytes=film.stat().st_size, sha256=SHA, width=1920, height=804, fps=24, frames=FRAMES, duration_seconds=FRAMES / 24,
        audio='AAC 48 kHz 立体声，实录环境声混音，无解说', loudness_lufs=lufs, peak_dbfs=peak, full_decode_passed=True,
        duplicate_frames=sum(s['duplicate'] for s in shots.values()), shots=shots,
        scope='数字推演复原与艺术处理，不是实测复原。'), ensure_ascii=False, indent=1) + '\n')
    files = [film, OUT / f'yuanmingyuan-{TAG}.jpg', OUT / f'{VER}-validation.json']
    (OUT / 'SHA256SUMS.txt').write_text(''.join(f'{sha(p)}  {p.name}\n' for p in files))
    print((OUT / 'SHA256SUMS.txt').read_text())


if __name__ == '__main__':
    main()
