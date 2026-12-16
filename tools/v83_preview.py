import subprocess as sp
from pathlib import Path
root=Path('out/v83-motion')
assert (root/'collected').exists()
for detail in [False,True]:
    command=['ffmpeg','-v','error','-y']
    for shot,start in [(13,120),(16,24)]:
        command+=['-framerate','24','-start_number',str(start),'-i',str((root if shot==13 else Path('out/v83-reach'))/f'1280/{shot}/%04d.png')]
    crops=['crop=320:180:480:270,scale=1280:720:flags=lanczos,','crop=640:360:0:304,scale=1280:720:flags=lanczos,'] if detail else ['','']
    fx=';'.join(f'[{i}:v]{crop}setsar=1,setpts=PTS-STARTPTS[v{i}]' for i,crop in enumerate(crops))+';[v0][v1]concat=n=2:v=1:a=0[v]'
    command+=['-filter_complex',fx,'-map','[v]','-pix_fmt','yuv420p','-crf','15','-c:v','libx264','-movflags','+faststart',str(root/('detail.mp4' if detail else 'motion.mp4'))]
    sp.run(command,check=True)
    assert sp.check_output(['ffprobe','-v','error','-count_frames','-show_entries','stream=nb_read_frames','-of','csv=p=0',command[-1]],text=True).strip()=='144'
