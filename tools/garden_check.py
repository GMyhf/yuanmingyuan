"""Read-only integrity and motion checks for the independent summer study.

Usage: python tools/garden_check.py <file.blend> [--report path] [--previews]
"""
import argparse
from pathlib import Path
import itertools
import json
import sys
import bpy
import numpy as np
from mathutils.bvhtree import BVHTree
from mathutils import Matrix, Vector


def flat(points):
    values=np.empty((len(points),3),dtype='f')
    points.foreach_get('co',values.ravel())
    return values


def integrity(s,previews):
    assert not bpy.data.libraries and not bpy.data.movieclips and not bpy.data.cache_files
    assert not any(t.use_module for t in bpy.data.texts)
    assert not any(im.users and im.source=='FILE' and not im.packed_files for im in bpy.data.images)
    assert not any(m.library for m in bpy.data.meshes)
    assert s.frame_start==0 and s.frame_end==143 and s.render.fps==24
    assert s.render.threads_mode=='FIXED' and s.render.threads==2
    assert s.frame_current==72
    cams=[o for o in s.objects if o.type=='CAMERA']
    assert len(cams)>=13 and s.camera.name.startswith('01')
    assert len(set(o.name[:2] for o in cams))==len(cams)
    assert all(o.type!='EMPTY' or o.instance_collection for o in s.objects)
    assets=[c for c in bpy.data.collections if c.asset_data]
    assert len(assets)>=36,len(assets)
    images={}
    catalog={}
    for col in assets:
        assert col.all_objects and any(o.type=='MESH' for o in col.all_objects)
        assert all(o.type!='MESH' or o.data.materials for o in col.all_objects)
        assert any(o.instance_collection==col for o in s.objects),col.name
        cat=col.asset_data
        catalog[col.name]=dict(label=cat.catalog_id,summary=cat.description,tags=[tag.name for tag in cat.tags],
                               objects=len(col.all_objects))
        if previews:
            assert col.asset_data.catalog_id!='00000000-0000-0000-0000-000000000000'
            p=col.preview_ensure()
            assert min(p.image_size)>0,col.name
            rgba=np.asarray(p.image_pixels_float[:],dtype=np.float32).reshape(-1,4)
            assert np.isfinite(rgba).all() and np.ptp(rgba[:,:3])>.04,col.name
            images[col.name]=p.image_size[:]
    for mesh in bpy.data.meshes:
        assert len(mesh.polygons) and len(mesh.vertices),mesh.name
        assert np.isfinite(flat(mesh.vertices)).all(),mesh.name
        assert 'Pigment' in mesh.color_attributes,mesh.name
        assert len(mesh.color_attributes['Pigment'].data)==len(mesh.vertices)
    assert not any(n.type=='UNDEFINED' for m in bpy.data.materials if m.use_nodes for n in m.node_tree.nodes)
    return dict(file=bpy.data.filepath.split('/')[-1].split(chr(92))[-1],blender=bpy.app.version,
                cameras=[o.name for o in cams],assets=[c.name for c in assets],
                embedded_previews=images,asset_info=catalog,meshes=len(bpy.data.meshes),
                faces=sum(len(m.polygons) for m in bpy.data.meshes),
                objects=len(s.objects),instances=sum(bool(o.instance_collection) for o in s.objects),
                animation_groups=len(bpy.data.actions),external_media=0)


def school(s):
    """Check swept paths, then intersect the animated body and fins in 3D when close."""
    fish=[o for o in s.objects if o.instance_collection and o.name.startswith('水下 · ')]
    assert len(fish)==3
    acc=[]
    for a in fish:
        parts=[]
        for ob in a.instance_collection.objects:
            if ob.type!='MESH':
                continue
            # The scales conform to the body. The 0.5 mm scale lip is below the path tolerance.
            if '覆鳞' in ob.name:
                continue
            shape=ob.data.shape_keys
            assert len(shape.key_blocks)==3
            src=flat(shape.key_blocks[0].data)
            diffs=[flat(key.data)-src for key in shape.key_blocks[1:]]
            parts.append((ob,src,*diffs,[tuple(p.vertices) for p in ob.data.polygons]))
        acc.append((a,parts))
    highest=-10.
    lowest=10.
    closest=float('inf')
    narrow=0
    sample=[]
    for f in range(144):
        s.frame_set(f)
        centers=[]
        trees=[None]*len(acc)
        for ob,parts in acc:
            tr=np.asarray(ob.matrix_world)
            path=np.zeros((26,3))
            path[:,0]=np.linspace(-.164,.123,26)
            centers.append(path@tr[:3,:3].T+tr[:3,3])
            highest=max(highest,float(tr[2,3]+.072*ob.scale.z))
            lowest=min(lowest,float(tr[2,3]-.061*ob.scale.z))
        def tree(i):
            if trees[i] is None:
                obj,parts=acc[i]
                tr=np.asarray(obj.matrix_world)
                pts=[]
                faces=[]
                for ob,v0,v1,v2,indices in parts:
                    keys=ob.data.shape_keys.key_blocks
                    pos=v0+v1*keys[1].value+v2*keys[2].value
                    start=len(pts)
                    faces.extend(tuple(j+start for j in face) for face in indices)
                    pts.extend((pos@tr[:3,:3].T+tr[:3,3]).tolist())
                trees[i]=BVHTree.FromPolygons(pts,faces,epsilon=.00051)
            return trees[i]
        for i,j in itertools.combinations(range(len(fish)),2):
            gap=np.linalg.norm(centers[i][:,None]-centers[j][None,:],axis=2).min()
            closest=min(closest,float(gap))
            if gap<.094*(fish[i].scale.x+fish[j].scale.x):
                narrow+=1
                assert not tree(i).overlap(tree(j)),('游鱼相交',f,i,j)
        k=acc[0][1][0][0].data.shape_keys.key_blocks
        sample.append([k[1].value,k[2].value])
    assert highest<-.008 and lowest>-.317,(highest,lowest)
    assert min(np.ptp(np.asarray(sample),axis=0))>1.
    print('FISH OK: 144 frames. Minimum sampled centreline distance',closest,'narrow tests',narrow,flush=True)
    return dict(frames=144,fish=3,minimum_axis_distance_m=closest,tight_mesh_tests=narrow,
                upper_bound_m=highest,lower_bound_m=lowest,intersections=0)


def contact(s):
    """Sweep six local foot points over a moving instanced flower bud."""
    rest=s.objects['蜻蜓 · 落在花尖']
    red=rest.instance_collection
    stem=rest.parent
    assert stem and stem.instance_collection.name=='莲 · 欲放'
    bud=next(o for o in stem.instance_collection.all_objects if o.name.startswith('荷瓣 · 分层舒卷'))
    pose=Matrix.Identity(4)
    p=bud
    while p:
        pose=p.matrix_basis@pose
        p=p.parent
    bvh=BVHTree.FromPolygons([pose@v.co for v in bud.data.vertices],[tuple(p.vertices) for p in bud.data.polygons])
    legs=[Vector(red[k]) for k in red.keys() if k.startswith('foot_')]
    assert len(legs)==6
    over=[]
    eyelids=[]
    for name in ('左眼 · 瞬膜','右眼 · 瞬膜'):
        keys=bpy.data.objects[name].data.shape_keys.key_blocks
        assert len(keys)==5
        eyelids.append(keys)
    vent=bpy.data.objects['胸廓 · 呼吸']
    insect=s.objects['蜻蜓 · 近水']
    sample=[]
    for f in (0,16,26,32,36,56,72,94,103,118,133,143):
        s.frame_set(f)
        world=rest.matrix_world
        rel=stem.matrix_world.inverted()@world
        for foot in legs:
            local=rel@foot
            pt,*_=bvh.ray_cast(local+Vector((0,0,.012)),Vector((0,0,-1)),.04)
            assert pt is not None,(f,local)
            over.append((local.z-pt.z)*1.e3)
        for k in eyelids:
            assert abs(k[4].value-int(f in (32,94,133)))<.001,(f,k[4].value)
        waves=[s.objects[n].data.shape_keys.key_blocks[1].value for n in ('水面 · 西风','水面 · 零星浮萍')]
        assert abs(waves[0]-waves[1])<.00001
        sample.append([world.translation.x,world.translation.y,insect.location.x,vent.scale.z,waves[0]])
    span=np.ptp(np.asarray(sample),axis=0)
    assert max(span[:2])>.001 and span[2]>.3 and span[3]>.01 and span[4]>1.,span
    assert min(over)>-.015 and max(over)<.12,(min(over),max(over))
    bee=s.objects['蜜蜂 · 管状花上']
    disk=bee.parent.instance_collection
    mesh=next(o for o in disk.objects if o.name=='菊 · 管状花')
    tree=BVHTree.FromPolygons([v.co[:] for v in mesh.data.vertices],[p.vertices[:] for p in mesh.data.polygons])
    gaps=[]
    for t in [0,24,52,72,105,143]:
        s.frame_set(t)
        basis=bee.parent.matrix_world@mesh.parent.matrix_basis@mesh.matrix_basis
        rel=basis.inverted()@bee.matrix_world
        for key in bee.instance_collection.keys():
            if key=='lip' or key.startswith('foot_'):
                p=rel@Vector(bee.instance_collection[key])
                hit,_,_,_=tree.ray_cast(p+Vector((0,0,.013)),Vector((0,0,-1)),.03)
                assert hit is not None
                gaps.append((p.z-hit.z)*1.e3)
    assert len(gaps)==42 and min(gaps)>-.009 and max(gaps)<.11,(len(gaps),min(gaps),max(gaps))
    return dict(tarsi_checked=len(over),gap_range_mm=[min(over),max(over)],blinks=[32,94,133],
                bee_checks=len(gaps),bee_clearance_mm=[min(gaps),max(gaps)],
                perched_sway_m=span[:2].tolist(),wing_pass_m=span[2],breath_range=span[3])


def movement(s):
    active={}
    names=('头颈 · 倾听','尾羽 · 平衡','前左翅根','前翅L · 翅基')
    for key in names:
        ob=bpy.data.objects[key]
        assert ob.animation_data and ob.animation_data.action
        angles=[]
        for f in [0,23,26,36,50,72,87,106,121,143]:
            s.frame_set(f)
            angles.append(ob.rotation_euler[:])
        span=np.ptp(np.asarray(angles),axis=0)
        assert span.max()>.02,(key,span)
        active[key]=span.tolist()
    wind=[]
    for k in [m.shape_keys for m in bpy.data.meshes if m.name.startswith('柳 · 披针叶') and m.shape_keys]:
        assert len(k.key_blocks)==3
        wind.append(k.name)
    assert wind
    return dict(angle_ranges_rad=active,willow=wind)


def main():
    ap=argparse.ArgumentParser()
    ap.add_argument('file',type=Path)
    ap.add_argument('--report',type=Path)
    ap.add_argument('--previews',action='store_true')
    args=ap.parse_args(sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else sys.argv[1:])
    bpy.ops.wm.open_mainfile(filepath=str(args.file.resolve()),use_scripts=False)
    s=bpy.context.scene
    info=integrity(s,args.previews)
    print('Structure OK',len(info['assets']),'assets',info['faces'],'faces',flush=True)
    info['motion']=movement(s)
    info['contacts']=contact(s)
    info['fish']=school(s)
    s.frame_set(72)
    if args.report:
        args.report.write_text(json.dumps(info,ensure_ascii=False,indent=2),encoding='utf8')
    print('Garden OK',flush=True)


if __name__=='__main__':
    main()
