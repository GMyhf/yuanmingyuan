"""Animated noon interpretation projected onto the Cycles west elevation."""
import json
from pathlib import Path
import cv2
import numpy as np


def clock():
    paths = np.array(json.loads(Path('out/clock.json').read_text()),dtype=np.int32)
    assert paths.shape == (12,96,2)
    def draw(image,f):
        for i,p in enumerate(paths):
            # South-side horse first, followed by the ensemble at noon.
            count = min(96, max(0, (f-(18 if i==9 else 89))*5))
            if count < 2:
                continue
            cv2.polylines(image,[p[:count]],False,(153,145,113),5,cv2.LINE_AA)
            cv2.polylines(image,[p[:count]],False,(239,230,212),3,cv2.LINE_AA)
            for j in range((f*4+i)%13,count,13):
                cv2.circle(image,tuple(p[j]),2,(255,255,250),-1,cv2.LINE_AA)
            if count==96:
                for offset in (0,14):
                    r=6+(f+i+offset)%28
                    cv2.ellipse(image,tuple(p[-1]),(r,r//4),0,0,360,(205,199,172),1,cv2.LINE_AA)
    return draw
