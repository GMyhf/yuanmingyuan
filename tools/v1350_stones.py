"""Plan bounded native-rock courses over existing main-island bank runs."""
from pathlib import Path
import json,numpy as np,math
R=Path('out/v1350/assets');src=Path('out/v1339-source');m=json.loads((src/'11.json').read_text());binary=np.memmap(src/'11.bin',mode='r',dtype='u1');origin=np.array(m['camera'][12:15]);camera=json.loads(Path('out/v1348-final/3840/11/0153.v1337.json').read_text());iv=np.linalg.inv(np.array(camera['matrix_world']));rows=json.loads((R/'stone-sites.json').read_text())
def project(p):
 p=np.array(p);q=np.c_[p[:,0]-origin[0],origin[2]-p[:,2],p[:,1]-origin[1],np.ones(len(p))]@iv.T;return np.c_[800+1600*38/36*q[:,0]/-q[:,2],450-1600*38/36*q[:,1]/-q[:,2]]
uv=project([r['position'] for r in rows]);rows=[r for r,p in zip(rows,uv) if p[1]>490 and abs(r['sdf'])<1.3];rows.sort(key=lambda r:math.atan2(r['position'][2]+45,r['position'][0]-1710));groups=[]
for r in rows:
 if not groups or np.linalg.norm(np.array(r['position'])[[0,2]]-np.array(groups[-1][-1]['position'])[[0,2]])>3.5:groups.append([])
 groups[-1].append(r)
groups=[g for g in groups if len(g)>=4];models={x['asset']:x for x in json.loads((R/'rocks.json').read_text())};placements=[];backings=[];oldtri=[];details=[]
def read(spec,w,t='f4'):return np.frombuffer(binary,t,spec[1],spec[0]).reshape(-1,w)
for gi,g in enumerate(groups):
 pts=np.array([x['position'] for x in g]);xz=pts[:,[0,2]];dist=np.r_[0,np.cumsum(np.linalg.norm(np.diff(xz,axis=0),axis=1))];length=float(dist[-1]);assert length>0
 def station(s):
  s=np.clip(s,0,length);i=min(len(dist)-2,max(0,int(np.searchsorted(dist,s)-1)));t=xz[i+1]-xz[i];t/=np.linalg.norm(t);p=np.array([np.interp(s,dist,xz[:,k]) for k in range(2)]);n=np.array([t[1],-t[0]])
  if np.dot(n,np.array([1710,-45])-p)<0:n=-n
  return p,t,n
 for course,step in [('foundation',1.45),('upper',1.85)]:
  count=max(2,math.ceil(length/step));ss=np.linspace(0,length,count);interval=[]
  for k,s in enumerate(ss):
   key='rock_09' if course=='foundation' else ('rock_07' if k%3==0 else 'namaqualand_boulder_05');model=models[key];lo=np.array(model['min']);hi=np.array(model['max']);major=int(np.argmax((hi-lo)[:2]));L=(2.0+.25*math.sin(k*2.1+gi)) if course=='foundation' else (2.55+.35*math.sin(k*1.6+gi));scale=L/(hi[major]-lo[major]);p,t,n=station(s);p+=n*(.12 if course=='foundation' else .32+.10*math.sin(k*1.7));theta=math.atan2(-t[1],t[0])-(math.pi/2 if major==1 else 0)+(.035*math.sin(k*2.4) if course=='upper' else 0)
   height=(hi[2]-lo[2])*scale;bottom=(-.28 if course=='foundation' else .18+.12*math.sin(k*1.9+gi));placements.append({'asset':key,'position':[float(p[0]),float(bottom),float(p[1])],'scale':float(scale),'angle':theta,'course':course,'group':gi,'station':float(s),'length':float(L),'height':float(height)});interval.append([float(s-L/2),float(s+L/2)])
  gaps=[b[0]-a[1] for a,b in zip(interval,interval[1:])];assert max(gaps)<=0
  details.append({'group':gi,'course':course,'count':count,'length_m':length,'max_design_interval_gap_m':max(gaps),'note':'Bounds along station overlap; not exact 3D contact proof.'})
 # A narrow continuous soil core supports irregular exterior pieces; submerged bottom.
 vertices=[];faces=[]
 for s in np.linspace(0,length,max(2,math.ceil(length/.7)+1)):
  p,t,n=station(s)
  for offset,h in [(-.08,.40),(.72,.60),(-.08,-.38),(.72,-.38)]:q=p+n*offset;vertices.append([q[0],h,q[1]])
 for i in range(0,len(vertices)-4,4):
  j=i+4
  for a,b,c,d in [(i,i+1,j+1,j),(i+2,i,j,j+2),(i+1,i+3,j+3,j+1),(i+3,i+2,j+2,j+3)]:faces.extend([[a,b,c],[a,c,d]])
 faces.extend([[0,2,3],[0,3,1],[len(vertices)-4,len(vertices)-1,len(vertices)-2],[len(vertices)-4,len(vertices)-3,len(vertices)-1]]);backings.append({'vertices':vertices,'faces':faces})
 for row in g:
  e=m['meshes'][row['mesh']];p=read(e[0],6)[:,:3];f=read(e[1],3,'i4');mat=read(e[2],19)[row['instance'],:16].reshape(4,4);q=p@mat[:3,:3]+mat[3,:3];oldtri.append(q[f])
old=np.concatenate(oldtri);np.savez_compressed(R/'old-stones.npz',triangles=old)
(R/'stone-plan.json').write_text(json.dumps({'placements':placements,'backings':backings,'courses':details,'removed_instances':sum(len(g) for g in groups),'removed_triangles':len(old),'group_count':len(groups),'scope':'visible main-island bank runs with at least4 existing stones; other stones unchanged','support':'overlapping foundation intervals plus continuous buried soil core; upper stones partly embedded, exact stone-to-stone contacts not claimed'},indent=2));print('STONE_PLAN',len(groups),sum(len(g) for g in groups),len(placements),len(old))
