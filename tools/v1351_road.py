"""Separate visible pale pavement from new grass and passing tree silhouettes."""
from pathlib import Path
import cv2,json
import numpy as np
out=Path('out/v1351-review/roads')
previous=None
data=[]
for i in range(96,144):
    pair=[cv2.imread(f'out/{d}/3840/8/{i:04}.png')[1300:1600,3500:3820] for d in ['v1326','v1351-garden']]
    mask=np.ones((300,320),np.uint8)
    for bgr in pair:
        b,g,r=cv2.split(bgr.astype('f'))
        mask &= ((r>145)&(g>133)&(b>110)&(r>b)&(r-b<48)).astype('uint8')
    mask=cv2.erode(mask,np.ones((13,13),np.uint8))
    gray=[cv2.cvtColor(a,cv2.COLOR_BGR2GRAY) for a in pair]
    if previous:
        valid=(previous[0]&mask)>0
        assert valid.sum()>500
        row={'frame':i,'pixels':int(valid.sum())}
        for name,a,b in zip(('old','new'),previous[1],gray):
            flow=cv2.calcOpticalFlowFarneback(b,a,None,.5,3,21,3,7,1.5,0)
            y,x=np.indices(b.shape,dtype='f')
            warped=cv2.remap(a,x+flow[:,:,0],y+flow[:,:,1],cv2.INTER_LINEAR,borderMode=cv2.BORDER_REFLECT)
            row[name]=float(abs(warped.astype('f')-b)[valid].mean())
        data.append(row)
    previous=mask,gray
    if i in (96,120,143):
        view=pair[1].copy()
        view[mask>0,1]=255
        cv2.imwrite(str(out/f'mask-{i}.png'),view)
summary={k:float(np.mean([r[k] for r in data])) for k in ('old','new','pixels')}
summary['change_percent']=100*(summary['new']/summary['old']-1)
print(summary)
(out/'pale-paving.json').write_text(json.dumps(dict(summary=summary,pairs=data),indent=2))
