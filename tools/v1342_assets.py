"""CPU-only high-detail crown variants, constrained to the old prototype envelope."""
from pathlib import Path
import bpy,numpy as np,json,hashlib
r=Path('out/v1342/assets');assert not (r/'crowns.blend').exists()
info={x['name']:x for x in json.loads(Path('out/v1331/assets/vegetation.json').read_text())}
with bpy.data.libraries.load('out/v1331/assets/vegetation.blend',link=False) as (_,d):d.objects=['broad_high']
source=d.objects[0];p=np.empty((len(source.data.vertices),3),'f4');source.data.vertices.foreach_get('co',p.ravel());lo=np.array(info['broad_mid']['min']);hi=np.array(info['broad_mid']['max']);oldlo=p.min(0);oldhi=p.max(0);base=(p-oldlo)/(oldhi-oldlo)*(hi-lo)+lo
u=(base[:,2]-lo[2])/(hi[2]-lo[2]);w=np.clip((u-.28)/.72,0,1);w=w*w*(3-2*w);objects=[];audit=[]
for i,(twist,bend,stretch) in enumerate([(.16,.12,.06),(-.18,-.10,-.04),(.09,-.14,.03)]):
 factor=1.
 for _ in range(10):
  a=twist*w*factor;c=np.cos(a);s=np.sin(a);q=base.copy();q[:,0]=(base[:,0]*c-base[:,1]*s)*(1+stretch*w*factor)+bend*w*factor;q[:,1]=(base[:,0]*s+base[:,1]*c)*(1-stretch*.7*w*factor)
  clipped=((q<lo)|(q>hi)).any(1).mean()
  if clipped<.012:break
  factor*=.6
 q=np.clip(q,lo,hi);assert np.max(np.abs(q[u<.28]-base[u<.28]))<1e-6
 o=bpy.data.objects.new(f'V1342 crown {i}',source.data.copy());o.data.vertices.foreach_set('co',q.astype('f4').ravel());o.data.update()
 if o.data.has_custom_normals:o.data.normals_split_custom_set_from_vertices(np.zeros_like(q).tolist())
 objects.append(o);audit.append({'name':o.name,'vertices':len(q),'faces':len(o.data.polygons),'clip_fraction':float(clipped),'warp_factor':factor,'min':q.min(0).tolist(),'max':q.max(0).tolist(),'root_zone_unchanged_from_normalized_high_mesh':True})
bpy.data.libraries.write(str(r/'crowns.blend'),set(objects),fake_user=True)
(r/'variants.json').write_text(json.dumps({'variants':audit,'source':'out/v1331/assets/vegetation.blend:broad_high','old_prototype':'broad_mid','materials':'Runtime reuses original target materials; no lighting/color changes','method':'Restore source high-detail leaves and branches; crown-only smooth twist/bend; preserve old prototype bounds and root zone','new_foliage_or_trees_generated':False},indent=2));print('CROWN_VARIANTS',[(x['name'],x['faces'],round(x['clip_fraction'],4),x['warp_factor']) for x in audit])
