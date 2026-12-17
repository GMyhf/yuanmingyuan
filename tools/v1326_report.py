"""V13.26 成片报告：与 V8.3 正片同帧对照表/图 + index.html（含成片与校验链接）。"""
from pathlib import Path
from PIL import Image
import hashlib, json
r=Path('out/v1326')
PAIRS=[('8','0118','out/v83-film/3840/8'),('17','126','out/v83-film/3840/17'),('13','105','out/v83-film/3840/13'),
       ('16','54','out/v83-film/3840/16'),('5','105','out/v83-film/3840/5'),('4','105','out/v4/3840/4'),
       ('11','105','out/v4/3840/11'),('91','105','out/v5-film/3840/91'),('92','36','out/v5-film/3840/92')]
sw,sh=480,270
sheet=Image.new('RGB',(2*sw,len(PAIRS)*sh),'#183529')
rows=[]
for k,(s,f,bdir) in enumerate(PAIRS):
    fn=f'{int(f):04d}.png'
    old=Path(bdir)/fn; new=r/'3840'/s/fn
    sheet.paste(Image.open(old).convert('RGB').resize((sw,sh),Image.Resampling.LANCZOS),(0,k*sh))
    sheet.paste(Image.open(new).convert('RGB').resize((sw,sh),Image.Resampling.LANCZOS),(sw,k*sh))
    rows.append(dict(shot=s,frame=f,baseline=str(old)))
sheet.save(r/'compare.jpg',quality=88)
val=json.loads((r/'validation.json').read_text())
mp4=r/'yuanmingyuan-v1326-4k.mp4'
html=f"""<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>V13.26 正片（六轮推广成果）</title>
<style>body{{background:#f4f0e4;color:#183e38;font:16px/1.7 system-ui;margin:3vw auto;width:94%;max-width:1520px}}
h1{{font:600 clamp(26px,4vw,44px) serif;margin:0}}video{{width:100%;display:block}}img{{width:100%;display:block}}
a{{color:#176271}}table{{border-collapse:collapse}}td,th{{border:1px solid #9db8ae;padding:.2em .6em}}</style>
<header>圆明园 · 数字重建　/　V13.26</header>
<h1>V13.26 正片：六轮推广成果按段重渲并合成（3840×2160 · 2220 帧 · 92.5 s）</h1>
<video controls playsinline src="yuanmingyuan-v1326-4k.mp4"></video>
<p>新渲 1884 帧（3840×2160、48 samples）：镜头 8/17 十二生肖喷流水效（V13.19–20）、16 舟行福海贴水水面（V13.21）、5/4 大水面（V13.22）、11 全园鸟瞰水面（V13.23）、13 穿廊水池 <code>custom→wet</code> 修复与水面（V13.24）、91/92 案头水面（V13.25）；90/9 大水法段复用 V8.3 帧。音轨：中文解说 + 原声（沿用 <code>out/v83-film/mix.m4a</code>）。</p>
<p><a href="compare.jpg">与 V8.3/旧正片同帧对照（左旧 / 右新，9 组）</a>　<a href="validation.json">帧校验</a>　<a href="render.log">渲染日志</a>　<a href="assemble.log">合成日志</a></p>
<table><tr><th>镜头</th><th>帧数</th></tr>{''.join(f"<tr><td>{k}</td><td>{v}</td></tr>" for k,v in val['frames'].items())}</table>
<p>成片 sha256：<code>{hashlib.sha256(mp4.read_bytes()).hexdigest()}</code></p>
"""
(r/'index.html').write_text(html)
print('report ok', len(rows), 'pairs')
