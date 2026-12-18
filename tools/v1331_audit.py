"""Native-frame diagnostics for the user's V13.30 visual complaints."""
from pathlib import Path
import json,subprocess as sp
import cv2,numpy as np
from PIL import Image,ImageDraw
r=Path('out/v1331-audit');r.mkdir(exist_ok=True)
movie='out/v1330-film/yuanmingyuan-v1330-4k.mp4'
cases={8:{'start':96,'timeline':336,'rois':{'front_road':(850,1920,2800,2120),'right_road':(3500,1300,3820,1600)}},5:{'start':84,'timeline':1806,'rois':{'roof':(1400,1000,2400,1450),'trees':(350,450,1250,1100),'shore':(2300,1400,3200,1750)}}}
report=[]
for shot,cfg in cases.items():
 cap=cv2.VideoCapture(movie);cap.set(cv2.CAP_PROP_POS_FRAMES,cfg['timeline']+cfg['start'])
 stores={name:{'source':[],'mp4':[]} for name in cfg['rois']}
 full=[]
 for f in range(cfg['start'],cfg['start']+24):
  ok,b=cap.read();assert ok
  a=cv2.imread(f'out/v1326/3840/{shot}/{f:04}.png');assert a is not None
  for name,(x0,y0,x1,y1) in cfg['rois'].items():
   stores[name]['source'].append(a[y0:y1,x0:x1]);stores[name]['mp4'].append(b[y0:y1,x0:x1])
  if f in (cfg['start'],cfg['start']+5,cfg['start']+10,cfg['start']+15,cfg['start']+20,cfg['start']+23):full.append((f,b))
 cap.release()
 contact=Image.new('RGB',(1920,750),'#222')
 for j,(f,a) in enumerate(full):
  x=j%3*640;y=j//3*375;contact.paste(Image.fromarray(cv2.cvtColor(a,cv2.COLOR_BGR2RGB)).resize((640,360)),(x,y+15));ImageDraw.Draw(contact).text((x+6,y),f'Shot {shot} frame {f} from released MP4',fill='white')
 contact.save(r/f'{shot}-sequence.jpg',quality=95)
 for name,variants in stores.items():
  row={'shot':shot,'roi':name,'rectangle':cfg['rois'][name],'frames':[cfg['start'],cfg['start']+23]}
  for label,images in variants.items():
   grays=[cv2.cvtColor(a,cv2.COLOR_BGR2GRAY) for a in images];residual=[];bright=[]
   for g in grays:
    isolated=g.astype('f')-cv2.medianBlur(g,5).astype('f');bright.append(int(((g>210)&(isolated>35)).sum()))
   for a,b in zip(grays,grays[1:]):
    flow=cv2.calcOpticalFlowFarneback(b,a,None,.5,3,21,3,7,1.5,0)
    yy,xx=np.mgrid[:b.shape[0],:b.shape[1]].astype('f');warped=cv2.remap(a,xx+flow[:,:,0],yy+flow[:,:,1],cv2.INTER_LINEAR,borderMode=cv2.BORDER_REFLECT)
    diff=np.abs(b.astype('f')-warped.astype('f'));residual.append(float(np.mean(diff[8:-8,8:-8])))
   row[label]={'motion_compensated_gray_mae_mean':float(np.mean(residual)),'motion_compensated_gray_mae_max':max(residual),'isolated_bright_pixels_per_frame':bright,'note':'Diagnostic only: flow errors, moving shadows and real glints also contribute; no automatic visual pass.'}
  row['source_to_mp4_rgb_mae']=float(np.mean([np.abs(a.astype('f')-b.astype('f')).mean() for a,b in zip(variants['source'],variants['mp4'])]))
  report.append(row)
  # Native ROI sequence, source above MP4, for four consecutive frames.
  ims=variants['source'];h,w=ims[0].shape[:2];scale=min(1,480/w);sw,sh=int(w*scale),int(h*scale)
  sheet=Image.new('RGB',(4*sw,2*(sh+24)),'#222')
  for j in range(4):
   for k,label in enumerate(('source','mp4')):
    im=Image.fromarray(cv2.cvtColor(variants[label][j],cv2.COLOR_BGR2RGB)).resize((sw,sh));sheet.paste(im,(j*sw,k*(sh+24)+24));ImageDraw.Draw(sheet).text((j*sw+5,k*(sh+24)+5),f'{label} {cfg["start"]+j}',fill='white')
  sheet.save(r/f'{shot}-{name}.png')
(r/'flicker-diagnostics.json').write_text(json.dumps(report,indent=2));print(json.dumps(report,indent=2))
