from pathlib import Path
from PIL import Image,ImageDraw,ImageFont,ImageStat
import hashlib,json
from zipfile import ZipFile
root=Path('out/v122')
revision=Path('out/v122-stag')
assert all((r/'collected').exists() for r in (root,revision))
font=ImageFont.truetype('/System/Library/Fonts/Supplemental/Songti.ttc',33)
sheet=Image.new('RGB',(1440,3*878),'#16201e')
report=[]
with ZipFile(root/'Dashuifa-V12.2-4K.zip','w') as z:
    for j,(f,title,slug) in enumerate([(108,'铜鹿与飞沫','stag'),(180,'午后全景','court'),(264,'柱饰与卷叶','relief')]):
        path=(revision if f==108 else root)/f'3840/9/{f:04}.png'
        with Image.open(path) as im:
            im.load()
            assert im.size==(3840,2160)
            thumb=im.convert('RGB').resize((1440,810),Image.Resampling.LANCZOS)
        thumb.save(root/(slug+'.jpg'),quality=94)
        sheet.paste(thumb,(0,j*878+68))
        ImageDraw.Draw(sheet).text((26,j*878+11),f'大水法    /    0{j+1}     {title}',font=font,fill='#f1e3c8')
        report.append(dict(frame=f,title=title,size=im.size,mean=ImageStat.Stat(thumb).mean,sha256=hashlib.sha256(path.read_bytes()).hexdigest()))
        z.write(path,slug+'.png')
    sheet.save(root/'triptych.jpg',quality=94)
    (root/'manifest.json').write_text(json.dumps(report,indent=2,ensure_ascii=False))
    pair=Image.new('RGB',(2400,1890),'#16201e')
    for i,v in enumerate(('v121','v122')):
        with Image.open(f'out/{v}/3840/9/0180.png') as src:
            x=1200*i
            ImageDraw.Draw(pair).text((x+24,14),['V12.1','V12.2'][i]+'    午后同机位',font=font,fill='#f1e3c8')
            pair.paste(src.resize((1200,675),Image.Resampling.LANCZOS),(x,70))
            pair.paste(src.crop((1330,530,2530,1670)),(x,750))
    pair.save(root/'compare.jpg',quality=96)
    z.write(root/'compare.jpg','compare.jpg')
    for p in (root/'triptych.jpg',root/'manifest.json',Path('refs/V122.md')):z.write(p,p.name)
with ZipFile(root/'Dashuifa-V12.2-4K.zip') as z:assert z.testzip() is None
print(report)
