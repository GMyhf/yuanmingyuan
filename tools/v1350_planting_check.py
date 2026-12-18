"""CPU camera/spacing estimate; actual ground and view checks remain in renderer."""
from pathlib import Path
import json,numpy as np,itertools,math
m=json.loads(Path('out/v1339-source/11.json').read_text());buf=np.memmap('out/v1339-source/11.bin',mode='r',dtype='u1');roots=[]
for e in m['meshes']:
 if not e[3].startswith(('bark','foliage')) or e[3].split('-')[1] in ('shrub','thicket','bamboo'):continue
 a=np.frombuffer(buf,'f4',e[2][1],e[2][0]).reshape(-1,19);roots.extend(a[:,[12,14]])
land=json.loads(Path('out/v1344/assets-clean/landscape.json').read_text());roots.extend([np.array(x['position'])[[0,2]] for x in land['trees']]);roots=np.unique(np.array(roots),axis=0);r=Path('out/v1350/assets');plant=json.loads((r/'planting.json').read_text());models={x['name']:x for x in json.loads(Path('out/v1344/assets-clean/models.json').read_text())['models']};c=json.loads(Path('out/v1348-final/3840/11/0153.v1337.json').read_text());iv=np.linalg.inv(np.array(c['matrix_world']));ori=np.array(m['camera'][12:15]);accepted=[];new=[];rejected=[]
for row in plant['trees']:
 world=np.array(row['position']);xz=world[[0,2]]
 if np.linalg.norm(roots-xz,axis=1).min()<3.8 or any(np.linalg.norm(xz-q)<6 for q in new):rejected.append('spacing');continue
 info=models[row['asset']];lo=np.array(info['local_min']);hi=np.array(info['local_max']);corners=np.array(list(itertools.product(*zip(lo,hi))));scale=row['height']/(hi[2]-lo[2]);theta=row['angle'];R=np.array([[math.cos(theta),-math.sin(theta),0],[math.sin(theta),math.cos(theta),0],[0,0,1]]);pos=np.array([world[0]-ori[0],ori[2]-world[2],world[1]-ori[1]]);valid=False
 for _ in range(5):
  q=(corners-[0,0,lo[2]])*scale@R.T+pos;q=np.c_[q,np.ones(8)]@iv.T;uv=np.c_[800+1600*38/36*q[:,0]/-q[:,2],450-1600*38/36*q[:,1]/-q[:,2]];mn,mx=uv.min(0),uv.max(0)
  if not any(mn[0]<b and mx[0]>a and mn[1]<d and mx[1]>cc for a,cc,b,d in [(560,300,1370,610),(924,646,982,711)]):valid=True;break
  scale*=.9
 if valid:accepted.append({'asset':row['asset'],'position':row['position'],'height':float(scale*(hi[2]-lo[2]))});new.append(xz)
 else:rejected.append('view')
report={'accepted_trees_estimate':accepted,'rejected':rejected,'runtime_ground_ray_and_view_checks_required':True};(r/'planting-preflight.json').write_text(json.dumps(report,indent=2));print('PLANT_PREFLIGHT',len(accepted),rejected);assert len(accepted)>=4
