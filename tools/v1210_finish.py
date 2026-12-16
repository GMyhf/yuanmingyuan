from pathlib import Path
import subprocess as sp
from PIL import Image
from v1210_grade import grade

root=Path('out/v1210')
assert (root/'collected').exists()
clip=root/'Dashuifa-V12.10-4K.mp4'
tmp=clip.with_suffix('.tmp.mp4')
sheet=Image.new('RGB',(1920,720))
proc=sp.Popen(['ffmpeg','-v','error','-y','-f','rawvideo','-pix_fmt','rgb24','-s','3840x2160','-r','24','-i','pipe:0','-an','-c:v','libx264','-crf','14','-preset','medium','-threads','10','-pix_fmt','yuv420p','-movflags','+faststart',str(tmp)],stdin=sp.PIPE)
with proc.stdin:
    for f in range(300,348):
        pic=grade(Image.open(root/f'3840/9/{f:04}.png'))
        assert pic.size==(3840,2160)
        proc.stdin.write(pic.tobytes())
        if f in (300,312,323,324,336,347):
            sheet.paste(pic.resize((640,360)),((f-300)%24//10*640,(f-300)//24*360))
            if f in (300,336):pic.save(root/f'{f}.jpg',quality=97)
assert proc.wait()==0
sp.run(['ffmpeg','-v','error','-xerror','-i',str(tmp),'-f','null','-'],check=True)
assert sp.check_output(['ffprobe','-v','error','-select_streams','v:0','-show_entries','stream=width,height,nb_frames','-of','csv=p=0',str(tmp)]).strip()==b'3840,2160,48'
sheet.save(root/'preview.jpg',quality=95)
tmp.replace(clip)
print(clip,flush=True)
