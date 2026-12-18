"""Prepare existing, licensed assets on CPU. Do not overwrite previous assets."""
from pathlib import Path
import bpy,numpy as np,json,hashlib,shutil
r=Path('out/v1331/assets');r.mkdir(parents=True,exist_ok=True);dest=r/'vegetation.blend';assert not dest.exists()
objects=[]
def load(path,names):
 with bpy.data.libraries.load(path,link=False) as (_,dst):dst.objects=names
 return dst.objects
high=load('out/v92/assets/tree.blend',['tree_small_02_LOD1'])[0];high.name='broad_high';objects.append(high)
mid=load('out/v1328/assets/tree-review.blend',['Review broadleaf tree'])[0];mid.name='broad_mid';objects.append(mid)
far=mid.copy();far.data=mid.data.copy();far.name='broad_far';bpy.context.collection.objects.link(far)
bpy.context.view_layer.objects.active=far;far.select_set(True);mod=far.modifiers.new('Distant shared mesh','DECIMATE');mod.ratio=.24;bpy.ops.object.modifier_apply(modifier=mod.name);objects.append(far)
for level in (1,2):
 for key,o in zip('abc',load('out/v111/assets/fir_tree_01.blend',[f'fir_tree_01_{k}_LOD{level}' for k in 'abc'])):
  o.name=f'conifer_{"high" if level==1 else "far"}_{key}';objects.append(o)
for key,o in zip('ab',load('out/v111/assets/shrub_04.blend',[f'shrub_04_{k}_LOD2' for k in 'ab'])):
 o.name=f'shrub_{key}';objects.append(o)
for key,o in zip('ab',load('out/v111/assets/grass_bermuda_01.blend',[f'grass_bermuda_01_small_{k}' for k in 'ab'])):
 o.name=f'grass_{key}';objects.append(o)
for im in bpy.data.images:
 if not im.filepath or im.packed_file:continue
 candidates=[Path('out/v111/assets/textures')/Path(im.filepath).name,Path('out/v92/assets/textures')/Path(im.filepath).name]
 found=next((p for p in candidates if p.is_file()),None)
 if found:im.filepath=str(found.resolve());im.pack()
 else:raise RuntimeError('Missing texture '+im.filepath)
bpy.data.libraries.write(str(dest),set(objects),fake_user=True)
report=[]
for o in objects:
 p=np.empty((len(o.data.vertices),3));o.data.vertices.foreach_get('co',p.ravel())
 report.append({'name':o.name,'vertices':len(p),'faces':len(o.data.polygons),'min':p.min(0).tolist(),'max':p.max(0).tolist()})
(r/'vegetation.json').write_text(json.dumps(report,indent=2))
for src,name in [('out/v92/assets/base.obj','human-base.obj'),('out/v12/library/leafy_grass/Diffuse.jpg','ground-diffuse.jpg'),('out/v12/library/chinese_cedar_bark/Diffuse.jpg','bark-diffuse.jpg'),('out/v12/library/chinese_cedar_bark/nor_gl.jpg','bark-normal.jpg')]:shutil.copy2(src,r/name)
(r/'asset-provenance.json').write_text(json.dumps({'sources':['out/v92/assets/tree.blend','out/v1328/assets/tree-review.blend','out/v111/assets/fir_tree_01.blend','out/v111/assets/shrub_04.blend','out/v111/assets/grass_bermuda_01.blend','out/v92/assets/base.obj','out/v12/library/leafy_grass','out/v12/library/chinese_cedar_bark'],'license_records':['refs/V92-GUIDE.md','refs/V111.md','refs/V12-assets.csv'],'historical_scope':'Visual assets only; no claim that these are surveyed original species or historical people','files':{p.name:hashlib.sha256(p.read_bytes()).hexdigest() for p in r.iterdir() if p.is_file()}},indent=2))
print('ASSETS_READY',[(x['name'],x['faces']) for x in report],flush=True)
