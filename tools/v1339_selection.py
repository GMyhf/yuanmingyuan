"""Project selected source-stone bounds onto the frozen B camera (not an occlusion mask)."""
from pathlib import Path
import json,numpy as np
from PIL import Image,ImageDraw
m=json.loads(Path('out/v1335-export/materials/11.json').read_text());buf=np.memmap('out/v1335-export/materials/11.bin',dtype='u1',mode='r');cfg=json.loads(Path('out/v1338-stills/3840/11/0153.v1337.json').read_text());sel=json.loads(Path('out/v1339-source/selection.json').read_text());origin=np.array(m['camera'][12:15]);iv=np.linalg.inv(np.array(cfg['matrix_world']));fp=1600*cfg['lens']/36
im=Image.open('out/v1338-review/after.jpg').convert('RGB');draw=ImageDraw.Draw(im)
for group in sel['groups']:
 v,f,ins,_,_=m['meshes'][group['original_mesh']];p=np.frombuffer(buf,'f4',v[1],v[0]).reshape(-1,6)[:,:3];rows=np.frombuffer(buf,'f4',ins[1],ins[0]).reshape(-1,19)
 for i in group['selected_instances']:
  M=rows[i,:16].reshape(4,4);q=p@M[:3,:3]+M[3,:3];local=np.c_[q[:,0]-origin[0],origin[2]-q[:,2],q[:,1]-origin[1]];c=np.c_[local,np.ones(len(local))]@iv.T
  if (c[:,2]>=0).any():continue
  uv=np.c_[800+fp*c[:,0]/-c[:,2],450-fp*c[:,1]/-c[:,2]];lo=uv.min(0);hi=uv.max(0)
  if hi[0]<0 or lo[0]>1600 or hi[1]<0 or lo[1]>900:continue
  draw.rectangle((*lo,*hi),outline='#ff9030',width=2)
r=Path('out/v1339-review');r.mkdir(exist_ok=True);im.save(r/'selection.jpg',quality=96);print('SELECTION_OVERLAY_READY')
