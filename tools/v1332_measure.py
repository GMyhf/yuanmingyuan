"""Compare native pixels and temporal diagnostics; metrics are not visual approval."""
from pathlib import Path
import sys,json,hashlib
import cv2,numpy as np
from PIL import Image,ImageDraw
root=Path(sys.argv[1]);label=sys.argv[2];out=Path(sys.argv[3])/label if len(sys.argv)>3 else Path('out/v1332-review')/label;out.mkdir(parents=True,exist_ok=True)
plan=json.loads((root/'plan.json').read_text())
regions={8:{'front_road':(850,1920,2800,2120),'right_road':(3500,1300,3820,1600)},5:{'roof':(1400,1000,2400,1450),'trees':(350,450,1250,1100),'shore':(2300,1400,3200,1750)}}
rows=[]
def temporal(images):
 g=[cv2.cvtColor(a,cv2.COLOR_BGR2GRAY) for a in images];mae=[];bright=[];mean=[]
 for a in g:
  bright.append(int(((a>210)&(a.astype(float)-cv2.medianBlur(a,5)>35)).sum()));mean.append(float(a.mean()))
 for a,b in zip(g,g[1:]):
  flow=cv2.calcOpticalFlowFarneback(b,a,None,.5,3,21,3,7,1.5,0);yy,xx=np.mgrid[:b.shape[0],:b.shape[1]].astype('f');warp=cv2.remap(a,xx+flow[:,:,0],yy+flow[:,:,1],cv2.INTER_LINEAR,borderMode=cv2.BORDER_REFLECT);d=np.abs(b.astype('f')-warp.astype('f'));mae.append(float(d[8:-8,8:-8].mean()))
 return {'motion_compensated_mae_mean':float(np.mean(mae)),'motion_compensated_mae_max':max(mae),'motion_compensated_mae_per_pair':mae,'isolated_bright_pixels':bright,'isolated_bright_mean':float(np.mean(bright)),'mean_gray':mean}
for k,frames in plan['plan'].items():
 frames=sorted(frames)
 if root.name=='v1351-garden':
  frames=[f for f in frames if 96<=f<=143]
  assert frames==list(range(96,144))
 s=int(k);store={name:{'before':[],'after':[]} for name in regions[s]}
 for f in frames:
  pair=[]
  for mode,p in [('before',Path(f'out/v1326/3840/{s}/{f:04}.png')),('after',root/f'3840/{s}/{f:04}.png')]:
   im=cv2.imread(str(p));assert im is not None and im.shape[:2]==(2160,3840),p
   for name,(x0,y0,x1,y1) in regions[s].items():store[name][mode].append(im[y0:y1,x0:x1].copy())
   if f==frames[len(frames)//2]:
    dst=out/f'{s}-{mode}.jpg';Image.fromarray(cv2.cvtColor(im,cv2.COLOR_BGR2RGB)).resize((1920,1080)).save(dst,quality=96)
 for name,pair in store.items():
  row={'shot':s,'region':name,'rectangle':regions[s][name],'frames':[frames[0],frames[-1]],'count':len(frames),'before':temporal(pair['before']),'after':temporal(pair['after'])}
  row['mae_change_percent']=100*(row['after']['motion_compensated_mae_mean']/row['before']['motion_compensated_mae_mean']-1)
  row['note']='Diagnostic only: camera motion, real shadows/glints and flow errors contribute. Corrected object colours intentionally differ. No post blur or temporal averaging.'
  rows.append(row)
  h,w=pair['after'][0].shape[:2];indices=[0,len(frames)//3,2*len(frames)//3,len(frames)-1];sheet=Image.new('RGB',(w*4,(h+26)*2),'#181818');draw=ImageDraw.Draw(sheet)
  for j,i in enumerate(indices):
   for t,mode in enumerate(('before','after')):
    sheet.paste(Image.fromarray(cv2.cvtColor(pair[mode][i],cv2.COLOR_BGR2RGB)),(j*w,t*(h+26)+26));draw.text((j*w+5,t*(h+26)+5),f'{mode} / {frames[i]}',fill='white')
  sheet.save(out/f'{s}-{name}-native.png')
(out/'metrics.json').write_text(json.dumps(rows,indent=2));print(json.dumps([{k:r[k] for k in ('shot','region','mae_change_percent')}|{'bright_before':r['before']['isolated_bright_mean'],'bright_after':r['after']['isolated_bright_mean']} for r in rows],indent=2),flush=True)
