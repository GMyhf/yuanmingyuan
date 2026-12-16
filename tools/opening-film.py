"""Assemble the radial restoration wipe, with a warm edge and a cool ruin grade."""
import subprocess
import sys
from pathlib import Path
import cv2
import numpy as np

w, step = map(int, sys.argv[1:3])
h = w*9//16
root = Path(sys.argv[3] if len(sys.argv)>3 else 'out/opening')/str(w)
y,x = np.ogrid[:h,:w]
dist = np.hypot(x/w-.5,(y/h-.61)*.64).astype('f')[:,:,None]
output = root / 'dashuifa.mp4'
command = ['ffmpeg','-loglevel','error','-y','-f','rawvideo','-pix_fmt','bgr24','-s',f'{w}x{h}',
           '-r',str(24//step),'-i','-', '-i','out/score.wav','-t','14','-af','afade=t=out:st=12:d=2',
           '-c:v','h264_videotoolbox','-b:v','48M' if w==3840 else '2M','-pix_fmt','yuv420p',
           '-c:a','aac','-movflags','+faststart',str(output)]

def read(shot):
    path = root/str(shot)/f'{f:04}.png'
    frame = cv2.imread(str(path))
    if frame is None:
        raise ValueError(path)
    return frame

with subprocess.Popen(command, stdin=subprocess.PIPE) as proc:
    for f in range(0,336,step):
        if f < 144:
            old = read(90)
            gray = cv2.cvtColor(old,cv2.COLOR_BGR2GRAY)[:,:,None]
            result = (.35*old+.59*gray)*np.array([1.06,1,.96],'f')
        if f >= 108:
            new = read(9)
            if f >= 144:
                result = new
            else:
                delta = (f-108)/35*.91-.10-dist
                alpha = np.clip(delta*7+.5,0,1)
                glow = np.exp(-900*delta**2)*np.array([48,80,104],'f')
                result = result*(1-alpha)+new*alpha+glow
        proc.stdin.write(np.clip(result,0,255).astype('uint8').tobytes())
    proc.stdin.close()
    if proc.wait():
        raise SystemExit('encode failed')
