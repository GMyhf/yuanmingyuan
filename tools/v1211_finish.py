from pathlib import Path
import subprocess as sp
from PIL import Image
from v1210_grade import grade

root=Path('out/v1211')
assert (root/'collected').exists()
clip=root/'Dashuifa-V12.11-4K.mp4'
tmp=clip.with_suffix('.tmp.mp4')
sheet=Image.new('RGB',(1920,720))
proc=sp.Popen(['ffmpeg','-v','error','-y','-f','rawvideo','-pix_fmt','rgb24','-s','3840x2160','-r','24','-i','pipe:0','-an','-c:v','libx264','-crf','14','-preset','medium','-threads','10','-pix_fmt','yuv420p','-movflags','+faststart',str(tmp)],stdin=sp.PIPE)
with proc.stdin:
    for f in range(300,396):
        pic=grade(Image.open(root/f'3840/9/{f:04}.png'))
        assert pic.size==(3840,2160)
        proc.stdin.write(pic.tobytes())
        picks=[300,324,347,348,372,395]
        if f in picks:
            i=picks.index(f)
            sheet.paste(pic.resize((640,360)),(i%3*640,i//3*360))
        for old,new in [(300,300),(324,348),(347,395)]:
            if f!=new:continue
            prior=grade(Image.open(Path('out/v1210/3840/9')/f'{old:04}.png'))
            pic.save(root/f'{new}.png')
            pair=Image.new('RGB',(7680,2160))
            pair.paste(prior)
            pair.paste(pic,(3840,0))
            pair.save(root/f'compare-{new}.jpg',quality=97,subsampling=0)
            print('compared',old,new,flush=True)
assert proc.wait()==0
sp.run(['ffmpeg','-v','error','-xerror','-i',str(tmp),'-f','null','-'],check=True)
assert sp.check_output(['ffprobe','-v','error','-select_streams','v:0','-show_entries','stream=width,height,nb_frames','-of','csv=p=0',str(tmp)]).strip()==b'3840,2160,96'
sheet.save(root/'preview.jpg',quality=95)
tmp.replace(clip)
print(clip,flush=True)
