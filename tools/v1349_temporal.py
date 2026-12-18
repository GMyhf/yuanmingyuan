"""Measured temporal diagnostics and worst-pair contact sheets, not a pass/fail score."""
from pathlib import Path
import cv2,numpy as np,json
from PIL import Image,ImageDraw
r=Path('out/v1349-review');root=Path('out/v1349-motion/3840/11');records=json.loads((r/'frame-audits.json').read_text());frames=list(range(126,174));first=records['126']['motion']['trees'];regions={}
for item in first:
 name=item['asset'];ds=[next(x for x in records[str(f)]['motion']['trees'] if x['asset']==name) for f in frames];boxes=np.array([d['bbox_pixels'] for d in ds]);roots=np.array([d['root_pixel'] for d in ds]);lo=boxes[:,0].min(0);hi=boxes[:,1].max(0);hi[1]=lo[1]+.78*(hi[1]-lo[1]);regions[name+'-crown']=[int(lo[0])-4,int(lo[1])-4,int(hi[0])+4,int(hi[1])+4];regions[name+'-root']=[int(roots[:,0].min())-64,int(roots[:,1].min())-70,int(roots[:,0].max())+64,int(roots[:,1].max())+50]
boxes=np.array([records[str(f)]['main_hall_bbox_pixels'] for f in frames]);regions['building-control']=[int(x) for x in np.concatenate((boxes[:,0].min(0),boxes[:,1].max(0)))]
regions['shore-left']=[1680,1690,2150,1960]
regions['shore-front']=[2100,1760,2630,2040]
regions['shore-right']=[2620,1620,3100,1930]
images={k:[] for k in regions}
for f in frames:
 im=cv2.imread(str(root/f'{f:04}.png'));assert im is not None
 for name,(x0,y0,x1,y1) in regions.items():images[name].append(im[max(0,y0):min(2160,y1),max(0,x0):min(3840,x1)].copy())
results={}
for name,ims in images.items():
 gray=[cv2.cvtColor(im,cv2.COLOR_BGR2GRAY) for im in ims];bright=[int(((im>210)&(im.astype('f')-cv2.medianBlur(im,5)>35)).sum()) for im in gray];pairs=[]
 for j,(a,b) in enumerate(zip(gray,gray[1:])):
  flow=cv2.calcOpticalFlowFarneback(b,a,None,.5,3,21,3,7,1.5,0);yy,xx=np.mgrid[:b.shape[0],:b.shape[1]].astype('f');warped=cv2.remap(a,xx+flow[:,:,0],yy+flow[:,:,1],cv2.INTER_LINEAR,borderMode=cv2.BORDER_REFLECT);diff=np.abs(b.astype('f')-warped.astype('f'))[10:-10,10:-10];pairs.append({'frames':[frames[j],frames[j+1]],'mean_gray_error':float(diff.mean()),'p99_error':float(np.percentile(diff,99)),'fraction_above_30':float((diff>30).mean())})
 worst=sorted(pairs,key=lambda x:x['mean_gray_error'],reverse=True)[:4];indices=sorted(set([0,8,16,24,32,40,47]+[frames.index(f) for pair in worst[:2] for f in pair['frames']]));w,h=ims[0].shape[1],ims[0].shape[0];factor=min(1,480/w);tw,th=round(w*factor),round(h*factor);sheet=Image.new('RGB',(tw*3,(th+24)*((len(indices)+2)//3)),'#182024');draw=ImageDraw.Draw(sheet)
 for k,j in enumerate(indices):
  im=Image.fromarray(cv2.cvtColor(ims[j],cv2.COLOR_BGR2RGB)).resize((tw,th));x=k%3*tw;y=k//3*(th+24);sheet.paste(im,(x,y+24));draw.text((x+6,y+5),str(frames[j]),fill='white')
 sheet.save(r/(name+'-sheet.jpg'),quality=96);results[name]={'rect':regions[name],'bright_pixels':bright,'mean_gray':[float(x.mean()) for x in gray],'pairs':pairs,'worst_pairs':worst}
(r/'temporal-diagnostics.json').write_text(json.dumps({'method':'Original-pixel crops; backward Farneback flow then residual, 10px borders excluded. True motion/occlusion/noise/flow error all contribute. No visual pass threshold or unmatched-camera improvement percentage.','regions':results},indent=2));p=r/'index.html';text=p.read_text();gallery='<h2>抽样及残差较大帧</h2>'+''.join(f'<h3>{name}</h3><img src="{name}-sheet.jpg">' for name in regions);p.write_text(text.replace('</html>',gallery+'</html>'));print('TEMPORAL_DIAGNOSTICS_READY',json.dumps({k:{'worst_mean':v['worst_pairs'][0]['mean_gray_error'],'bright_range':[min(v['bright_pixels']),max(v['bright_pixels'])]} for k,v in results.items()}))
