"""V14.0 对照页：左为 V13.62 成片同景，右为新机位。
uv run --no-project --with pillow --with numpy python tools/v140_review.py <4K 帧目录> <V13.62 1080p.mp4> <输出目录>
调色只做片基感：轻微光晕与颗粒，2.39:1 画幅；原始 4K 帧不改。"""
import hashlib, json, subprocess as sp, sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter

SHOTS = [(16, 62, '舟行福海', {154: '晨光金雾', 155: '日出前青灰雾'}),
         (13, 36, '穿廊', {150: '西南斜阳', 151: '廊端逆光'}),
         (5, 79, '方壶胜境', {100: '落日', 101: '暮色'})]


def finish(im, seed, shift=.5):
    """shift 为裁切窗位置：0 贴顶，.5 居中，1 贴底。"""
    small = im.resize((im.width // 4, im.height // 4), Image.Resampling.BOX)
    a = np.asarray(small, 'f4') / 255
    glow = Image.fromarray((np.clip(a - .72, 0, 1) / .28 * 255).astype('u1')).filter(ImageFilter.GaussianBlur(im.width / 200))
    glow = np.asarray(glow.resize(im.size, Image.Resampling.BICUBIC), 'f4') / 255
    x = np.asarray(im, 'f4') / 255
    x = 1 - (1 - x) * (1 - glow * np.array([.10, .07, .045], 'f4'))
    g = np.random.default_rng(seed).normal(size=(im.height // 2, im.width // 2)).astype('f4')
    g = np.asarray(Image.fromarray(g).resize(im.size, Image.Resampling.BICUBIC))
    luma = x.mean(2, keepdims=True)
    x += g[..., None] * .012 * (1 - abs(luma * 2 - 1) * .6)
    im = Image.fromarray((np.clip(x, 0, 1) * 255 + .5).astype('u1'))
    h = round(im.width / 2.39 / 2) * 2
    top = int((im.height - h) * shift)
    return im.crop((0, top, im.width, top + h))


def main():
    frames, film, out = map(Path, sys.argv[1:4])
    out.mkdir(parents=True, exist_ok=True)
    rows, checks = [], {}
    for shot, t, title, looks in SHOTS:
        old = out / f'{shot}-old.jpg'
        sp.run(['ffmpeg', '-v', 'error', '-y', '-ss', str(t), '-i', str(film), '-frames:v', '1', '-q:v', '2', str(old)], check=True)
        cells = f'<figure><img src="{old.name}"><figcaption>V13.62 现版</figcaption></figure>'
        for f, name in looks.items():
            src = frames / str(shot) / f'{f:04}.png'
            with Image.open(src) as im:
                im.load()
                assert im.size == (3840, 2160), src
                graded = finish(im.convert('RGB'), f)
            checks[f'{shot}/{f:04}.png'] = hashlib.sha256(src.read_bytes()).hexdigest()
            graded.save(out / f'{shot}-{f}-4k.jpg', quality=95, subsampling=0)
            graded.resize((1920, round(1920 * graded.height / graded.width)), Image.Resampling.LANCZOS).save(out / f'{shot}-{f}.jpg', quality=92)
            cells += f'<figure><a href="{shot}-{f}-4k.jpg"><img src="{shot}-{f}.jpg"></a><figcaption>{name}</figcaption></figure>'
        rows.append(f'<h2>{title}</h2><section>{cells}</section>')
    (out / 'checks.json').write_text(json.dumps(checks, indent=2))
    (out / 'index.html').write_text('<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>V14.0 电影感静帧</title><style>body{background:#12110f;color:#e9e0cf;font:16px/1.6 system-ui;margin:3vw}section{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,520px),1fr));gap:16px}figure{margin:0}img{width:100%;display:block}figcaption{color:#b3a890}</style><h1>V14.0 电影感静帧</h1><p>雾、灯火与机位为艺术处理。点图看 4K。</p>' + ''.join(rows) + '</html>')


if __name__ == '__main__':
    main()
