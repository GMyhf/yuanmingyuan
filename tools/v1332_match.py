"""Attribute ray-hit points to source mesh instances in the exported binary."""
from pathlib import Path
import json,numpy as np
for shot,frame in [(8,100),(5,94)]:
 j=json.load(open(f'out/cycles/{shot}.json'));binary=np.memmap(f'out/cycles/{shot}.bin',mode='r',dtype='u1');origin=np.array(j['camera'][12:15])
 rows=json.load(open(f'out/v1332-audit/probe-{shot}-{frame}.json'))
 def unpack(spec,w,t='f4'):return np.frombuffer(binary,t,spec[1],spec[0]).reshape(-1,w)
 for r in rows:
  if not r['hits']:continue
  hit=r['hits'][0];loc=np.array(hit['position']);point=np.array([loc[0],loc[2],-loc[1]])+origin;names=hit['object_source_names'].split(',');matches=[]
  for v,fs,ins,name,roof in j['meshes']:
   if name not in names:continue
   p=unpack(v,6)[:,:3];faces=unpack(fs,3,'i4')
   for ii,row in enumerate(unpack(ins,19)):
    m=row[:16].reshape(4,4);q=p@m[:3,:3]+m[3,:3]
    if np.any(point<q.min(0)-.004) or np.any(point>q.max(0)+.004):continue
    t=q[faces];a=t[:,0];u=t[:,1]-a;v=t[:,2]-a;w=point-a;normal=np.cross(u,v);nn=np.linalg.norm(normal,axis=1);dist=np.abs((w*normal).sum(1))/np.maximum(nn,1e-12)
    uu=(u*u).sum(1);uv=(u*v).sum(1);vv=(v*v).sum(1);wu=(w*u).sum(1);wv=(w*v).sum(1);den=uu*vv-uv*uv
    good=(dist<.004)&(np.abs(den)>1e-12);b=np.zeros(len(den));c=b.copy();b[good]=(wu[good]*vv[good]-wv[good]*uv[good])/den[good];c[good]=(wv[good]*uu[good]-wu[good]*uv[good])/den[good];good&=(b>=-.002)&(c>=-.002)&(b+c<=1.002)
    if good.any():matches.append({'source':name,'instance':ii,'distance_m':float(dist[good].min()),'position':m[3,:3].tolist()})
  hit['source_matches']=sorted(matches,key=lambda x:x['distance_m'])[:4]
 Path(f'out/v1332-audit/probe-{shot}-{frame}-attributed.json').write_text(json.dumps(rows,indent=2))
 print(shot,[(r['pixel'],[m['source'] for m in r['hits'][0].get('source_matches',[])]) for r in rows],flush=True)
