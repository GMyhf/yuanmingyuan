"""Restore project-generated plaque atlases on matching original triangles."""
from pathlib import Path
from functools import lru_cache
import json,numpy as np

def key(p):return tuple(sorted(tuple(v) for v in np.rint(np.asarray(p,dtype=float)*1000).astype(np.int64)))
@lru_cache(None)
def atlas_data():
    root=Path('out/v1332/assets');data=json.loads((root/'plaques.json').read_text());lookup={}
    for page in data['pages']:
        for tri in page['triangles']:
            lookup[key(tri['positions'])]=(page['atlas'],tri['positions'],tri['uv'])
    return lookup

@lru_cache(None)
def candidates():
    records=list(atlas_data().values());p=np.array([r[1] for r in records]);normal=np.cross(p[:,1]-p[:,0],p[:,2]-p[:,0]);normal/=np.maximum(np.linalg.norm(normal,axis=1)[:,None],1e-12)
    return records,p,p.mean(1),normal

def lookup_triangle(p):
    record=atlas_data().get(key(p))
    if record is not None:return record,'exact'
    records,vertices,centers,normals=candidates();n=np.cross(p[1]-p[0],p[2]-p[0]);n/=max(np.linalg.norm(n),1e-12)
    possible=np.where((np.linalg.norm(centers-p.mean(0),axis=1)<.12)&(np.abs(normals@n)>.98))[0]
    for i in possible:
        distances=np.linalg.norm(p[:,None]-vertices[i][None,:],axis=2);mapping=distances.argmin(1)
        if len(set(mapping))==3 and distances[np.arange(3),mapping].max()<.12:return records[i],'bounded_uv_transfer'
    return None,None

def restore(positions,faces,origin):
    import bpy
    from mathutils import Matrix
    lookup=atlas_data();groups={};remaining=[]
    for face in faces:
        p=positions[face];record,match_kind=lookup_triangle(p)
        if record is None:remaining.append(face);continue
        atlas,old,uv=record;old=np.array(old);mapping=np.linalg.norm(p[:,None]-old[None,:],axis=2).argmin(1)
        assert len(set(mapping))==3
        groups.setdefault(atlas,[]).append((p-origin,np.array(uv)[mapping]))
    for atlas,rows in groups.items():
        verts=np.vstack([p for p,uv in rows]);uvs=np.vstack([uv for p,uv in rows]);m=bpy.data.meshes.new('Recovered original plaque UV');m.from_pydata(verts.tolist(),[],np.arange(len(verts)).reshape(-1,3).tolist());layer=m.uv_layers.new();layer.data.foreach_set('uv',uvs.ravel())
        name='Recovered plaque '+atlas;mat=bpy.data.materials.get(name)
        if mat is None:
            mat=bpy.data.materials.new(name);mat.use_nodes=True;mat['family']='flicker-plaque';tr=mat.node_tree;bs=tr.nodes.get('Principled BSDF')
            tex=tr.nodes.new('ShaderNodeTexImage');tex.image=bpy.data.images.load(str(Path('out/v1332/assets')/atlas),check_existing=True);tex.interpolation='Linear';tr.links.new(tex.outputs['Color'],bs.inputs['Base Color']);bs.inputs['Roughness'].default_value=.45
            sep=tr.nodes.new('ShaderNodeSeparateColor');tr.links.new(tex.outputs[0],sep.inputs[0]);sub=tr.nodes.new('ShaderNodeMath');sub.operation='SUBTRACT';tr.links.new(sep.outputs['Red'],sub.inputs[0]);tr.links.new(sep.outputs['Blue'],sub.inputs[1]);r=tr.nodes.new('ShaderNodeMapRange');r.clamp=True;r.inputs['From Min'].default_value=.08;r.inputs['From Max'].default_value=.20;tr.links.new(sub.outputs[0],r.inputs[0]);tr.links.new(r.outputs[0],bs.inputs['Metallic'])
        m.materials.append(mat);ob=bpy.data.objects.new(name,m);bpy.context.scene.collection.objects.link(ob);ob.matrix_world=Matrix.Rotation(np.pi/2,4,'X')
    print('V1332_PLAQUE_TRIANGLES',sum(len(x) for x in groups.values()),'unmatched',len(remaining),flush=True)
    return np.asarray(remaining,dtype=np.int32).reshape(-1,3)
