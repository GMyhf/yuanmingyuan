"""Three matched stills, full/crop comparisons and a self-contained review page."""
from pathlib import Path
import hashlib,json,zipfile,sys
from PIL import Image,ImageDraw
from v1213_grade import grade

root=Path('out/v1216-final' if '--final' in sys.argv else 'out/v1216')
assert (root/'collected').exists()
frames=(345,346,300)
manifest=[]
sheet=Image.new('RGB',(2400,3*715),(28,30,32))
for row,f in enumerate(frames):
    raw=root/f'3840/9/{f:04}.png'
    with Image.open(raw) as im:
        im.load();assert im.size==(3840,2160)
        pic=grade(im,f)
    pic.save(root/f'{f}.png')
    oldroot=root.parent/('v1215-muzzle' if f==345 else 'v1215')
    with Image.open(oldroot/f'3840/9/{f:04}.png') as im:
        old=grade(im,f)
    pair=Image.new('RGB',(7680,2210),(28,30,32))
    for j,(label,img) in enumerate((('V12.15 revised muzzle' if f==345 else 'V12.15',old),('V12.16',pic))):
        pair.paste(img,(3840*j,50))
        ImageDraw.Draw(pair).text((3840*j+20,15),f'{label} | frame {f}',fill='white')
        sheet.paste(img.resize((1200,675)),(1200*j,row*715+40))
        ImageDraw.Draw(sheet).text((1200*j+15,row*715+12),f'{label} | {f}',fill='white')
    pair.save(root/f'compare-{f}.jpg',quality=96,subsampling=0)
    if f==345:
        for label,box in [('face',(350,650,2700,1700)),('water',(2350,140,3840,1260))]:
            a,b=old.crop(box),pic.crop(box)
            crop=Image.new('RGB',(a.width*2,a.height+40),(28,30,32))
            for j,img in enumerate((a,b)):
                crop.paste(img,(j*a.width,40))
                ImageDraw.Draw(crop).text((j*a.width+15,12),'V12.15 revised muzzle' if not j else 'V12.16',fill='white')
            crop.save(root/f'compare-{label}.jpg',quality=97,subsampling=0)
    manifest.append({'frame':f,'dimensions':[3840,2160],'raw_sha256':hashlib.sha256(raw.read_bytes()).hexdigest(),'graded_sha256':hashlib.sha256((root/f'{f}.png').read_bytes()).hexdigest(),'baseline':str(oldroot/f'3840/9/{f:04}.png')})
sheet.save(root/'preview.jpg',quality=95,subsampling=0)
(root/'validation.json').write_text(json.dumps({'version':'V12.16','kind':'three static views, not a sequence','frames':manifest,'water':'procedural hound jets; V12.11 central FLIP cache retained'},ensure_ascii=False,indent=2)+'\n')
(root/'index.html').write_text('''<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>V12.16 猎犬喷流与面部</title><style>body{margin:24px auto;max-width:1600px;padding:0 20px;background:#191c20;color:#eee;font:17px/1.7 system-ui}img{width:100%;height:auto}a{color:#9bd9ff}figure{margin:28px 0}h1{font-size:28px}</style><h1>V12.16 · 猎犬喷流与面部雕塑</h1><p>左侧 V12.15（口鼻特写使用修订版），右侧 V12.16。相同机位、光照与调色。三张独立静帧。</p><p>调整水流截面、收颈与断裂，加入细泡和圆润飞滴；加强眉弓、颧部与鼻梁，减薄眼睑。水效为程序几何，中央喷泉沿用既有流体缓存。</p><p><a href="V12.16-stills.zip">下载静帧与对照 ZIP</a> · <a href="validation.json">校验清单</a></p>'''+''.join(f'<figure><figcaption>{label}</figcaption><a href="{name}"><img src="{name}"></a></figure>' for name,label in [('compare-345.jpg','猎犬口鼻：左旧右新'),('compare-water.jpg','水流局部：左旧右新'),('compare-face.jpg','面部局部：左旧右新'),('compare-346.jpg','雕塑全身：左旧右新'),('compare-300.jpg','全景：左旧右新')])+''.join(f'<p><a href="{f}.png">{f} · 4K PNG</a></p>' for f in frames),encoding='utf8')
files=[root/'index.html',root/'validation.json',root/'preview.jpg',*root.glob('compare-*.jpg'),*(root/f'{f}.png' for f in frames)]
with zipfile.ZipFile(root/'V12.16-stills.zip','w',zipfile.ZIP_DEFLATED) as z:
    for path in files:z.write(path,path.name)
print('V12.16 verified: three 4K frames, comparisons, HTML, ZIP',flush=True)
