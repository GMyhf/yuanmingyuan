"""Conforming shoreline refinement and continuous signed bank profile, CPU only."""
from pathlib import Path
import numpy as np,json,hashlib,sys
ROOT=Path(sys.argv[1] if len(sys.argv)>1 else 'out/v1348/assets-final')
CFG=json.loads((ROOT/'distance.json').read_text())
FIELD=np.memmap(ROOT/'distance.bin',dtype='<f4',mode='r',shape=(CFG['height'],CFG['width']))
OCC=json.loads(Path('out/v1337/occupancy/map.json').read_text())
CLEAR=np.memmap('out/v1337/occupancy/clearance.bin',dtype='<f4',mode='r',shape=(OCC['height'],OCC['width']))
def smooth(v,a,b):
 t=np.clip((v-a)/(b-a),0,1);return t*t*(3-2*t)
def distance(p):
 u=(p[:,0]-CFG['box'][0])/CFG['cell'];v=(p[:,2]-CFG['box'][1])/CFG['cell'];i=np.clip(np.floor(u).astype(int),0,CFG['width']-2);j=np.clip(np.floor(v).astype(int),0,CFG['height']-2);a=np.clip(u-i,0,1);b=np.clip(v-j,0,1)
 return FIELD[j,i]*(1-a)*(1-b)+FIELD[j,i+1]*a*(1-b)+FIELD[j+1,i]*(1-a)*b+FIELD[j+1,i+1]*a*b

def scope(p):
 x,z=p[:,0],p[:,2]
 return smooth(x,1825,1835)*(1-smooth(x,1912,1922))*smooth(z,-266,-256)*(1-smooth(z,-170,-156))
def clear(p):
 i=np.clip(((p[:,0]-OCC['box'][0])/OCC['cell']).astype(int),0,OCC['width']-1);j=np.clip(((p[:,2]-OCC['box'][1])/OCC['cell']).astype(int),0,OCC['height']-1);return CLEAR[j,i]
def edges(f):return np.stack((f[:,[0,1]],f[:,[1,2]],f[:,[2,0]]),axis=1)
def canonical(e):return np.sort(e,axis=-1)
def boundary(p,f):
 e=canonical(edges(f).reshape(-1,2));u,c=np.unique(e,axis=0,return_counts=True);q=p[u[c==1]];q=np.round(q,5)
 return sorted(tuple(sorted(tuple(v) for v in pair)) for pair in q)
def refine(p,f):
 p=p.copy();f=f.copy();parent=np.arange(len(f));history=[]
 for step in range(7):
  center=p[f].mean(1);d=distance(center);selected=(scope(center)>0)&(abs(d)<10)&(clear(center)>2)
  e=np.unique(canonical(edges(f[selected]).reshape(-1,2)),axis=0)
  all_edges,edge_counts=np.unique(canonical(edges(f).reshape(-1,2)),axis=0,return_counts=True);open_edges=all_edges[edge_counts==1];nbase=len(p);open_keys=open_edges[:,0].astype('i8')*nbase+open_edges[:,1];keys=e[:,0].astype('i8')*nbase+e[:,1];e=e[~np.isin(keys,open_keys)]
  length=np.linalg.norm(p[e[:,0]][:,[0,2]]-p[e[:,1]][:,[0,2]],axis=1);e=e[length>.65]
  if not len(e):break
  n=len(p);keys=e[:,0].astype('i8')*n+e[:,1];order=np.argsort(keys);keys=keys[order];e=e[order];newids=np.arange(n,n+len(e));p=np.r_[p,(p[e[:,0]]+p[e[:,1]])*.5]
  ee=canonical(edges(f));fk=ee[:,:,0].astype('i8')*n+ee[:,:,1];idx=np.searchsorted(keys,fk);valid=(idx<len(keys))&(keys[np.minimum(idx,len(keys)-1)]==fk);mids=np.where(valid,newids[np.minimum(idx,len(keys)-1)],-1);affected=np.where(valid.any(1))[0];keep=~valid.any(1);newf=[];newparent=[]
  for fi in affected:
   verts=list(f[fi]);mid=list(mids[fi]);count=sum(x>=0 for x in mid)
   if count==3:
    a,b,c=verts;ab,bc,ca=mid;tri=[(a,ab,ca),(ab,b,bc),(ca,bc,c),(ab,bc,ca)]
   elif count==1:
    j=next(k for k,v in enumerate(mid) if v>=0);a,b,c=verts[j:]+verts[:j];m=mid[j];tri=[(a,m,c),(m,b,c)]
   else:
    j=next(k for k in range(3) if mid[k]>=0 and mid[(k+1)%3]>=0);a,b,c=verts[j:]+verts[:j];ab,bc=mid[j],mid[(j+1)%3];tri=[(b,bc,ab),(a,ab,c),(ab,bc,c)]
   newf.extend(tri);newparent.extend([parent[fi]]*len(tri))
  f=np.r_[f[keep],np.array(newf,dtype='i4')];parent=np.r_[parent[keep],newparent];history.append({'round':step,'split_edges':len(e),'faces':len(f)})
 else:raise RuntimeError('Refinement did not converge')
 return p,f,parent,history

def build():
 src=Path('out/v1339-source');m=json.loads((src/'11.json').read_text());buf=np.memmap(src/'11.bin',mode='r',dtype='u1')
 def read(s,w,t='f4'):return np.frombuffer(buf,t,s[1],s[0]).reshape(-1,w)
 roots=[];stones=[]
 for e in m['meshes']:
  if not e[3].startswith(('bark','foliage','stoneQingshi')):continue
  pts=read(e[2],19)[:,12:15];mask=(pts[:,0]>1815)&(pts[:,0]<1930)&(pts[:,2]>-275)&(pts[:,2]<-145)
  (stones if e[3].startswith('stone') else roots).extend(pts[mask].tolist())
 # Supplemental roots are actual frozen landscape placements; source x/z are unchanged by ground ray tests.
 landscape=json.loads(Path('out/v1344/assets-clean/landscape.json').read_text())
 for kind in ['trees','shrubs']:
  for row in landscape[kind]:
   p=row['position']
   if 1815<p[0]<1930 and -275<p[2]<-145:roots.append(p)
 for row in json.loads(Path('out/v1334/assets/understory.json').read_text())['candidates']:
  if 1815<row[0]<1930 and -275<row[2]<-145:roots.append(row[:3])
 roots=np.unique(np.round(np.array(roots),4),axis=0);stones=np.array(stones)
 outputs=[];oldall=[];newall=[];newfaces=[];counter=0
 for mi,(vs,fs,ins,name,_) in enumerate(m['meshes']):
  if name!='terrainGround':continue
  pp=read(vs,6)[:,:3];ff=np.load(ROOT/'source38-validated-faces.npy') if mi==38 else read(fs,3,'i4');rows=read(ins,19)
  for ri,row in enumerate(rows):
   mat=row[:16].reshape(4,4);old=(pp@mat[:3,:3]+mat[3,:3]).astype('f8');center=old[ff].mean(1)
   if not ((scope(center)>0)&(abs(distance(center))<9)).any():continue
   p,f,parent,history=refine(old,ff);d=distance(p);blend=scope(p)*smooth(d,-7,-2)*(1-smooth(d,3,8))*smooth(clear(p),2,4)
   for rp in roots:blend*=smooth(np.linalg.norm(p[:,[0,2]]-rp[[0,2]],axis=1),2.,4.)
   for rp in stones:blend*=smooth(np.linalg.norm(p[:,[0,2]]-rp[[0,2]],axis=1),1.2,2.5)
   original_normals=np.cross(old[ff][:,1]-old[ff][:,0],old[ff][:,2]-old[ff][:,0]);skirts=np.abs(original_normals[:,1])<1e-10;blend[np.unique(f[skirts[parent]])]=0
   oldheight=p[:,1].copy();p[:,1]=(1-blend)*oldheight+blend*(.18*d)
   changed=np.abs(p[:,1]-oldheight)>1e-8;subdiv=(f>=len(old)).any(1);affected_parent=np.unique(parent[subdiv|changed[f].any(1)])
   keep=np.isin(parent,affected_parent);patchf=f[keep];ids,inverse=np.unique(patchf,return_inverse=True);patchp=p[ids];patchf=inverse.reshape(-1,3);oldtri=old[ff[affected_parent]]
   # The replacement has the identical outer boundary, including original heights.
   oldids,oldinverse=np.unique(ff[affected_parent],return_inverse=True)
   assert boundary(old[oldids],oldinverse.reshape(-1,3))==boundary(patchp,patchf),'Patch seam mismatch'
   area0=np.abs(np.cross(oldtri[:,1]-oldtri[:,0],oldtri[:,2]-oldtri[:,0])[:,1]).sum()/2
   tri=patchp[patchf];area1=np.abs(np.cross(tri[:,1]-tri[:,0],tri[:,2]-tri[:,0])[:,1]).sum()/2
   assert abs(area0-area1)<1e-4
   normals=np.cross(tri[:,1]-tri[:,0],tri[:,2]-tri[:,0]);original_normals=np.cross(old[ff][:,1]-old[ff][:,0],old[ff][:,2]-old[ff][:,0]);regular=np.abs(original_normals[parent[keep],1])>1e-10;assert np.all(normals[regular,1]*original_normals[parent[keep][regular],1]>0),'Winding changed'
   oldall.append(oldtri);newall.append(patchp);newfaces.append(patchf+counter);counter+=len(patchp)
   outputs.append({'source_mesh':mi,'instance':ri,'removed_faces':len(oldtri),'replacement_faces':len(patchf),'replacement_vertices':len(patchp),'max_abs_height_change_m':float(np.abs(p[:,1]-oldheight).max()),'boundary_identical':True,'xz_area_error_m2':float(area1-area0),'refinement':history})
 assert outputs
 np.savez_compressed(ROOT/'patch.npz',old_triangles=np.concatenate(oldall),vertices=np.concatenate(newall),faces=np.concatenate(newfaces).astype('i4'),distance=distance(np.concatenate(newall)),scope=scope(np.concatenate(newall)))
 report={'patches':outputs,'roots_protected':len(roots),'stone_centers_protected':len(stones),'root_profile':'No height changes within2m of existing source/supplemental roots; fade2–4m.','profile':'signed .18m/m slope around exact shoreline, blended to original terrain at−7/+8m; water mesh untouched','minimum_refinement_target_m':.65,'source_sha256':hashlib.sha256((src/'11.json').read_bytes()).hexdigest(),'vertices':counter,'faces':sum(len(f) for f in newfaces),'removed_faces':sum(len(x) for x in oldall)}
 (ROOT/'geometry-validation.json').write_text(json.dumps(report,indent=2)+'\n');print(json.dumps(report,indent=2))
if __name__=='__main__':build()
