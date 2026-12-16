from pathlib import Path
import subprocess as sp
from PIL import Image
from v1213_grade import grade
root=Path('out/v1213')
dest=root/'Runoff-quarter-speed.mp4'
p=sp.Popen(['ffmpeg','-v','error','-y','-f','rawvideo','-pix_fmt','rgb24','-s','1920x1080','-r','6','-i','pipe:0','-vf','fps=24','-threads','6','-c:v','libx264','-crf','14','-pix_fmt','yuv420p','-movflags','+faststart',str(dest)],stdin=sp.PIPE)
with p.stdin:
    for f in range(348,396):
        img=grade(Image.open(root/f'3840/9/{f:04}.png'),f)
        p.stdin.write(img.crop((840,930,2760,2010)).tobytes())
assert p.wait()==0
sp.run(['ffmpeg','-v','error','-xerror','-i',str(dest),'-f','null','-'],check=True)
