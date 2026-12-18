"""CPU raster of actual exported hardscape, with small enclosed courts protected."""
from pathlib import Path
import json,numpy as np,cv2
r=Path('out/v1337/occupancy');r.mkdir(parents=True,exist_ok=True);assert not (r/'clearance.bin').exists()
source=Path('out/v1335-export/materials');m=json.loads((source/'11.json').read_text());b=np.memmap(source/'11.bin',mode='r',dtype='u1');box=[300,-820,2320,1020];cell=1.;w,h=2020,1840;mask=np.zeros((h,w),np.uint8);meshes=0;triangles=0
for vs,fs,ins,name,_ in m['meshes']:
 if not name.startswith(('tile-','brick-','marble-','lacquer-','painted','xy','fuhaiTimber','fuhaiWalls','fuhaiMarbleNear','fuhaiRevetment')):continue
 if name in ('xyWater','xyTerrain'):continue
 p=np.frombuffer(b,'f4',vs[1],vs[0]).reshape(-1,6)[:,:3];f=np.frombuffer(b,'i4',fs[1],fs[0]).reshape(-1,3)
 for row in np.frombuffer(b,'f4',ins[1],ins[0]).reshape(-1,19):
  M=row[:16].reshape(4,4);q=p@M[:3,:3]+M[3,:3];xz=q[:,[0,2]]
  if np.any(xz.max(0)<box[:2]) or np.any(xz.min(0)>box[2:]):continue
  t=xz[f];eligible=((t.max(1)>=box[:2])&(t.min(1)<=box[2:])).all(1);t=t[eligible]
  pts=np.round((t-np.array(box[:2]))/cell).astype('i4');pts=np.unique(pts.reshape(-1,6),axis=0).reshape(-1,3,2)
  for poly in pts:cv2.fillConvexPoly(mask,poly,255)
  meshes+=1;triangles+=len(pts)
# Enclosed small green courts are kept open; do not fill the park-scale outer enclosure.
n,labels,stats,_=cv2.connectedComponentsWithStats(255-mask);filled=0
for i,(x,y,ww,hh,area) in enumerate(stats[1:],1):
 if x==0 or y==0 or x+ww>=w or y+hh>=h or area>12000:continue
 mask[labels==i]=255;filled+=1
clear=cv2.distanceTransform(255-mask,cv2.DIST_L2,cv2.DIST_MASK_PRECISE).astype('<f4')*cell;clear.tofile(r/'clearance.bin');cv2.imwrite(str(r/'protected.png'),mask)
(r/'map.json').write_text(json.dumps({'box':box,'cell':cell,'width':w,'height':h,'meshes':meshes,'raster_triangles':triangles,'small_enclosed_areas_filled':filled,'protected_fraction':float((mask>0).mean()),'note':'Conservative actual-geometry projection at1m resolution; used with canopy-radius+2m clearance and water/trail checks. Not a heritage planting map.'},indent=2));print('OCCUPANCY_READY',meshes,triangles,filled)
