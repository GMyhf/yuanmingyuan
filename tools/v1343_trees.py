"""Three source-root-preserving architecture replacements; no V13.42 geometry promotion."""
from pathlib import Path
import bpy,numpy as np,json,hashlib
from itertools import product
ROOT=Path('out/v1343/assets-v3')
def load_models():
    report=json.loads((ROOT/'trees.json').read_text())
    with bpy.data.libraries.load(str(ROOT/'trees.blend'),link=False) as (_,d):d.objects=[x['name'] for x in report['models']]
    return d.objects,report

def use_original_materials(mesh,original):
    ids=np.empty(len(mesh.polygons),'i4');mesh.polygons.foreach_get('material_index',ids);mesh.materials.clear()
    for mat in original:mesh.materials.append(mat)
    mesh.polygons.foreach_set('material_index',ids);check=np.empty_like(ids);mesh.polygons.foreach_get('material_index',check);assert np.array_equal(ids,check)
    return {str(i):int((ids==i).sum()) for i in np.unique(ids)}

def apply(scene,origin):
    from v1339_shore import apply as baseline
    audit=baseline(scene,origin);models,report=load_models();targets=json.loads((ROOT/'selection.json').read_text())['trees'];info={x['name']:x for x in json.loads(Path('out/v1331/assets/vegetation.json').read_text())};lo=np.array(info['broad_mid']['min']);hi=np.array(info['broad_mid']['max']);camera=json.loads(Path('out/v1339-stills/3840/11/0153.v1337.json').read_text());iv=np.linalg.inv(np.array(camera['matrix_world']));fp=1600*camera['lens']/36
    trees=[o for o in scene.objects if o.type=='MESH' and o.name.startswith(('V1331 ','V1337 ','V1334 understory'))];bpy.context.view_layer.update()
    def digest():
        h=hashlib.sha256()
        for o in sorted(trees,key=lambda x:x.name):h.update(o.name.encode());h.update(np.asarray(o.matrix_world,dtype='<f4').tobytes())
        return h.hexdigest()
    before=digest();changes=[]
    for k,row in enumerate(targets):
        matches=[]
        for o in trees:
            if not o.name.startswith('V1331 broad_mid'):continue
            root=np.array([o.location.x+origin[0],o.location.z+lo[2]*o.scale.z+origin[1],origin[2]-o.location.y])
            if np.linalg.norm(root-np.array(row['root']))<.012:matches.append((o,root))
        assert len(matches)==1,(k,len(matches));o,root=matches[0];old=o.data;matrix=np.array(o.matrix_world);corners=np.array(list(product(*zip(lo,hi))));q=np.c_[corners,np.ones(8)]@matrix.T@iv.T;uv=np.c_[800+fp*q[:,0]/-q[:,2],450-fp*q[:,1]/-q[:,2]];xmin,ymin=uv.min(0);xmax,ymax=uv.max(0)
        assert not any(xmin<b and xmax>a and ymin<d and ymax>c for a,c,b,d in [(560,300,1370,610),(924,646,982,711)]),'Protected architecture view'
        mesh=models[k].data.copy();counts=use_original_materials(mesh,old.materials);p=np.empty((len(mesh.vertices),3),'f4');mesh.vertices.foreach_get('co',p.ravel());assert (p.min(0)>=lo-1e-5).all() and (p.max(0)<=hi+1e-5).all();assert abs(p[:,2].min()-lo[2])<1e-5
        o.data=mesh;assert np.array_equal(matrix,np.array(o.matrix_world));changes.append({'object':o.name,'root':root.tolist(),'profile':report['models'][k]['profile'],'projected_envelope':[xmin,ymin,xmax,ymax],'before_faces':len(old.polygons),'after_faces':len(mesh.polygons),'material_face_counts':counts,'materials_reused':[m.name for m in mesh.materials],'root_and_matrix_unchanged':True,'old_envelope_preserved':True})
    after=digest();assert before==after and len(changes)==3
    audit['v1343_trees']={'changed':changes,'all_tree_transforms_before':before,'all_tree_transforms_after':after,'models':report,'scope':'3 existing roots only; V13.39 baseline; no V13.40–42 geometry promoted','new_planted_trees':0}
    return audit
