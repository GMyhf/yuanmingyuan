"""Keep frozen shot11 geometry except regenerated crossing paths; attach matched source attributes."""
from pathlib import Path
import numpy as np,json,hashlib,shutil,collections
oldroot=Path('out/cycles');newroot=Path('out/v1335-export/baseline');out=Path('out/v1335-export')
old=json.loads((oldroot/'11.json').read_text());new=json.loads((newroot/'11.json').read_text());ob=np.memmap(oldroot/'11.bin',mode='r',dtype='u1');nb=np.memmap(newroot/'11.bin',mode='r',dtype='u1')
assert np.max(np.abs(np.array(old['camera'])-new['camera']))<1e-9 and old['fov']==new['fov']
def unpack(buf,spec,n,typ='f4'):return np.frombuffer(buf,typ,spec[1],spec[0]).reshape(-1,n)
def key(buf,e):
 v,f,i,name,_=e;h=hashlib.sha256();h.update(unpack(buf,v,6)[:,:3].tobytes());h.update(unpack(buf,f,3,'u4').tobytes());h.update(unpack(buf,i,19)[:,:16].tobytes());return name,h.hexdigest()
def boundskey(buf,e):
 v,f,i,name,_=e;p=unpack(buf,v,6)[:,:3];rows=unpack(buf,i,19);bounds=[]
 for r in rows:
  m=r[:16].reshape(4,4);q=p@m[:3,:3]+m[3,:3];bounds.extend(np.round(np.r_[q.min(0),q.max(0)],3).tolist())
 return name,tuple(bounds)
lookup=collections.defaultdict(list);path_lookup=collections.defaultdict(list)
for j,e in enumerate(new['meshes']):
 lookup[key(nb,e)].append(j)
 if e[3]=='brick-path':path_lookup[boundskey(nb,e)].append(j)
match={};replacements={};missing=[]
for j,e in enumerate(old['meshes']):
 ks=key(ob,e);c=lookup.get(ks,[])
 if c:match[j]=c[0]
 elif e[3]=='brick-path':
  candidates=path_lookup[boundskey(ob,e)];assert len(candidates)==1,('ambiguous regenerated path',j,candidates);replacements[j]=candidates[0]
 else:missing.append({'index':j,'name':e[3],'triangles':e[1][1]//3})
assert replacements,'No regenerated changed crossing geometry found'
geometry=out/'geometry';geometry.mkdir(exist_ok=True);assert not (geometry/'11.json').exists()
shutil.copyfile(oldroot/'11.bin',geometry/'11.bin');gm=json.loads(json.dumps(old));gm.pop('attributes',None);gm['format_version']=2
with (geometry/'11.bin').open('ab') as file:
 def pack(spec):
  offset=file.tell();file.write(nb[spec[0]:spec[0]+spec[1]*4].tobytes());return [offset,spec[1]]
 for j,k in replacements.items():
  e=new['meshes'][k];gm['meshes'][j]=[pack(e[0]),pack(e[1]),pack(e[2]),e[3],e[4]]
(geometry/'11.json').write_text(json.dumps(gm))
materials=out/'materials';materials.mkdir(exist_ok=True);assert not (materials/'11.json').exists();shutil.copyfile(geometry/'11.bin',materials/'11.bin');mm=json.loads(json.dumps(gm));mm['attributes']={};coverage=collections.defaultdict(lambda:[0,0])
with (materials/'11.bin').open('ab') as file:
 for j,e in enumerate(mm['meshes']):
  k=match.get(j,replacements.get(j));name=e[3]
  if name.startswith(('tile-','lacquer-','brick-','marble-')):
   coverage[name][1]+=e[0][1]//6
   if k is None:continue
   rec=new.get('attributes',{}).get(str(new['meshes'][k][0][0]));assert rec is not None,(j,k,name)
   rec=json.loads(json.dumps(rec))
   for a in ('aux','uv'):
    if a in rec:rec[a]['spec']=pack(rec[a]['spec'])
   mm['attributes'][str(e[0][0])]=rec;coverage[name][0]+=e[0][1]//6
(materials/'11.json').write_text(json.dumps(mm))
# All non-path meshes retain the old offsets/data exactly, including lake, buildings and terrain.
for j,e in enumerate(old['meshes']):
 if j not in replacements:assert e==gm['meshes'][j]
report={'camera_max_error':0,'fov_unchanged':True,'original_meshes':len(old['meshes']),'full_export_meshes':len(new['meshes']),'exact_geometry_matches':len(match),'regenerated_path_meshes':replacements,'unmatched_but_preserved_legacy_meshes':missing,'material_vertex_coverage':dict(coverage),'untouched_geometry_preserved':True,'source_generator':'src/sites/changchun/site.js; non-overlapping crossing paths','note':'Scoped re-export: replaces regenerated path meshes only, keeps all other frozen geometry. Matched UV/aux/uniforms attached independently; unmatched source meshes retain legacy shading.'}
(out/'source-validation.json').write_text(json.dumps(report,indent=2));print(json.dumps(report,indent=2))
