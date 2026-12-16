from pathlib import Path
from PIL import Image,ImageDraw,ImageFont,ImageStat
import hashlib,json
from zipfile import ZipFile
root=Path('out/v121')
assert (root/'collected').exists()
font=ImageFont.truetype('/System/Library/Fonts/Supplemental/Songti.ttc',33)
sheet=Image.new('RGB',(1440,3*878),'#16201e')
report=[]
with ZipFile(root/'Dashuifa-V12.1-4K.zip','w') as z:
    for j,(f,title,slug) in enumerate([(108,'清晨薄雾','dawn'),(180,'午后侧光','afternoon'),(264,'黄昏逆光','sunset')]):
        path=root/f'3840/9/{f:04}.png'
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
    for p in (root/'triptych.jpg',root/'manifest.json',Path('refs/V121.md')):z.write(p,p.name)
with ZipFile(root/'Dashuifa-V12.1-4K.zip') as z:assert z.testzip() is None
print(report)
