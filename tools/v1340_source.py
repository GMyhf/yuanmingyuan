"""Recompose twenty Qing stones on one 21m bank; preserve all other scene data."""
from pathlib import Path
import json,shutil,numpy as np,math
src=Path('out/v1339-source');out=Path('out/v1340-source');out.mkdir(exist_ok=True);assert not (out/'11.json').exists();m=json.loads((src/'11.json').read_text());b=np.memmap(src/'11.bin',dtype='u1',mode='r');shutil.copyfile(src/'11.bin',out/'11.bin');audit=[]
with (out/'11.bin').open('ab') as f:
 for mi,e in enumerate(m['meshes']):
  if e[3]!='stoneQingshi-V1339':continue
  rows=np.frombuffer(b,'f4',e[2][1],e[2][0]).reshape(-1,19).copy();changed=False
  for ri,row in enumerate(rows):
   x,y,z=row[12:15]
   if not (x>1880 and -125<z< -80):continue
   old=row.copy();phase=math.sin(z*1.71);scale_y=.78+.22*(.5+.5*phase);scale_long=1.04+.13*math.sin(z*.83)
   M=row[:16].reshape(4,4);M[:3,1]*=scale_y;M[:3,2]*=scale_long
   theta=.075*math.sin(z*2.13);c,s=math.cos(theta),math.sin(theta);R=np.array([[c,0,-s],[0,1,0],[s,0,c]]);M[:3,:3]=M[:3,:3]@R
   # Seat small stones farther into the bank; keep occasional larger anchor stones.
   bury=.08+.16*(.5+.5*math.cos(z*.91));M[3,0]-=.12+.20*(1-scale_y)/.22;M[3,1]-=bury;M[3,2]+=.10*math.sin(z*1.19)
   audit.append({'mesh':mi,'instance':ri,'before':old.tolist(),'after':row.tolist(),'height_scale':scale_y,'length_scale':scale_long,'bury_m':bury});changed=True
  if changed:o=f.tell();f.write(rows.astype('<f4').tobytes());e[2]=[o,rows.size]
assert len(audit)==20,len(audit)
(out/'11.json').write_text(json.dumps(m));(out/'changes.json').write_text(json.dumps({'changed_stones':20,'segment_length_m':21.5,'instances':audit,'other_geometry_unchanged':True,'material_unchanged':True,'lake_geometry_unchanged':True},indent=2));print('RECOMPOSED_20_STONES')
