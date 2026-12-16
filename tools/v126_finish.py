"""Full-frame and 1:1 comparisons along the V12.5 camera move."""
from pathlib import Path
import hashlib,json,zipfile
from PIL import Image,ImageDraw

root=Path('out/v126')
assert (root/'collected').exists()
shots={300:('Court',(260,15)),348:('Conch',(700,215)),395:('Stag',(1450,840))}
sheet=Image.new('RGB',(1920,3*576),'#171919')
details=Image.new('RGB',(1920,4*576),'#171919')
checks=[]
files=[]
for row,(frame,(label,(x,y))) in enumerate(shots.items()):
    for col,version in enumerate(('v125','v126')):
        p=Path('out')/version/'3840/9'/f'{frame:04}.png'
        with Image.open(p) as src:
            assert src.size==(3840,2160) and src.format=='PNG'
            pic=src.convert('RGB')
        checks.append(dict(path=str(p),rgb_sha256=hashlib.sha256(pic.tobytes()).hexdigest()))
        if col:files.append(p)
        if frame==348:
            details.paste(pic.crop((515,1310,1475,1850)),(960*col,1764))
            ImageDraw.Draw(details).text((960*col+12,1735),f'V12.{5+col}   /   Hounds   /   348',fill='white',font_size=18)
        for target,im in [(sheet,pic.resize((960,540),Image.Resampling.LANCZOS)),
                          (details,pic.crop((x,y,x+960,y+540)))]:
            ox,oy=col*960,row*576
            target.paste(im,(ox,oy+36))
            ImageDraw.Draw(target).text((ox+12,oy+7),f'V12.{5+col}   /   {label}   /   {frame}   /   {20 if not col else 128} spp',fill='white',font_size=18)
assert len({a['rgb_sha256'] for a in checks})==6
for name,img in [('compare',sheet),('details',details)]:
    p=root/(name+'.jpg')
    img.save(p,quality=96,subsampling=0)
    files.append(p)
(root/'checks.json').write_text(json.dumps(checks,indent=2))
with zipfile.ZipFile(root/'Dashuifa-V12.6-4K.zip','w') as archive:
    for p in files+[root/'checks.json',Path('refs/V126.md')]:
        archive.write(p,p.name)
    assert archive.testzip() is None
