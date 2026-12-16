"""Register the stone patch before comparing adjacent frames, excluding the cut."""
import cv2 as cv
from PIL import Image
from v1213_grade import grade
import numpy as np
import csv
from pathlib import Path
root=Path('out/v1213')
cv.setNumThreads(4)
rows=[]
prev=None
crops=[]
for f in range(348,396):
    im=np.asarray(grade(Image.open(root/f'3840/9/{f:04}.png'),f))[:,:,::-1]
    assert im.shape[:2]==(2160,3840)
    patch=im[1050:1920,1050:2410]
    gray=cv.cvtColor(patch,cv.COLOR_BGR2GRAY)
    if prev is not None:
        p=cv.goodFeaturesToTrack(prev,550,.008,10)
        q,status,_=cv.calcOpticalFlowPyrLK(prev,gray,p,None)
        ok=status.ravel()==1
        mat,used=cv.estimateAffinePartial2D(q[ok],p[ok],ransacReprojThreshold=2.5)
        assert used.sum()>12
        aligned=cv.warpAffine(gray,mat,prev.shape[::-1])
        diff=cv.absdiff(aligned,prev)[60:-60,60:-60]
        rows.append((f,int(used.sum()),float(diff.mean()),float(np.percentile(diff,99)),float((diff>60).mean())))
    prev=gray
    crops.append(cv.resize(patch,(960,614),interpolation=cv.INTER_AREA))
with (root/'motion.csv').open('w') as file:
    w=csv.writer(file)
    w.writerow(['frame','tracked','mean_abs','p99_abs','fraction_over_60'])
    w.writerows(rows)
worst=max(rows,key=lambda row:row[-1])[0]
print('worst',worst,'median',np.median(rows,axis=0),'maximum',np.max(rows,axis=0))
i=max(0,min(44,worst-350))
cv.imwrite(str(root/'motion-check.jpg'),np.vstack([np.hstack(crops[j:j+2]) for j in (i,i+2)]))
