"""Rebuild the boatman's HM08 corner UVs on the posed head and both grips."""
from pathlib import Path
import bpy, hashlib, json, sys, zipfile
import numpy as np
from v1355_model import p,q,unit,joint,raw,body

code=Path(sys.argv[1])
assets=Path('out/v1358-assets')
archive=assets/'skins.zip'
assert hashlib.sha256(archive.read_bytes()).hexdigest()=='1613f1ef3afca53094511d26620ed7cf1d2dedc29ed3d384d60bdebe250698ae'
bpy.ops.wm.read_factory_settings(use_empty=True)
with bpy.data.libraries.load(str(code/'boatman.blend')) as (_,dst):dst.collections=['Boatman']
coll=dst.collections[0]
images=[]
with zipfile.ZipFile(archive) as z:
    for suffix in ('diffuse','NRM','SPEC'):
        name=f'Aksel_Skin_{suffix}.png'
        dest=assets/name
        dest.write_bytes(z.read('skins/mindfront_aksel_skin/'+name))
        im=bpy.data.images.load(str(dest.resolve()))
        if suffix!='diffuse':im.colorspace_settings.name='Non-Color'
        im.pack()
        images.append(im)
vt=np.array([line.split()[1:3] for line in raw.splitlines() if line.startswith('vt ')],float)
uvfaces=[[int(k.split('/')[1])-1 for k in line.split()[1:]] for line in raw.split('\ng body\n')[1].split('\ng ')[0].splitlines() if line.startswith('f ')]
lookup={tuple(sorted(face)):dict(zip(face,tex)) for face,tex in zip(body,uvfaces,strict=True)}
root=joint('hand')
u=unit(joint('finger-3-1')-root)
v=joint('finger-2-1')-joint('finger-5-1')
v=unit(v-u*(u@v))
x,y,z=((q-root)@np.stack([u,v,np.cross(u,v)]).T).T
hand=np.flatnonzero((x>-.24)&(x<2)&(abs(y)<1)&(abs(z)<.85)&(np.arange(len(q))<=13379))
head=np.flatnonzero((p[:,1]>5.6)&(abs(p[:,0])<1.1)&(np.arange(len(q))<=13379))
report={}
for o in coll.objects:
    if o.type!='MESH':continue
    if o.get('actor_role')=='coat' or o.name.startswith('Actor loose trousers'):
        mod=o.modifiers.new('Tailored silhouette','SUBSURF')
        mod.levels=mod.render_levels=1
    if o.get('actor_role')=='grip':ids=hand
    elif o.name.startswith('Actor anatomical head'):ids=head
    else:continue
    mesh=o.data
    assert len(ids)==len(mesh.vertices)
    coords=[]
    for f in mesh.polygons:
        original=ids[list(f.vertices)].tolist()
        mapping=lookup[tuple(sorted(original))]
        coords.extend(vt[mapping[i]] for i in original)
    uv=mesh.uv_layers.new(name='HM08')
    uv.data.foreach_set('uv',np.asarray(coords,'f').ravel())
    mat=mesh.materials[0].copy();mesh.materials[0]=mat
    tr=mat.node_tree
    bs=tr.nodes.get('Principled BSDF')
    diffuse,normal,spec=[tr.nodes.new('ShaderNodeTexImage') for _ in images]
    for n,im in zip((diffuse,normal,spec),images):n.image=im
    mix=tr.nodes.new('ShaderNodeMixRGB');mix.name='Skin variation'
    mix.inputs[0].default_value=.79
    tr.links.new(diffuse.outputs[0],mix.inputs[2])
    tr.links.new(mix.outputs[0],bs.inputs['Base Color'])
    n=tr.nodes.new('ShaderNodeNormalMap');n.inputs['Strength'].default_value=.37
    tr.links.new(normal.outputs[0],n.inputs['Color']);tr.links.new(n.outputs[0],bs.inputs['Normal'])
    tr.links.new(spec.outputs[0],bs.inputs['Specular IOR Level'])
    report[o.name]=dict(faces=len(mesh.polygons),uv_corners=len(coords))
assert len(report)==3
bpy.data.libraries.write(str(code/'cast.blend'),{coll},compress=True)
(code/'cast.json').write_text(json.dumps(report,indent=2))
print(report)
