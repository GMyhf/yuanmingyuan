"""Continuous highlight shoulder over the near-shot runoff, no temporal blending."""
import numpy as np
from PIL import Image
from v1210_grade import grade as daylight

def grade(im,f):
    pic=daylight(im)
    if f<348:return pic
    u=(f-348)/47
    u=u*u*(3-2*u)
    box=(700,860,3000,2160)
    a=np.asarray(pic.crop(box),dtype='f')
    y,x=np.ogrid[860:2160,700:3000]
    d=((x-1810+65*u)/(1000+80*u))**2+((y-1500+25*u)/(545+40*u))**2
    w=np.clip((1-d)/.53,0,1).astype('f')
    w*=w*(3-2*w)
    l=a@np.array([.2126,.7152,.0722],'f')
    peak=np.maximum(l-146,0)
    shoulder=peak-59*np.tanh(peak/59)
    factor=1-.78*w*shoulder/np.maximum(l,1)
    pic.paste(Image.fromarray((a*factor[:,:,None]+.5).astype('uint8')),box)
    return pic
