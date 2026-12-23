"""V14 整片合成，在 Mac Studio 运行：24 镜连播、章节名、片尾说明、临时环境声，2.39:1、24 fps。
uv run --no-project --with pillow --with numpy python <代码>/v140_full_film.py <帧目录> <film9 帧目录> <输出目录> [宽]   宽 960 为预演，1920 为定剪"""
import html, json, os, subprocess as sp, sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFont
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from v140_review import finish
from v140_sound import AT, CUTS, TOTAL

NOTES = json.loads((HERE / 'v140_test_notes.json').read_text())
FILM9 = {7: 108, 8: 192, 9: 240}                 # tools/film9 帧段
SHIFT = {1: .5, 2: .3, 3: .75, 4: .55, 5: .9, 7: .5, 8: .5, 9: .75, 10: .45, 11: .7, 12: .85, 13: .5, 14: .45, 17: .6, 19: .68, 24: .6}
CHAPTER = {4: '晨', 10: '正午', 13: '午后', 17: '落日', 20: '掌灯'}
NAME = {4: '舟离岸', 7: '卷叶与水线', 8: '逆光铜鹿', 9: '大水法正面', 13: '两人沿廊远去', 17: '方壶胜境落日'}
FONT = '/System/Library/Fonts/Supplemental/Songti.ttc'
BLEND = 36
W = int(sys.argv[4]) if len(sys.argv) > 4 else 960
H, K = W * 9 // 16, W / 960
CROP = round(W / 2.39 / 2) * 2
TAG = os.environ.get('V140_TAG', 'V14')         # 版本名，如 V14.1
KIND, STEM = ('1080p 定剪', '1080p') if W == 1920 else ('完整低清预演', 'full-previs')
STEM = (TAG if TAG != 'V14' else 'V140').lower().replace('.', '') + '-' + STEM
ENC = ['-c:v', 'libx264', '-preset', 'slow', '-crf', '18', '-pix_fmt', 'yuv420p', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709']


def smooth(a, b, x):
    x = min(1, max(0, (x - a) / (b - a)))
    return x * x * (3 - 2 * x)


def text(im, rows, alpha):
    """rows：(文字, 字号, x, y, 居中)。"""
    if alpha <= 0:
        return im
    big = Image.new('L', (im.width * 2, im.height * 2))
    d = ImageDraw.Draw(big)
    for s, size, x, y, mid in rows:
        d.text((x * 2 * K, y * 2 * K), s, font=ImageFont.truetype(FONT, round(size * 2 * K)), fill=round(235 * alpha), anchor='mm' if mid else 'lm')
    return Image.composite(Image.new('RGB', im.size, (238, 232, 220)), im, big.resize(im.size, Image.Resampling.LANCZOS))


def source(n, f, src, film9):
    if n in FILM9:                               # 正片按镜头分目录：第 8、9 镜的原帧号有重叠
        folder = film9 / f'{n:02}'
        path = (folder if folder.is_dir() else film9) / f'{FILM9[n] + f:04}.png'
    else:
        path = src / f'{n:02}' / f'{f:04}.png'
    im = Image.open(path).convert('RGB')
    return im if im.size == (W, H) else im.resize((W, H), Image.Resampling.LANCZOS)


def steady(n, f, count, src, film9):
    """第 20 镜机位不动：岸线以上按时间加权平均，去掉檐下灯光的采样闪动；水面照旧。"""
    back, w = 6, W / 1920
    total = weight = 0
    for g in range(max(0, f - back), min(count, f + back + 1)):
        k = np.exp(-((g - f) / 3.2) ** 2)
        total, weight = total + k * np.asarray(source(n, g, src, film9), 'f4'), weight + k
    now = np.asarray(source(n, f, src, film9), 'f4')
    y = np.arange(H)[:, None, None] / w
    land = np.clip((768 - y) / 36, 0, 1)         # 台基下沿约在第 768 行（1080p）
    return Image.fromarray((total / weight * land + now * (1 - land) + .5).clip(0, 255).astype('u1'))


def picture(n, f, count, src, film9):
    im = (steady if n == 20 else lambda n, f, count, *a: source(n, f, *a))(n, f, count, src, film9)
    if n == 3 and f >= count - BLEND:            # 残券 → 完整门冠，两者同机位
        im = Image.blend(im, source(9, f - (count - BLEND), src, film9), smooth(0, BLEND - 6, f - (count - BLEND)))
    light = float(np.asarray(im, 'f4').mean())
    small = np.asarray(im.resize((240, 135), Image.Resampling.BOX), 'f4')
    im = finish(im, n * 1000 + f, SHIFT.get(n, NOTES.get(str(n), {}).get('shift', .5)))
    t = f / 24
    if n in CHAPTER:
        im = text(im, [(CHAPTER[n], 21, 54, CROP / K - 46, False)], smooth(.7, 1.5, t) * (1 - smooth(3.0, 3.8, t)))
    if n == 24:
        dim = smooth(3.6, 5.4, t)
        im = Image.blend(im, Image.new('RGB', im.size, (6, 7, 9)), .72 * dim)
        im = text(im, [('圆明园', 40, 480, 168, True), ('建筑与园景为数字推演复原', 14, 480, 226, True),
                       ('雾、薄雪、灯火、飞鸟、遗址散石及人物衣冠为艺术处理', 14, 480, 250, True)], smooth(4.4, 5.6, t))
        im = Image.blend(im, Image.new('RGB', im.size), smooth(7.8, 8.9, t))
    if n == 1:
        im = Image.blend(Image.new('RGB', im.size), im, smooth(0, 1.2, t))
    return im, light, small


def shot(n, src, film9, out):
    count = round(CUTS[n] * 24)
    p = sp.Popen(['ffmpeg', '-nostdin', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{CROP}', '-r', '24', '-i', '-', *ENC, str(out / f'{n:02}.mp4')], stdin=sp.PIPE)
    light, step, last = [], [], None
    for f in range(count):
        im, value, small = picture(n, f, count, src, film9)
        p.stdin.write(im.tobytes())
        light.append(value)
        if last is not None:
            step.append(float(abs(small - last).mean()))
        last = small
        if f == count * 55 // 100:
            im.resize((960, round(960 * CROP / W)), Image.Resampling.LANCZOS).save(out / f'{n:02}.jpg', quality=90)
        for k in range(4):
            if f == (count - 1) * k // 3:
                im.resize((400, 168), Image.Resampling.LANCZOS).save(out / 'check' / f'{n:02}-{k}.jpg', quality=88)
    p.stdin.close()
    assert p.wait() == 0
    jump = np.abs(np.diff(light, 2))
    return n, dict(frames=count, duplicate=sum(s < 1e-4 for s in step), step_median=round(float(np.median(step)), 3), step_max=round(max(step), 3), step_at=int(np.argmax(step)) + 1,
                   flicker_max=round(float(jump.max()), 3), at=int(jump.argmax()) + 1)


def main():
    src, film9, out = map(Path, sys.argv[1:4])
    (out / 'check').mkdir(parents=True, exist_ok=True)
    with ThreadPoolExecutor(8 if W < 1900 else 5) as pool:
        report = dict(pool.map(lambda n: shot(n, src, film9, out), CUTS))
    (out / 'list.txt').write_text(''.join(f"file '{n:02}.mp4'\n" for n in CUTS))
    sound, reel = out / 'ambience-temp.wav', out / f'{STEM}.mp4'
    mixed = os.environ.get('V140_MIX')           # v140_mix 的实录混音，响度已定，不再处理
    if mixed:
        sound = Path(mixed)
    else:
        sp.run([sys.executable, str(HERE / 'v140_sound.py'), str(sound)], check=True)
    sp.run(['ffmpeg', '-nostdin', '-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', str(out / 'list.txt'), '-i', str(sound), '-map', '0:v', '-map', '1:a', '-c:v', 'copy',
            *([] if mixed else ['-af', 'loudnorm=I=-23:TP=-3:LRA=14']), '-ar', '48000', '-c:a', 'aac', '-b:a', '256k' if mixed else '192k', '-shortest', '-movflags', '+faststart', str(reel)], check=True)
    sp.run(['ffmpeg', '-nostdin', '-v', 'error', '-xerror', '-i', str(reel), '-f', 'null', '-'], check=True)
    info = json.loads(sp.check_output(['ffprobe', '-v', 'error', '-count_frames', '-show_entries', 'stream=codec_type,nb_read_frames,width,height,r_frame_rate,duration', '-of', 'json', str(reel)]))['streams']
    video = next(s for s in info if s['codec_type'] == 'video')
    assert int(video['nb_read_frames']) == round(TOTAL * 24), info
    c = 4
    sheet = Image.new('RGB', (c * 400, len(CUTS) * 168))
    for i, n in enumerate(CUTS):
        for k in range(4):
            sheet.paste(Image.open(out / 'check' / f'{n:02}-{k}.jpg'), (k * 400, i * 168))
    for q in range(3):
        sheet.crop((0, q * 8 * 168, c * 400, (q + 1) * 8 * 168)).save(out / 'check' / f'sheet{q}.jpg', quality=86)
    clock = lambda t: f'{int(t // 60)}:{t % 60:04.1f}'
    cards = ''.join(f'<a href="#" data-t="{AT[n][0]}"><img src="{n:02}.jpg" loading="lazy" alt=""><b>{n}</b> {html.escape(NOTES.get(str(n), {}).get("title") or NAME[n])}<small>{clock(AT[n][0])} · {CUTS[n]:g} 秒</small></a>' for n in CUTS)
    (out / 'index.html').write_text(f'''<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>{TAG} {KIND}</title>
<style>body{{margin:0;background:#121212;color:#d8d4cc;font:15px/1.6 system-ui}}main{{max-width:1280px;margin:auto;padding:24px 20px}}video{{width:100%;display:block;position:sticky;top:0;z-index:1;background:#000}}h1{{font-size:24px;margin:0 0 4px}}p{{margin:0 0 14px;color:#a5a099}}nav{{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:16px;margin-top:20px}}a{{color:inherit;text-decoration:none}}a:focus-visible{{outline:2px solid #e0a458}}img{{width:100%;display:block;margin-bottom:4px}}b{{color:#e0a458}}small{{display:block;color:#a5a099}}</style>
<main><h1>{TAG} {KIND}</h1><p>24 镜，{TOTAL:g} 秒，{W} 宽。{"环境声为实录混音，属氛围设计。" if mixed else "环境声为临时合成，只供定剪参考。"}点缩略图可跳到该镜。</p><video src="{reel.name}" controls playsinline preload="metadata"></video><nav>{cards}</nav></main>
<script>const v=document.querySelector('video');document.querySelectorAll('nav a').forEach(a=>a.onclick=e=>{{e.preventDefault();v.currentTime=+a.dataset.t;v.play()}})</script></html>''')
    (out / 'validation.json').write_text(json.dumps(dict(streams=info, shots=report), indent=1))
    print(info)
    for n, r in sorted(report.items()):
        print(n, r)


if __name__ == '__main__':
    main()
