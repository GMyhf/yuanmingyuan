"""V14 整片合成，在 Mac Studio 运行：24 镜连播、章节名、片尾说明、临时环境声，2.39:1、24 fps。
uv run --no-project --with pillow --with numpy python <代码>/v140_full_film.py <帧目录> <film9 帧目录> <输出目录> [宽]   宽 960 为预演，1920 为定剪"""
import html, json, os, subprocess as sp, sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from v140_review import finish
from v140_sound import AT, CUTS, TOTAL

NOTES = json.loads((HERE / 'v140_test_notes.json').read_text())
FILM9 = {7: 108, 8: 192, 9: 240}                 # tools/film9 帧段
SHIFT = {1: .362, 2: .3, 3: .75, 4: .55, 5: .9, 7: .5, 8: .5, 10: .45, 11: .7, 12: .85, 13: .5, 14: .45, 17: .6, 19: .68, 23: .6, 24: .6}
# 用户选的 B 档：第 5 镜提亮蒙薄雾，接上前后的晨雾；第 22 镜压成月夜，船灯不变
GRADE = {4: dict(ev=.70, tint=(1.05, 1, .93), sat=1.22, con=1.14), 5: dict(ev=.55, tint=(.99, 1, 1.05), sat=1.0, con=1.05),
         6: dict(ev=.70, tint=(1.05, 1, .92), sat=1.18, con=1.14), 10: dict(ev=.18, tint=(1.13, .99, .87), sat=1.06), 11: dict(ev=.10, tint=(1.10, .99, .89), sat=1.05), 12: dict(ev=.06, tint=(1.07, .995, .92), sat=1.05),
         13: dict(ev=.25, tint=(1.02, 1, .97), sat=1.08), 14: dict(ev=.15, tint=(1, 1, 1), sat=1.06),
         15: dict(ev=.15, tint=(1.05, 1, .93)), 17: dict(ev=.35, tint=(1.16, 1, .78), sat=1.28, con=1.18),
         18: dict(ev=.16, tint=(1.17, .99, .80), sat=1.25, con=1.12), 19: dict(ev=-.12, tint=(1.15, 1, .76), sat=1.25, con=1.20),
         20: dict(ev=-.12, tint=(.96, .97, 1.05), sat=1.06, con=1.14), 22: dict(ev=-1.0, tint=(.84, .96, 1.14), keep=True)}   # 4–20 盛夏晴天；V17.0 换材质后第 4、6、15 镜略提亮
CHAPTER = {4: '晨', 10: '正午', 13: '午后', 17: '落日', 20: '掌灯'}
NAME = {4: '舟离岸', 7: '卷叶与水线', 8: '逆光铜鹿', 9: '大水法正面', 13: '两人沿廊远去', 17: '方壶胜境落日'}
SHADE = (.28, .42)                               # 章节字下的暗：大片、贴字
FONT = '/System/Library/Fonts/Supplemental/Songti.ttc'
BLEND = 36                                       # 第 3 镜末：残券叠到完整门冠的帧数
HOLD = 18                                        # 第 4 镜头几帧：完整门冠先停住，看清了再化
MIST = 30                                        # 第 4 镜头：门冠再化入晨雾里的船
TILT = 66                                        # 第 3 镜末：取景窗随叠化上抬，露出完整门冠
DAWN = 26                                        # 第 23→24 镜叠化，切点前后各这么多帧
EASE, LONG = 150, 276                            # 第 24 镜：第 150 帧起放慢到停住，216 帧用成 276 帧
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


def text(im, rows, alpha, shade=None):
    """rows：(文字, 字号, x, y, 居中)。shade：字下垫一片柔和的暗（大片、贴字），亮背景上也读得清。"""
    if alpha <= 0:
        return im
    big = Image.new('L', (im.width * 2, im.height * 2))
    d = ImageDraw.Draw(big)
    for s, size, x, y, mid in rows:
        d.text((x * 2 * K, y * 2 * K), s, font=ImageFont.truetype(FONT, round(size * 2 * K)), fill=round(235 * alpha), anchor='mm' if mid else 'lm')
    mask = big.resize(im.size, Image.Resampling.LANCZOS)
    if shade and mask.getbbox():                 # 刚淡入时全透明，没有范围
        x0, y0, x1, y1 = mask.getbbox()
        gy, gx = np.mgrid[:im.height, :im.width].astype('f4')
        wide = np.exp(-((gx - (x0 + x1) / 2) / (130 * K)) ** 2 - ((gy - (y0 + y1) / 2) / (62 * K)) ** 2) * alpha
        near = np.clip(np.asarray(mask.filter(ImageFilter.GaussianBlur(3.5 * K)), 'f4') / 255 * 1.8, 0, 1)
        dark = (1 - shade[0] * wide) * (1 - shade[1] * near)
        im = Image.fromarray((np.asarray(im, 'f4') * dark[..., None] + .5).astype('u1'))
    return Image.composite(Image.new('RGB', im.size, (238, 232, 220)), im, mask)


def source(n, f, src, film9):
    if n in FILM9:                               # 正片按镜头分目录：第 8、9 镜的原帧号有重叠
        folder = film9 / f'{n:02}'
        path = (folder if folder.is_dir() else film9) / f'{FILM9[n] + f:04}.png'
    else:
        path = src / f'{n:02}' / f'{f:04}.png'
    im = Image.open(path).convert('RGB')
    return im if im.size in ((W, H), (W, CROP)) else im.resize((W, H), Image.Resampling.LANCZOS)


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


def tune(im, ev, tint, veil=0, mist=(0, 0, 0), keep=False, sat=1., con=1.):
    """线性光里调曝光和冷暖，高光软收；veil 蒙一层薄雾；keep 让灯和灯影不跟着变暗。"""
    a = np.asarray(im, 'f4') / 255
    lin = lambda v: np.where(v <= .04045, v / 12.92, ((v + .055) / 1.055) ** 2.4).astype('f4')
    x = lin(a)
    y = x * 2 ** ev * np.array(tint, 'f4')
    if con != 1:                                 # 反差以中灰为轴，再加饱和
        y = .18 * (np.maximum(y, 1e-6) / .18) ** con
    if sat != 1:
        g = (y @ np.array((.2126, .7152, .0722), 'f4'))[..., None]
        y = np.maximum(g + (y - g) * sat, 0)
    y = np.where(y > .5, .5 + .5 * np.tanh((y - .5) / .5), y)
    y = y * (1 - veil) + lin(np.array(mist, 'f4') / 255) * veil
    if keep:
        warm = np.clip((a[..., 0] - a[..., 2] - .02) / .16, 0, 1) + np.clip((a @ np.array((.2126, .7152, .0722), 'f4') - .62) / .2, 0, 1)
        m = Image.fromarray((np.clip(warm, 0, 1) * 255).astype('u1')).filter(ImageFilter.GaussianBlur(.4 * K))
        m = np.asarray(m, 'f4')[..., None] / 255
        y = y * (1 - m) + x * np.array((1, .93, .82), 'f4') * m
    y = np.where(y <= .0031308, y * 12.92, 1.055 * np.maximum(y, 1e-9) ** (1 / 2.4) - .055)
    return Image.fromarray((np.clip(y, 0, 1) * 255 + .5).astype('u1'))


def gold(im):
    """PR #11 的第 17 镜原色偏粉：亮处调成金色，接第 18、19 镜的夕照；暗部少动。"""
    a = (np.asarray(im, 'f4') / 255) ** 2.2
    luma = np.array((.2126, .7152, .0722), 'f4')
    a = a * (1 + np.clip((a @ luma)[..., None] / .35, 0, 1) * np.array((.08, -.04, -.34), 'f4'))
    y = (a @ luma)[..., None]
    b = np.clip(y + (a - y) * 1.25, 0, 1) ** (1 / 2.2)
    b = b + .03 * np.sin((b - .5) * 2 * np.pi) * np.clip((b - .16) / .08, 0, 1)
    return Image.fromarray((np.clip(b, 0, 1) * 255 + .5).astype('u1'))


def glow(im):
    """第 18 镜的天偏灰蓝，夹在两镜落日中间：越近天际越染金，冷灰的亮处才动，屋瓦和暗部照旧。"""
    a = np.asarray(im, 'f4') / 255
    y = np.linspace(0, 1, im.height, dtype='f4')[:, None]
    luma = a @ np.array((.2126, .7152, .0722), 'f4')
    cold = np.clip((a[..., 2] - a[..., 0] + .10) / .12, 0, 1) * np.clip((luma - .30) / .22, 0, 1)
    m = Image.fromarray((cold * 255).astype('u1')).filter(ImageFilter.GaussianBlur(1.2 * K))
    m = np.asarray(m, 'f4')[..., None] / 255 * (.45 + .55 * np.clip(y / .62, 0, 1))[..., None]
    b = a ** 2.2 * (1 + m * np.array((.46, -.03, -.46), 'f4'))
    return Image.fromarray((np.clip(b, 0, 1) ** (1 / 2.2) * 255 + .5).astype('u1'))


def drift(im, k):
    """按量得的运镜把一帧顺延 k 帧（第 24 镜往前，k<0），只在叠化里用；第 23 镜切点后的帧是实渲的。"""
    s, dx, dy = (1 + 5.9e-5 * -k, 0, -.01 * -k * W / 1920) if k < 0 else (1 + 9.1e-5 * k, .088 * k * W / 1920, 0)
    return im.transform(im.size, Image.Transform.AFFINE, (1 / s, 0, W / 2 - (W / 2 + dx) / s, 0, 1 / s, H / 2 - (H / 2 + dy) / s), Image.Resampling.BICUBIC)


def window(n, f=0, count=0):
    """裁切窗位置。第 9 镜随推近缓缓上移，门冠上方始终留天；第 3 镜末先移到同一位置。"""
    if n == 9:
        return .30 - .16 * f / (CUTS[9] * 24 - 1)
    if n == 3 and f > count - TILT:
        return SHIFT[3] + (window(9, BLEND) - SHIFT[3]) * smooth(count - TILT, count - 1, f)
    return SHIFT.get(n, NOTES.get(str(n), {}).get('shift', .5))


def raw(n, f, count, src, film9):
    """一镜的源画面；f 可越过首尾，叠化用。"""
    if n == 20:
        return steady(n, f, count, src, film9)
    if n == 24:
        if f < 0:
            return drift(source(n, 0, src, film9), f)
        g = f if f <= EASE else EASE + (f - EASE) - (f - EASE) ** 2 / (2 * (LONG - 1 - EASE))
        i, k = int(g), g % 1
        im = source(n, i, src, film9)
        return Image.blend(im, source(n, i + 1, src, film9), k) if k else im
    im = source(n, f, src, film9)
    if im.height == CROP:                        # 合作者交来的成品：已取景、调色
        return gold(im) if n == 17 else im
    if n == 18:
        im = glow(im)
    if n in GRADE:
        im = tune(im, **GRADE[n])
    if n == 3 and f >= count - BLEND:            # 残券 → 完整门冠，两者同机位
        im = Image.blend(im, source(9, f - (count - BLEND), src, film9), smooth(0, BLEND - 1, f - (count - BLEND)))
    return im


def plate(n, f, count, src, film9):
    """定稿画面（未加字）：各镜先做完 finish 再叠化，裁切各随本镜。"""
    im = finish(raw(n, f, count, src, film9), n * 1000 + f, window(n, f, count))
    last = round(CUTS[23] * 24)
    if n == 4 and f < HOLD + MIST:               # 门冠化入晨雾，不再硬切
        im = Image.blend(finish(source(9, BLEND + f, src, film9), 9500 + f, window(9, BLEND + f)), im, smooth(-1, MIST, f - HOLD))
    if n == 23 and f >= count - DAWN:
        g = f - count
        im = Image.blend(im, finish(raw(24, g, LONG, src, film9), 24500 + g, SHIFT[24]), smooth(-DAWN - 1, DAWN, g))
    if n == 24 and f < DAWN:
        im = Image.blend(finish(raw(23, last + f, last, src, film9), 23500 + f, window(23)), im, smooth(-DAWN - 1, DAWN, f))
    return im


def picture(n, f, count, src, film9):
    im = plate(n, f, count, src, film9)
    light = float(np.asarray(im, 'f4').mean())
    small = np.asarray(im.resize((240, 100), Image.Resampling.BOX), 'f4')
    t = f / 24
    if n in CHAPTER:
        late = .5 + HOLD / 24 if n == 4 else 0               # 第 4 镜等叠化过半再出字
        im = text(im, [(CHAPTER[n], 21, 54, CROP / K - 46, False)], smooth(.7, 1.5, t - late) * (1 - smooth(3.0, 3.8, t - late)), {4: None, 10: (.50, .85), 17: (.10, .80)}.get(n, SHADE))      # 第 17 镜字旁是落日的光带，大片压暗会发灰
    if n == 24:                                  # 11.5 秒：叠化 1 秒，看残柱，压暗出字，字全亮约 4 秒，留半秒黑
        dim = smooth(3.8, 5.4, t)
        im = Image.blend(im, Image.new('RGB', im.size, (6, 7, 9)), .72 * dim)
        im = text(im, [('圆明园', 40, 480, 168, True), ('建筑与园景为数字推演复原', 14, 480, 226, True),
                       ('雾、薄雪、灯火、飞鸟、遗址散石及人物衣冠、动作为艺术处理', 14, 480, 250, True)], smooth(4.5, 5.6, t))
        im = Image.blend(im, Image.new('RGB', im.size), smooth(9.7, 10.95, t))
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
