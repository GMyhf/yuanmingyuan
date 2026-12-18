"""Fit independent author trees at three existing roots with uniform scaling and view guards."""
from pathlib import Path
import bpy,numpy as np,json,hashlib,math
from mathutils import Matrix,Vector
from itertools import product
ROOT=Path('out/v1344/assets-clean')

def apply(scene,origin):
    from v1339_shore import apply as baseline
    audit=baseline(scene,origin);cfg=json.loads((ROOT/'selection.json').read_text());models={x['name']:x for x in json.loads((ROOT/'models.json').read_text())['models']};oldinfo={x['name']:x for x in json.loads(Path('out/v1331/assets/vegetation.json').read_text())};oldlo=np.array(oldinfo['broad_mid']['min']);oldhi=np.array(oldinfo['broad_mid']['max']);camera=json.loads(Path('out/v1339-stills/3840/11/0153.v1337.json').read_text());iv=np.linalg.inv(np.array(camera['matrix_world']));fp=1600*camera['lens']/36;protected=[(560,300,1370,610),(924,646,982,711)]
    trees=[o for o in scene.objects if o.type=='MESH' and o.name.startswith(('V1331 ','V1337 ','V1334 understory'))];targets=[]
    for row in cfg['trees']:
        found=[]
        for o in trees:
            if not o.name.startswith('V1331 broad_mid'):continue
            root=Vector((o.location.x,o.location.y,o.location.z+oldlo[2]*o.scale.z));world=np.array([root.x+origin[0],root.z+origin[1],origin[2]-root.y])
            if np.linalg.norm(world-np.array(row['root']))<.012:found.append((o,root,world))
        assert len(found)==1,(row,len(found));targets.append((row,*found[0]))
    target_names={x[1].name for x in targets};bpy.context.view_layer.update()
    def others_hash():
        h=hashlib.sha256()
        for o in sorted(trees,key=lambda x:x.name):
            if o.name in target_names:continue
            h.update(o.name.encode());h.update(o.data.name.encode());h.update(np.asarray(o.matrix_world,dtype='<f4').tobytes())
        return h.hexdigest()
    before=others_hash();changed=[];skipped=[]
    for row,o,root,world in targets:
        name=row['asset'];info=models[name]
        with bpy.data.libraries.load(str(ROOT/(name+'.blend')),link=False) as (_,d):d.objects=[info['object']]
        src=d.objects[0];assert np.max(np.abs(np.array(src.matrix_world)-np.eye(4)))<1e-6
        lo=np.array(info['local_min']);hi=np.array(info['local_max']);height=float((oldhi[2]-oldlo[2])*o.scale.z);initial=height/(hi[2]-lo[2]);scale=initial;corners=np.array(list(product(*zip(lo,hi))));rotation=Matrix.Rotation(o.rotation_euler.z,4,'Z');accepted=False
        for _ in range(9):
            mat=Matrix.Translation(root)@rotation@Matrix.Scale(scale,4)@Matrix.Translation((0,0,-float(lo[2])));q=np.c_[corners,np.ones(8)]@np.array(mat).T@iv.T;uv=np.c_[800+fp*q[:,0]/-q[:,2],450-fp*q[:,1]/-q[:,2]];xmin,ymin=uv.min(0);xmax,ymax=uv.max(0)
            if not any(xmin<b and xmax>a and ymin<d and ymax>c for a,c,b,d in protected):accepted=True;break
            scale*=.93
        if not accepted or scale/initial<.65:skipped.append({'object':o.name,'asset':name,'reason':'Does not fit protected view without excessive shrink'});continue
        oldfaces=len(o.data.polygons);o.data=src.data;o.matrix_world=mat;actual=o.matrix_world@Vector((0,0,float(lo[2])));error=(actual-root).length;assert error<.0002,error
        linear=np.array(o.matrix_world)[:3,:3];norms=np.linalg.norm(linear,axis=0);assert np.ptp(norms)<1e-5
        changed.append({'object':o.name,'asset':name,'root':world.tolist(),'root_error_m':error,'before_faces':oldfaces,'after_faces':len(o.data.polygons),'uniform_scale':scale,'target_height_m':height,'actual_height_m':float((hi[2]-lo[2])*scale),'fit_fraction':scale/initial,'projected_envelope':[xmin,ymin,xmax,ymax],'native_materials':[m.name for m in o.data.materials],'source_geometry':'author LOD1, peripheral scan-ground cleanup only'})
    after=others_hash();assert before==after;assert changed,'No candidate fits the protected view'
    audit['v1344_trees']={'changed':changed,'skipped':skipped,'other_tree_meshes_transforms_before':before,'other_tree_meshes_transforms_after':after,'root_points_preserved':True,'uniform_scaling_only':True,'protected_preview_rectangles':protected,'baseline':'V13.39; no V13.40–43 geometry promoted','adoption':'visual candidates only, not historical planting evidence'}
    print('V1344_TREE_FITS',[(x['asset'],round(x['actual_height_m'],2),round(x['fit_fraction'],2)) for x in changed],flush=True);return audit
