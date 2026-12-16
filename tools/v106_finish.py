"""Export matched successive views, both at 24 fps, and verify both encodes."""
from pathlib import Path
from PIL import Image,ImageDraw,ImageFont
import subprocess as sp
from zipfile import ZipFile
import json
import sys
version=110 if '--v11' in sys.argv else 109 if '--v109' in sys.argv else 108 if "--v108" in sys.argv else 107 if '--v107' in sys.argv else 106
root=Path('out/v11' if version==110 else f'out/v{version}')
previous=Path(f'out/v{version-1}')
old,new=[f'V10.{v%10}' for v in (version-1,version)]
if version==110:new='V11'
solo=f'Dashuifa-{new}.mp4'
pair_name=f'{old}-vs-{new}.mp4'
assert (root/'collected').exists() and Path(f'{root}-motion/collected').exists()
font=ImageFont.truetype('/System/Library/Fonts/Supplemental/Songti.ttc',35)
sheet=Image.new('RGB',(2560,4*780),'#161a1b')
draw=ImageDraw.Draw(sheet)
detail=Image.new('RGB',(2400,1440),'#161a1b')
for j,(folder,title) in enumerate([(previous,old),(root,new)]):
    for i,(f,label) in enumerate([(108,'正面全景'),(180,'斜俯视'),(264,'铜鹿喷泉'),(264,'中央局部')]):
        im=Image.open(folder/'3840/9'/f'{f:04}.png').convert('RGB')
        assert im.size==(3840,2160)
        if i==3 and version>=107:
            detail.paste(im.crop((1320,480,2520,1920)),(1200*j,0))
            ImageDraw.Draw(detail).text((1200*j+22,12),title,font=font,fill='white',stroke_width=2,stroke_fill='#222')
        if i==3:im=im.crop((1220,420,2620,1950) if version>=107 else (1220,690,2620,1770))
        im.thumbnail((1276,716),Image.Resampling.LANCZOS)
        sheet.paste(im,(1280*j+(1280-im.width)//2,780*i+60))
        draw.text((1280*j+18,780*i+10),title+'   '+label,font=font,fill='#e3d4b6')
sheet.save(root/'comparison.jpg',quality=95)
if version>=107:detail.save(root/'spray.png')
if version>=109:
    from PIL import ImageStat
    crops=Image.new('RGB',(1600,1200),'#161a1b')
    rows=['version,region,mean_luma,clipped_pixels']
    for j,(folder,title) in enumerate([(previous,old),(root,new)]):
        im=Image.open(folder/'3840/9/0264.png').convert('RGB')
        for k,(name,box) in enumerate([('pier',(1060,380,1460,1520)),('stag',(1720,590,2120,1730))]):
            patch=im.crop(box)
            crops.paste(patch,(800*j+400*k,60))
            gray=patch.convert('L')
            rows.append(f'{title},{name},{ImageStat.Stat(gray).mean[0]:.3f},{gray.histogram()[255]}')
        ImageDraw.Draw(crops).text((800*j+18,8),title+'   石雕与铜鹿',font=font,fill='#e3d4b6')
    crops.save(root/'detail.png')
    (root/'metrics.csv').write_text(chr(10).join(rows)+chr(10))
if version==110:
    assert Path('out/v11-plants/collected').exists()
    plants=Image.new('RGB',(1500,470),'#161a1b')
    for i,(folder,label) in enumerate([(previous,old),(root,new),(Path('out/v11-plants'),'V11  密植试样')]):
        im=Image.open(folder/'3840/9/0180.png')
        assert im.size==(3840,2160)
        plants.paste(im.crop((1930,650,2430,1060)),(i*500,60))
        ImageDraw.Draw(plants).text((i*500+16,8),label,font=font,fill='#e3d4b6')
    plants.save(root/'plants.png')
for compare in (False,True):
    movie=root/(pair_name if compare else solo)
    p=sp.Popen(['ffmpeg','-y','-v','error','-f','rawvideo','-pixel_format','rgb24','-video_size',
        '1600x720' if compare else '1280x720','-framerate','24','-i','-','-c:v','libx264',
        '-crf','15','-pix_fmt','yuv420p','-movflags','+faststart',str(movie)],stdin=sp.PIPE)
    for f in range(300,348):
        im=Image.open(f'{root}-motion/1280/9/{f:04}.png').convert('RGB')
        assert im.size==(1280,720)
        if compare:
            pair=Image.new('RGB',(1600,720))
            for j,src in enumerate([Image.open(f'{previous}-motion/1280/9/{f:04}.png'),im]):
                pair.paste(src.crop((240,0,1040,720)),(800*j,0))
            pen=ImageDraw.Draw(pair)
            for j,label in enumerate([old,new]):
                pen.text((j*800+20,14),label,font=font,fill='white',stroke_width=2,stroke_fill='#222')
            im=pair
        p.stdin.write(im.tobytes())
    p.stdin.close()
    assert p.wait()==0
    info=json.loads(sp.check_output(['ffprobe','-v','error','-count_frames','-show_streams','-of','json',str(movie)]))['streams'][0]
    assert info['nb_read_frames']=='48' and info['avg_frame_rate']=='24/1' and float(info['duration'])==2
with ZipFile(root/f'{new}.zip','w') as z:
    if version==110:
        z.write(root/'plants.png','plants.png')
        z.write('out/v11-plants/3840/9/0180.png','plants-0180.png')
        z.write(root/'assets/sources.json','sources.json')
        z.write('refs/V11.md','V11.md')
    if version>=109:z.write(root/'detail.png','detail.png')
    if version>=107:z.write(root/'spray.png','spray.png')
    for file in [*sorted((root/'3840/9').glob('*.png')),root/'comparison.jpg',root/'metrics.csv',root/solo,root/pair_name]:
        z.write(file,file.name)
with ZipFile(root/f'{new}.zip') as z:assert z.testzip() is None
