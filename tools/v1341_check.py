from pathlib import Path
import json,numpy as np,collections
src=Path('out/v1339-source');dst=Path('out/v1341-source-v3');a=np.memmap(src/'11.bin',dtype='u1',mode='r');b=np.memmap(dst/'11.bin',dtype='u1',mode='r');old=json.loads((src/'11.json').read_text());new=json.loads((dst/'11.json').read_text());assert np.array_equal(a,b[:len(a)])
def instances(m,buf):
 c=collections.Counter()
 for v,f,s,n,_ in m['meshes']:
  for row in np.frombuffer(buf,'f4',s[1],s[0]).reshape(-1,19):c[(tuple(v),tuple(f),n,row.tobytes())]+=1
 return c
x=instances(old,a);y=instances(new,b);removed=x-y;added=y-x;assert sum(removed.values())==20 and sum(added.values())==26
assert all(k[2]=='stoneQingshi-V1339' for k in [*removed,*added]);assert old['camera']==new['camera'];d=json.loads((dst/'structure-validation.json').read_text())
for course,parts in d['courses'].items():assert parts[0][0]==0 and abs(parts[-1][1]-d['length_m'])<1e-8 and all(abs(a[1]-b[0])<1e-8 for a,b in zip(parts,parts[1:]))
assert all(np.linalg.det(np.frombuffer(k[3],dtype='f4')[:16].reshape(4,4)[:3,:3])>0 for k in added)
d.update(source_prefix_unchanged=True,other_instance_multiset_unchanged=True,removed_count=20,added_count=26,course_interval_coverage='continuous',positive_transform_handedness=True,scope_note='Interval/bounds checks are not an exact contact simulation; near-view inspection required.');(dst/'structure-validation.json').write_text(json.dumps(d,indent=2));print('V1341_SCOPE_PASSED',20,26)
