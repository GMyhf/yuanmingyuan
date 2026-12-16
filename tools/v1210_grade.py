"""Apply the approved bright curve, then adjust only sky chroma."""
import numpy as np
from PIL import Image
lut=[round(v+3*(1-v/255)+.00091*v*(255-v)) for v in range(256)]
def grade(im):
    pic=im.convert('RGB').point(lut*3)
    w,h=pic.size
    top=int(h*.42)
    a=np.array(pic.crop((0,0,w,top)),dtype='f')
    r,g,b=a.transpose(2,0,1)
    def ramp(x):return np.clip(x,0,1)
    mask=ramp((b-r-7)/19)*ramp((b-g-2)/10)*ramp((g-r-1)/8)*ramp((g-80)/35)
    mask*=ramp((top-np.arange(top)[:,None])/(.13*h))
    # Blue patch median 105/140/183. Match hue and relative saturation at fixed Y.
    y=a@np.array([.2126,.7152,.0722],dtype='f')
    ref=np.array([105,140,183],dtype='f')
    target=y[:,:,None]*(ref/(ref@[.2126,.7152,.0722]))
    a+=(target-a)*(.91*mask[:,:,None])
    pic.paste(Image.fromarray(np.clip(a+.5,0,255).astype('uint8')))
    return pic
