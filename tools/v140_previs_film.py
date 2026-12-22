"""V14 动态预演合成与检查，在 Mac Studio 运行：八个单镜和一条连播，2.39:1、24 fps，附遗址补模前后对照。
uv run --no-project --with pillow --with numpy python <代码目录>/v140_previs_film.py <预演目录> <遗址新帧> <遗址旧帧> <film9 正面 0240.png> <输出目录>"""
import html, json, subprocess as sp, sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import numpy as np
from PIL import Image
sys.path.insert(0, str(Path(__file__).resolve().parent))
from v140_review import finish

FRAMES = {6: 144, 15: 144, 16: 120, 18: 96, 20: 144, 21: 120, 22: 144, 23: 192}
NOTES = json.loads((Path(__file__).resolve().parent / 'v140_test_notes.json').read_text())
MOVES = {6: '船上视角横移，雾后日光渐起', 15: '横移，浮尘飘动', 16: '焦点从远处诗行拉到笔尖', 18: '归鸟振翅掠过亭角', 20: '亭内点灯，水面微动（第二盏被挡，画面只见一盏）',
         21: '灯笼由远及近点亮，两人走入廊中', 22: '船灯缓缓远去', 23: '低空后退，灯火渐熄'}
ENC = ['-c:v', 'libx264', '-preset', 'slow', '-crf', '17', '-pix_fmt', 'yuv420p', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709', '-movflags', '+faststart']


def shot(n, src, out):
    mp4 = out / f'{n:02}.mp4'
    p = sp.Popen(['ffmpeg', '-nostdin', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', '960x402', '-r', '24', '-i', '-', *ENC, str(mp4)], stdin=sp.PIPE)
    small, light = [], []
    for f in range(FRAMES[n]):
        im = Image.open(src / f'{n:02}' / f'{f:04}.png').convert('RGB')
        assert im.size == (960, 540)
        light.append(float(np.asarray(im, 'f4').mean()))
        small.append(np.asarray(im.resize((240, 135), Image.Resampling.BOX), 'f4'))
        p.stdin.write(finish(im, n * 1000 + f, NOTES[str(n)]['shift']).tobytes())
        if f == FRAMES[n] * 2 // 3:
            finish(im, n, NOTES[str(n)]['shift']).save(out / f'{n:02}.jpg', quality=90)
    p.stdin.close()
    assert p.wait() == 0
    step = np.array([abs(b - a).mean() for a, b in zip(small, small[1:])])
    jump = np.abs(np.diff(light, 2))                     # 二阶差：去掉渐变，只留闪烁
    return n, dict(frames=len(light), duplicate=int((step < 1e-4).sum()), step_median=round(float(np.median(step)), 3), step_max=round(float(step.max()), 3),
                   flicker_max=round(float(jump.max()), 3), at=int(jump.argmax()) + 1)


def main():
    src, new, old, front, out = map(Path, sys.argv[1:6])
    src = src / 'frames'
    out.mkdir(parents=True, exist_ok=True)
    with ThreadPoolExecutor(4) as pool:
        report = dict(pool.map(lambda n: shot(n, src, out), FRAMES))
    (out / 'list.txt').write_text(''.join(f"file '{n:02}.mp4'\n" for n in FRAMES))
    reel = out / 'v140-previs-960.mp4'
    sp.run(['ffmpeg', '-nostdin', '-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', str(out / 'list.txt'), '-c', 'copy', '-movflags', '+faststart', str(reel)], check=True)
    sp.run(['ffmpeg', '-nostdin', '-v', 'error', '-xerror', '-i', str(reel), '-f', 'null', '-'], check=True)
    info = json.loads(sp.check_output(['ffprobe', '-v', 'error', '-count_frames', '-select_streams', 'v', '-show_entries', 'stream=nb_read_frames,width,height,r_frame_rate,duration', '-of', 'json', str(reel)]))['streams'][0]
    assert int(info['nb_read_frames']) == sum(FRAMES.values()), info
    cards = ''.join(f'<article><video src="{n:02}.mp4" poster="{n:02}.jpg" controls loop muted playsinline preload="none"></video><h2><b>{n}</b> {html.escape(NOTES[str(n)]["title"])}</h2><p>{MOVES[n]}，{FRAMES[n] // 24} 秒</p></article>' for n in FRAMES)
    ruins = ''
    for n, name in ((1, '残柱薄雪'), (2, '石券残雕近景'), (3, '与完整门冠同机位'), (24, '回到残柱')):
        for tag, folder in (('old', old), ('new', new)):
            finish(Image.open(folder / f'{n:02}.png').convert('RGB'), n, {1: .5, 2: .3, 3: .75, 24: .55}[n]).save(out / f'ruin-{n:02}-{tag}.jpg', quality=93)
        ruins += f'<article><img src="ruin-{n:02}-old.jpg"><p>补模前</p></article><article><a href="ruin-{n:02}-new.jpg"><img src="ruin-{n:02}-new.jpg"></a><h2><b>{n}</b> {name} · 补模后</h2></article>'
    b = finish(Image.open(front).convert('RGB').resize((1920, 1080), Image.Resampling.LANCZOS), 3, .75)
    b.save(out / 'front.jpg', quality=93)
    Image.blend(Image.open(out / 'ruin-03-new.jpg'), b, .5).save(out / 'mix.jpg', quality=92)
    (out / 'index.html').write_text(f'''<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>V14 动态预演与遗址补模</title>
<style>body{{margin:0;background:#121212;color:#d8d4cc;font:15px/1.6 system-ui}}main{{max-width:1500px;margin:auto;padding:28px 20px;display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,600px),1fr));gap:24px 20px}}header,.wide{{grid-column:1/-1}}h1{{font-size:24px;margin:0}}video,img{{width:100%;display:block}}h2{{font-size:16px;margin:8px 0 0}}h2 b{{color:#e0a458}}p{{margin:0;color:#a5a099}}.mix{{position:relative}}#top{{position:absolute;inset:0;opacity:.5}}label{{display:flex;gap:10px}}input{{flex:1}}</style>
<main><header><h1>八镜动态预演</h1><p>960 宽、低采样、无声，只看节奏与运动；噪点和细节不代表成片。</p></header><div class="wide"><video src="{reel.name}" controls playsinline></video><p>连播，{sum(FRAMES.values()) / 24:.0f} 秒</p></div>{cards}
<header><h1>遗址补模</h1><p>石件轮廓与风化取自 PR #2 的雕刻模型；残块散布、枯草和薄雪是示意，不是现状测绘。</p></header>{ruins}
<div class="wide"><div class="mix"><img src="ruin-03-new.jpg"><img id="top" src="front.jpg"></div><label>残券 ↔ 完整门冠 <input type="range" value="50" oninput="document.getElementById('top').style.opacity=this.value/100"></label></div></main></html>''')
    (out / 'validation.json').write_text(json.dumps(dict(reel=info, shots=report), indent=1))
    print(info)
    for n, r in sorted(report.items()):
        print(n, r)


if __name__ == '__main__':
    main()
