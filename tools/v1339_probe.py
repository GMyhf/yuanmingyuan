from pathlib import Path
import numpy as np,json
m=json.loads(Path('out/v1335-export/materials/11.json').read_text());buf=np.memmap('out/v1335-export/materials/11.bin',dtype='u1',mode='r');c=json.loads(Path('out/v1338-stills/3840/11/0153.v1337.json').read_text());cam=np.array(c['matrix_world']);origin=np.array(m['camera'][12:15]);pos=cam[:3,3];fp=3840*c['lens']/36
pixels=[(815,774),(558,657),(291,550),(1149,731)]
def world(p):return np.c_[p[:,0]+origin[0],p[:,2]+origin[1],origin[2]-p[:,1]]
O=world(pos[None])[0];ds=[]
for x,y in pixels:
 d=cam[:3,:3]@np.array([(x*2.4-1920)/fp,(1080-y*2.4)/fp,-1]);ds.append(np.array([d[0],d[2],-d[1]]));
best=[(float('inf'),None)]*len(ds)
def read(s,w,t='f4'):return np.frombuffer(buf,t,s[1],s[0]).reshape(-1,w)
for mi,(vs,fs,ins,name,_) in enumerate(m['meshes']):
 if name.startswith(('foliage','bark')) or name in ('waterAbsorb','shoreWet','custom'):continue
 p=read(vs,6)[:,:3];f=read(fs,3,'i4')
 for ri,row in enumerate(read(ins,19)):
  mat=row[:16].reshape(4,4);q=p@mat[:3,:3]+mat[3,:3];lo=q.min(0);hi=q.max(0)
  for k,d in enumerate(ds):
   aa=(lo-O)/d;bb=(hi-O)/d
   if np.minimum(aa,bb).max()>np.maximum(aa,bb).min():continue
   tri=q[f];e1=tri[:,1]-tri[:,0];e2=tri[:,2]-tri[:,0];h=np.cross(d,e2);det=(e1*h).sum(1);valid=np.abs(det)>1e-8;inv=np.divide(1,det,out=np.zeros_like(det),where=valid);s=O-tri[:,0];u=inv*(s*h).sum(1);qq=np.cross(s,e1);v=inv*(qq*d).sum(1);t=inv*(e2*qq).sum(1);valid &= (u>=0)&(v>=0)&(u+v<=1)&(t>0)
   if valid.any():
    idx=np.where(valid)[0][np.argmin(t[valid])];val=float(t[idx])
    if val<best[k][0]:best[k]=(val,{'mesh':mi,'name':name,'instance':ri,'face':int(idx),'point':(O+val*d).tolist(),'bounds':[lo.tolist(),hi.tolist()]})
print(json.dumps(list(zip(pixels,best)),indent=2))
