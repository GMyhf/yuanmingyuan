"""Native-pixel temporal diagnostics, not a visual pass/fail score."""
from pathlib import Path
import cv2,numpy as np,json,sys
from PIL import Image,ImageDraw
r=Path('out/v1335-review');root=Path(sys.argv[1] if len(sys.argv)>1 else 'out/v1335-motion');p=json.loads((root/'plan.json').read_text());frames=p['plan']['11'];assert (root/'collected').exists()
regions={'shore':(440,1270,1710,1680),'buildings':(780,900,1950,1460),'understory':(2330,1300,2880,1660)}
results={}
for name,(x0,y0,x1,y1) in regions.items():
 images=[cv2.imread(str(root/f'3840/11/{f:04}.png'))[y0:y1,x0:x1] for f in frames];gray=[cv2.cvtColor(a,cv2.COLOR_BGR2GRAY) for a in images];means=[float(a.mean()) for a in gray];pairs=[];bright=[]
 for a in gray:bright.append(int(((a>210)&(a.astype('f')-cv2.medianBlur(a,5)>35)).sum()))
 for j,(a,b) in enumerate(zip(gray,gray[1:])):
  flow=cv2.calcOpticalFlowFarneback(b,a,None,.5,3,21,3,7,1.5,0);yy,xx=np.mgrid[:b.shape[0],:b.shape[1]].astype('f');warp=cv2.remap(a,xx+flow[:,:,0],yy+flow[:,:,1],cv2.INTER_LINEAR,borderMode=cv2.BORDER_REFLECT)
  d=np.abs(b.astype('f')-warp.astype('f'))[12:-12,12:-12];pairs.append({'frames':[frames[j],frames[j+1]],'mean':float(d.mean()),'p99':float(np.percentile(d,99)),'fraction_above_30':float((d>30).mean())})
 worst=sorted(pairs,key=lambda d:d['mean'],reverse=True)[:5];results[name]={'rect':[x0,y0,x1,y1],'mean_gray':means,'isolated_bright_pixels':bright,'pairs':pairs,'worst_pairs':worst}
 if name=='understory':
  counts=[int((a[1580-y0:1640-y0,2480-x0:2540-x0].max(2)<25).sum()) for a in images]
  results[name]['known_path_dark_pixels']=dict(zip(map(str,frames),counts))
  results[name]['known_path_has_dark_pixels']=any(counts)
 indices=sorted(set([0,9,18,27,38,47]+[frames.index(k) for d in worst[:2] for k in d['frames']]))
 w,h=x1-x0,y1-y0;scale=min(1,600/w);tw,th=round(w*scale),round(h*scale);sheet=Image.new('RGB',(tw*3,(th+28)*((len(indices)+2)//3)),'#161c20');draw=ImageDraw.Draw(sheet)
 for k,j in enumerate(indices):
  im=Image.fromarray(cv2.cvtColor(images[j],cv2.COLOR_BGR2RGB)).resize((tw,th));x=k%3*tw;y=k//3*(th+28);sheet.paste(im,(x,y+28));draw.text((x+8,y+8),f'frame {frames[j]}',fill='white')
 sheet.save(r/f'{name}-motion-sheet.jpg',quality=96)
result={'method':'Native crops; backward optical flow, warped previous frame, 12px boundary excluded. Scores include true motion, occlusion, noise and flow error. No visual acceptance threshold; no comparison percentage against a different camera.','regions':results}
(r/'temporal-diagnostics.json').write_text(json.dumps(result,indent=2));print(json.dumps({k:{'worst':v['worst_pairs'][0],'bright_range':[min(v['isolated_bright_pixels']),max(v['isolated_bright_pixels'])]} for k,v in results.items()},indent=2))
