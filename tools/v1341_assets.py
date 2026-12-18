"""Replace one row with two supported stone courses and an inland earth backing."""
from pathlib import Path
import json,numpy as np,shutil,math,subprocess
src=Path('out/v1339-source');dest=Path('out/v1341-source-v3');assets=Path('out/v1341/assets-v3');dest.mkdir(exist_ok=True);assets.mkdir(parents=True,exist_ok=True);assert not (dest/'11.json').exists()
m=json.loads((src/'11.json').read_text());buf=np.memmap(src/'11.bin',dtype='u1',mode='r')
def read(s,w,t='f4'):return np.frombuffer(buf,t,s[1],s[0]).reshape(-1,w)
target=[];old=[];templates=[];selected={}
for i,e in enumerate(m['meshes']):
 if e[3]!='stoneQingshi-V1339':continue
 p=read(e[0],6);f=read(e[1],3,'i4');templates.append((i,p.copy(),f.copy()));rows=read(e[2],19);ids=[]
 for j,row in enumerate(rows):
  x,y,z=row[12:15]
  if not (x>1880 and -125<z< -80):continue
  ids.append(j);target.append([x,y,z]);M=row[:16].reshape(4,4);q=p[:,:3]@M[:3,:3]+M[3,:3];old.append({'v':q.tolist(),'f':f.tolist(),'role':'stone'})
 if ids:selected[i]=ids
assert len(target)==20
points=np.array(sorted(target,key=lambda p:p[2]));xz=points[:,[0,2]];dist=np.r_[0,np.cumsum(np.linalg.norm(np.diff(xz,axis=0),axis=1))];length=float(dist[-1])+1.0
# Extend by half a stone at each end to meet the unchanged neighboring bank.
def station(s):
 ss=np.clip(s-.5,0,dist[-1]);j=min(len(dist)-2,max(0,int(np.searchsorted(dist,ss)-1)));t=(xz[j+1]-xz[j]);t/=np.linalg.norm(t);p=np.array([np.interp(ss,dist,xz[:,k]) for k in range(2)]);p+=t*((s-.5)-ss);n=np.array([t[1],-t[0]]);return p,t,n
new=[];placements=[];intervals={};rows_by_template={}
for course in ('base','upper'):
 edges=[0.];idx=0
 while edges[-1]<length:
  step=(2.1+.30*math.sin(idx*1.93)) if course=='base' else (1.50+.30*math.sin(idx*1.31+.9))
  if course=='upper' and idx==0:step=.85
  edges.append(min(length,edges[-1]+step));idx+=1
 if len(edges)>2 and edges[-1]-edges[-2]<.65:edges.pop(-2)
 intervals[course]=list(zip(edges[:-1],edges[1:]))
 for k,(a,b) in enumerate(intervals[course]):
  center=(a+b)/2;p,t,n=station(center);ti=k%len(templates);mi,v,f=templates[ti];lo=v[:,:3].min(0);hi=v[:,:3].max(0)
  L=b-a+.10;H=.95 if course=='base' else 1.0+.08*math.sin(k*1.47);D=1.12 if course=='base' else 1.08;bottom=-.50 if course=='base' else .30
  p-=n*(.02 if course=='base' else .04)
  # Template local X runs along bank. Bottom course has continuous support and overlaps upper height interval by 15cm.
  A=np.array([[t[0]*L/(hi[0]-lo[0]),0,t[1]*L/(hi[0]-lo[0])],[0,H/(hi[1]-lo[1]),0],[-n[0]*D/(hi[2]-lo[2]),0,-n[1]*D/(hi[2]-lo[2])]])
  anchor=np.array([(lo[0]+hi[0])/2,lo[1],(lo[2]+hi[2])/2]);translation=np.array([p[0],bottom,p[1]])-anchor@A;M=np.eye(4);M[:3,:3]=A;M[3,:3]=translation;assert np.linalg.det(A)>0;row=np.r_[M.ravel(),[1,1,1]].astype('f4');rows_by_template.setdefault(mi,[]).append(row)
  q=v[:,:3]@A+translation;new.append({'v':q.tolist(),'f':f.tolist(),'role':'stone'});placements.append({'course':course,'s':[a,b],'bottom':bottom,'top':bottom+H,'template':mi,'length':L})
# Query the frozen heightfield for the inland side of a continuous backing wedge.
ss=np.linspace(0,length,math.ceil(length/.65)+1);front=[];back=[]
for s in ss:
 p,t,n=station(s);front.append((p-n*.48).tolist());back.append((p-n*1.60).tolist())
js="import fs from 'node:fs';import {heightAt,waterSDF} from './out/v1335-export/source-17807e4/src/world/heightfield.js';const p=JSON.parse(fs.readFileSync(0,'utf8'));console.log(JSON.stringify(p.map(([x,z])=>[heightAt(x,z),waterSDF(x,z)])));"
vals=json.loads(subprocess.check_output(['node','--input-type=module','-e',js],input=json.dumps(front+back),text=True));assert min(v[1] for v in vals)>0,'Backing must be entirely inland'
verts=[]
for k,(a,b) in enumerate(zip(front,back)):
 verts.extend([[a[0],.55+.025*math.sin(k*.8),a[1]],[b[0],vals[len(ss)+k][0]-.015,b[1]],[a[0],-.55,a[1]],[b[0],-.55,b[1]]])
faces=[]
for k in range(len(ss)-1):
 i=k*4;j=i+4
 for a,b,c,d in [(i,i+1,j+1,j),(i+2,i,j,j+2),(i+1,i+3,j+3,j+1),(i+3,i+2,j+2,j+3)]:faces.extend([[a,b,c],[a,c,d]])
faces.extend([[0,2,3],[0,3,1],[len(verts)-4,len(verts)-1,len(verts)-2],[len(verts)-4,len(verts)-3,len(verts)-1]])
backing={'v':verts,'f':faces,'role':'soil'}
# Source terrain patch for isolated close-up. Retains original triangle vertices.
terrain=[]
for v,f,ins,name,_ in m['meshes']:
 if name not in ('terrainGround','fuhaiGround','xyLawn'):continue
 pp=read(v,6)[:,:3];ff=read(f,3,'i4')
 for row in read(ins,19):
  M=row[:16].reshape(4,4);q=pp@M[:3,:3]+M[3,:3];c=q[ff].mean(1);mask=(c[:,0]>1873)&(c[:,0]<1915)&(c[:,2]>-129)&(c[:,2]<-77)
  if mask.any():ids,inverse=np.unique(ff[mask],return_inverse=True);terrain.append({'v':q[ids].tolist(),'f':inverse.reshape(-1,3).tolist(),'role':'ground'})
# Keep the source prefix and every non-target mesh/instance byte. Append only instance lists.
shutil.copyfile(src/'11.bin',dest/'11.bin');entries=[]
with (dest/'11.bin').open('ab') as out:
 def pack(a):a=np.asarray(a,dtype='<f4');o=out.tell();out.write(a.tobytes());return[o,a.size]
 for mi,e in enumerate(m['meshes']):
  e=list(e)
  if mi in selected:
   rows=read(e[2],19);mask=np.ones(len(rows),bool);mask[selected[mi]]=False;e[2]=pack(rows[mask])
  entries.append(e)
 for mi,rows in rows_by_template.items():
  e=list(m['meshes'][mi]);e[2]=pack(rows);entries.append(e)
m['meshes']=entries;(dest/'11.json').write_text(json.dumps(m))
audit={'removed_instances':20,'new_instances':len(new),'length_m':length,'courses':intervals,'placements':placements,'base_top_m':.45,'upper_bottom_m':.30,'vertical_support_overlap_m':.15,'min_backing_water_sdf_m':min(v[1] for v in vals),'existing_terrain_water_unchanged':True,'backing_is_added_inland_geometry':True,'source':'V13.39; no V13.40 geometry reused'}
(assets/'structure.json').write_text(json.dumps({'old':old,'new':new,'backing':backing,'terrain':terrain,'audit':audit}));(dest/'structure-validation.json').write_text(json.dumps(audit,indent=2));print('STRUCTURE',len(old),len(new),length,audit['min_backing_water_sdf_m'])
