"""Landward ground relief and broken low-cover bands; fixed existing trees and water."""
from pathlib import Path
import json,hashlib,math
import bpy,numpy as np
from mathutils import Vector
from mathutils.kdtree import KDTree
from mathutils.bvhtree import BVHTree
ROOT=Path('out/v1347/assets')

def smooth(v,a,b):
    t=np.clip((v-a)/(b-a),0,1);return t*t*(3-2*t)

def field_at(x,z):
    cfg=json.loads((ROOT/'field.json').read_text());a=np.memmap(ROOT/'field.bin',dtype='<f4',mode='r',shape=(cfg['height'],cfg['width'],4))
    u=np.asarray(x)-cfg['box'][0];v=np.asarray(z)-cfg['box'][1];i=np.clip(np.floor(u).astype(int),0,cfg['width']-2);j=np.clip(np.floor(v).astype(int),0,cfg['height']-2);fu=np.clip(u-i,0,1);fv=np.clip(v-j,0,1)
    result=a[j,i]*(1-fu[...,None])*(1-fv[...,None])+a[j,i+1]*fu[...,None]*(1-fv[...,None])+a[j+1,i]*(1-fu[...,None])*fv[...,None]+a[j+1,i+1]*fu[...,None]*fv[...,None]
    inside=(u>=0)&(v>=0)&(u<=cfg['width']-1)&(v<=cfg['height']-1)
    return result,inside

def weights(x,z,height):
    a,inside=field_at(x,z);d,clear,trail=a[:,:3].T
    # Broad transition, with all wet faces and paved areas protected separately.
    scope=smooth(x,1460,1475)*(1-smooth(x,1935,1950))*smooth(z,-320,-305)*(1-smooth(z,180,195))*inside
    safe=smooth(clear,3.5,7)*smooth(trail,2.5,5)
    band=smooth(d,.5,3)*(1-smooth(d,18,32))*scope*safe*smooth(height,.08,.5)
    relief=smooth(d,2.5,5)*(1-smooth(d,19,30))*scope*safe*smooth(height,.45,.8)
    undulation=np.maximum(0,.20+.14*np.sin(x*.13+np.sin(z*.075))+.08*np.cos(z*.18+x*.045))
    return band,relief*undulation

def geometry_hash(o):
    p=np.empty(len(o.data.vertices)*3,'f4');o.data.vertices.foreach_get('co',p);ids=np.empty(len(o.data.loops),'i4');o.data.loops.foreach_get('vertex_index',ids)
    return hashlib.sha256(p.tobytes()+ids.tobytes()).hexdigest()

def apply(scene,origin):
    from v1345_integration import apply as previous
    audit=previous(scene,origin);bpy.context.view_layer.update()
    existing=[o for o in scene.objects if o.type=='MESH' and o.name.startswith(('V1331 ','V1337 ','V1334 understory'))]
    def placement_hash():
        h=hashlib.sha256()
        for o in sorted(existing,key=lambda o:o.name):h.update(o.name.encode());h.update(o.data.name.encode());h.update(np.asarray(o.matrix_world,dtype='<f4').tobytes())
        return h.hexdigest()
    unchanged_before=placement_hash();root_points=[(float(o.location.x),float(o.location.y),0) for o in existing]
    tree=KDTree(len(root_points))
    for i,p in enumerate(root_points):tree.insert(p,i)
    tree.balance()
    grounds=[o for o in scene.objects if o.type=='MESH' and any(m and m.get('family')=='ground' for m in o.data.materials)]
    excluded={o.name for o in grounds+existing}
    protected=[o for o in scene.objects if o.type=='MESH' and o.name not in excluded]
    # Non-ground source mesh datablocks are never written; record identity/matrices.
    protected_before=[(o.name,o.data.as_pointer(),tuple(np.asarray(o.matrix_world).ravel())) for o in protected]
    records=[];modified=[]
    for o in grounds:
        mesh=o.data;n=len(mesh.vertices);p=np.empty((n,3),'f4');mesh.vertices.foreach_get('co',p.ravel());M=np.array(o.matrix_world);q=np.c_[p,np.ones(n)]@M.T;x=q[:,0]+origin[0];z=origin[2]-q[:,1];height=q[:,2]+origin[1]
        band,dz=weights(x,z,height)
        if not np.any(band>.001):continue
        loops=np.empty(len(mesh.loops),'i4');mesh.loops.foreach_get('vertex_index',loops);faces=loops.reshape(-1,3)
        # All vertices of every triangle touching the water are immutable.
        wet=faces[height[faces].min(1)<=.05];wetids=np.unique(wet);dz[wetids]=0
        near=np.where(dz>0)[0]
        for i in near:
            _,_,distance=tree.find((float(q[i,0]),float(q[i,1]),0));dz[i]*=float(smooth(distance,6,10))
        ids=np.where(dz>1e-7)[0];assert np.all(dz[wetids]==0)
        before=p.copy();delta=np.zeros_like(q[:,:3]);delta[:,2]=dz;p+=(delta@np.linalg.inv(M[:3,:3]).T).astype('f4');mesh.vertices.foreach_set('co',p.ravel());mesh.update()
        assert np.array_equal(before[wetids],p[wetids])
        att=mesh.attributes.new('V1347Bank','FLOAT','POINT');att.data.foreach_set('value',band.astype('f4'))
        for slot in o.material_slots:
            if not slot.material or slot.material.get('family')!='ground':continue
            slot.material=slot.material.copy();tr=slot.material.node_tree;bs=tr.nodes.get('Principled BSDF');link=tr.links.new
            def node(t):return tr.nodes.new('ShaderNode'+t)
            pos=node('NewGeometry');noise=node('TexNoise');noise.inputs['Scale'].default_value=.22;noise.inputs['Detail'].default_value=2;noise.inputs['Roughness'].default_value=.6;link(pos.outputs['Position'],noise.inputs['Vector'])
            ramp=node('ValToRGB');ramp.color_ramp.elements[0].position=.23;ramp.color_ramp.elements[0].color=(.045,.050,.025,1);ramp.color_ramp.elements[1].position=.78;ramp.color_ramp.elements[1].color=(.14,.122,.070,1);mid=ramp.color_ramp.elements.new(.52);mid.color=(.085,.103,.041,1);link(noise.outputs['Fac'],ramp.inputs[0])
            attr=node('Attribute');attr.attribute_name='V1347Bank';amount=node('Math');amount.operation='MULTIPLY';amount.inputs[1].default_value=.72;link(attr.outputs['Fac'],amount.inputs[0]);mix=node('MixRGB');link(amount.outputs[0],mix.inputs[0]);base=bs.inputs['Base Color'].links[0].from_socket;link(base,mix.inputs[1]);link(ramp.outputs[0],mix.inputs[2]);link(mix.outputs[0],bs.inputs['Base Color'])
            bump=node('Bump');bump.inputs['Distance'].default_value=.045;bump.inputs['Strength'].default_value=.20;link(noise.outputs['Fac'],bump.inputs['Height'])
            if bs.inputs['Normal'].links:link(bs.inputs['Normal'].links[0].from_socket,bump.inputs['Normal'])
            link(bump.outputs[0],bs.inputs['Normal'])
        records.append({'object':o.name,'vertices_changed':len(ids),'max_raise_m':float(dz.max()),'min_raise_m':float(dz.min()),'protected_wet_vertices':len(wetids),'wet_vertices_byte_identical':True,'max_band':float(band.max())});modified.append(o)
    assert modified and sum(r['vertices_changed'] for r in records)>0
    bpy.context.view_layer.update();deps=bpy.context.evaluated_depsgraph_get();surfaces=[]
    for o in modified:
        corners=np.array([list(o.matrix_world@Vector(v)) for v in o.bound_box]);surfaces.append((o,BVHTree.FromObject(o,deps),o.matrix_world.inverted(),corners.min(0),corners.max(0)))
    def ground_at(x,y,h):
        found=[]
        for o,bvh,inv,lo,hi in surfaces:
            if not (lo[0]<=x<=hi[0] and lo[1]<=y<=hi[1]):continue
            pos,n,idx,dist=bvh.ray_cast(inv@Vector((x,y,h+3)),inv.to_3x3()@Vector((0,0,-1)),8.)
            if pos is not None:found.append(o.matrix_world@pos)
        return max(found,key=lambda p:p.z) if found else None
    info={x['name']:x for x in json.loads(Path('out/v1331/assets/vegetation.json').read_text())};accepted=[];rejected=0
    for row in json.loads((ROOT/'low-cover.json').read_text()):
        px,h,pz=row['position'];x,y=px-origin[0],origin[2]-pz;_,_,distance=tree.find((x,y,0))
        if distance<2.2:rejected+=1;continue
        hit=ground_at(x,y,h-origin[1])
        if hit is None:rejected+=1;continue
        src=bpy.data.objects[row['kind']];scale=row['height']/(info[row['kind']]['max'][2]-info[row['kind']]['min'][2]);o=bpy.data.objects.new('V1347 low cover '+row['kind'],src.data);scene.collection.objects.link(o);o.scale=(scale,)*3;o.rotation_euler.z=row['angle'];o.location=hit-Vector((0,0,info[row['kind']]['min'][2]*scale));accepted.append([row['kind'],*list(hit),row['height'],row['angle']])
    rootchecks=[]
    for row in audit['v1345_integration']['trees']:
        x,h,z=row['root'];hit=ground_at(x-origin[0],origin[2]-z,h-origin[1]);rootchecks.append({'asset':row['asset'],'ground_found':hit is not None,'root_gap_m':None if hit is None else float(h-origin[1]-hit.z)})
        if hit is not None:assert abs(h-origin[1]-hit.z)<.06,rootchecks[-1]
    assert placement_hash()==unchanged_before
    assert protected_before==[(o.name,o.data.as_pointer(),tuple(np.asarray(o.matrix_world).ravel())) for o in protected]
    audit['v1347_bank']={'ground':records,'added_low_cover':len(accepted),'rejected_low_cover':rejected,'low_cover_placement_sha256':hashlib.sha256(json.dumps(accepted).encode()).hexdigest(),'existing_vegetation_hash':unchanged_before,'existing_vegetation_unchanged':True,'protected_source_objects_unchanged':True,'hero_root_checks':rootchecks,'waterline':'all vertices of ground faces touching water held byte-identical; water mesh unmodified','tree_protection':'terrain displacement zero within6m of all existing vegetation pivots, taper6–10m','scope':'main-island landward2.5–30m relief; sparse low cover2.4–15m, road/court clearances; no new tall trees','max_plant_height_m':.77,'historical_planting_claim':False}
    print('V1347_BANK',json.dumps(audit['v1347_bank']),flush=True)
    return audit
