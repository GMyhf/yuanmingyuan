"""Swap a few existing tree meshes, keeping roots, transforms, materials and sightlines."""
from pathlib import Path
import bpy,numpy as np,json,hashlib
from itertools import product

def apply(scene,origin):
    from v1339_shore import apply as baseline
    audit=baseline(scene,origin);r=Path('out/v1342/assets');cfg=json.loads((r/'selection.json').read_text());info={x['name']:x for x in json.loads(Path('out/v1331/assets/vegetation.json').read_text())};variants=json.loads((r/'variants.json').read_text())
    with bpy.data.libraries.load(str(r/'crowns.blend'),link=False) as (_,d):d.objects=[v['name'] for v in variants['variants']]
    meshes=[o.data for o in d.objects];lo=np.array(info['broad_mid']['min']);hi=np.array(info['broad_mid']['max']);camera=json.loads(Path('out/v1339-stills/3840/11/0153.v1337.json').read_text());iv=np.linalg.inv(np.array(camera['matrix_world']));fp=1600*camera['lens']/36
    trees=[o for o in scene.objects if o.type=='MESH' and o.name.startswith(('V1331 ','V1337 ','V1334 understory'))]
    def transform_hash():
        h=hashlib.sha256()
        for o in sorted(trees,key=lambda o:o.name):h.update(o.name.encode());h.update(np.asarray(o.matrix_world,dtype='<f4').tobytes())
        return h.hexdigest()
    bpy.context.view_layer.update()
    before=transform_hash();used=set();changes=[];skipped=[]
    for k,row in enumerate(cfg['trees']):
        target=np.array(row['root']);matches=[]
        for o in trees:
            if not o.name.startswith('V1331 broad_mid') or o.name in used:continue
            root=np.array([o.location.x+origin[0],o.location.z+lo[2]*o.scale.z+origin[1],origin[2]-o.location.y])
            if np.linalg.norm(root-target)<.012:matches.append((o,root))
        assert len(matches)==1,(row,len(matches));o,root=matches[0];used.add(o.name)
        corners=np.array(list(product(*zip(lo,hi))));q=np.c_[corners,np.ones(8)]@np.array(o.matrix_world).T@iv.T;uv=np.c_[800+fp*q[:,0]/-q[:,2],450-fp*q[:,1]/-q[:,2]];xmin,ymin=uv.min(0);xmax,ymax=uv.max(0)
        protected=[(560,300,1370,610),(924,646,982,711)]
        if any(xmin<b and xmax>a and ymin<d and ymax>c for a,c,b,d in protected):
            skipped.append({'object':o.name,'reason':'Conservative projected envelope overlaps protected architecture view','root':root.tolist(),'bounds':[xmin,ymin,xmax,ymax]});continue
        old=o.data;new=meshes[k%len(meshes)].copy();material_indices=np.empty(len(new.polygons),'i4');new.polygons.foreach_get('material_index',material_indices);new.materials.clear()
        for mat in old.materials:new.materials.append(mat)
        new.polygons.foreach_set('material_index',material_indices)
        restored=np.empty(len(new.polygons),'i4');new.polygons.foreach_get('material_index',restored);assert np.array_equal(material_indices,restored)
        p=np.empty((len(new.vertices),3),'f4');new.vertices.foreach_get('co',p.ravel());assert (p.min(0)>=lo-1e-5).all() and (p.max(0)<=hi+1e-5).all()
        before_matrix=np.array(o.matrix_world);o.data=new;assert np.array_equal(before_matrix,np.array(o.matrix_world))
        changes.append({'object':o.name,'root':root.tolist(),'variant':k%len(meshes),'before_faces':len(old.polygons),'after_faces':len(new.polygons),'projected_envelope':[xmin,ymin,xmax,ymax],'materials_reused':[m.name for m in new.materials],'same_matrix':True,'old_envelope_preserved':True,'material_face_indices_restored':True,'material_index_counts':{str(i):int((restored==i).sum()) for i in np.unique(restored)}})
    assert 4<=len(changes)<=8,len(changes);after=transform_hash();assert before==after
    audit['v1342_crowns']={'changed':changes,'skipped':skipped,'all_tree_transforms_before':before,'all_tree_transforms_after':after,'scope':'Only selected original broad_mid mesh data changed; no extra trees, new planting, changed roots or lights','baseline':'V13.39; no V13.40/41 shoreline geometry','variant_source':variants,'protected_architecture_preview_rectangles':protected}
    return audit
