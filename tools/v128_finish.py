"""Full-frame and 1:1 comparisons along the V12.7 camera move."""
from pathlib import Path
import hashlib,json,zipfile
from PIL import Image,ImageDraw

root=Path('out/v128')
assert (root/'collected').exists()
shots={300:('Rockwork',(610,1470)),348:('Jets',(1170,940)),395:('Plume',(1110,300))}
sheet=Image.new('RGB',(1920,3*576),'#171919')
details=Image.new('RGB',(1920,4*576),'#171919')
checks=[]
files=[]
for row,(frame,(label,(x,y))) in enumerate(shots.items()):
    for col,version in enumerate(('v127','v128')):
        p=Path('out')/version/'3840/9'/f'{frame:04}.png'
        with Image.open(p) as src:
            assert src.size==(3840,2160) and src.format=='PNG'
            pic=src.convert('RGB')
        checks.append(dict(path=str(p),rgb_sha256=hashlib.sha256(pic.tobytes()).hexdigest()))
        if col:files.append(p)
        if frame==348:
            details.paste(pic.crop((1330,1570,2290,2110)),(960*col,1764))
            ImageDraw.Draw(details).text((960*col+12,1735),f'V12.{7+col}   /   Waterline   /   348',fill='white',font_size=18)
        for target,im in [(sheet,pic.resize((960,540),Image.Resampling.LANCZOS)),
                          (details,pic.crop((x,y,x+960,y+540)))]:
            ox,oy=col*960,row*576
            target.paste(im,(ox,oy+36))
            ImageDraw.Draw(target).text((ox+12,oy+7),f'V12.{7+col}   /   {label}   /   {frame}   /   {20 if not col else 128} spp',fill='white',font_size=18)
assert len({a['rgb_sha256'] for a in checks})==6
for name,img in [('compare',sheet),('details',details)]:
    p=root/(name+'.jpg')
    img.save(p,quality=96,subsampling=0)
    files.append(p)
(root/'checks.json').write_text(json.dumps(checks,indent=2))
with zipfile.ZipFile(root/'Dashuifa-V12.8-4K.zip','w') as archive:
    for p in files+[root/'checks.json',Path('refs/V128.md')]:
        archive.write(p,p.name)
    assert archive.testzip() is None
(root/'index.html').write_text("""<!doctype html><html lang="zh"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>大水法 · 假山与喷泉</title>
<style>body{background:#151817;color:#ece7dc;font:16px system-ui;margin:2vw}header{display:flex;gap:1em;align-items:center;flex-wrap:wrap}button{color:inherit;background:#364440;border:0;padding:.7em;cursor:pointer}main{position:relative;margin-top:1em}img{display:block;width:100%}#old{position:absolute;inset:0;clip-path:inset(0 50% 0 0)}input{width:100%;accent-color:#dcbe89}i{position:absolute;top:0;bottom:0;left:50%;border-left:1px solid white}</style>
<header><strong>大水法 · 假山与喷泉</strong><button onclick="show(300)">全景</button><button onclick="show(348)">中景</button><button onclick="show(395)">近景</button>左 V12.7 · 20 采样　右 V12.8 · 128 采样</header>
<main><img id="fresh" alt="V12.8"><img id="old" alt="V12.7"><i></i></main>
<input aria-label="新旧画面对比分界" type="range" oninput="split(this.value)">
<script>function show(n){document.querySelector('#fresh').src='3840/9/0'+n+'.png';document.querySelector('#old').src='../v127/3840/9/0'+n+'.png'}
function split(v){document.querySelector('#old').style.clipPath='inset(0 '+(100-v)+'% 0 0)';document.querySelector('i').style.left=v+'%'}show(300)</script></html>""")
