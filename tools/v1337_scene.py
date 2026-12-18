"""Controlled camera x landscape stills; fixed lighting, materials and scene time."""
from pathlib import Path
import bpy,numpy as np,json,os,hashlib
from mathutils import Vector

def setup(scene,cam,shot):
    if shot!=11:return None
    cfg=json.loads(Path(os.environ['YMY_V1337_CASES']).read_text());data=json.loads(Path(cfg['landscape_file']).read_text())
    origin=np.array(json.loads(Path('out/cycles/11.json').read_text())['camera'][12:15]);models={k:bpy.data.objects[k] for k in {x['kind'] for x in data['trees']+data['shrubs']}}
    info={x['name']:x for x in json.loads(Path('out/v1331/assets/vegetation.json').read_text())};objects=[];audit=None;enhancement_audit=None
    def local(p):return Vector((p[0]-origin[0],origin[2]-p[2],p[1]-origin[1]))
    def build():
        nonlocal audit
        bpy.context.view_layer.update();deps=bpy.context.evaluated_depsgraph_get();accepted=[];reject={'trees':0,'shrubs':0}
        for role in ('trees','shrubs'):
            for row in data[role]:
                pos=local(row['position']);hit,p,n,face,obj,_=scene.ray_cast(deps,pos+Vector((0,0,1.2)),Vector((0,0,-1)),distance=3.)
                good=hit and n.z>.80 and abs(p.z-pos.z)<.8 and obj.data.materials and any(m and m.get('family')=='ground' for m in obj.data.materials)
                if not good:reject[role]+=1;continue
                accepted.append((role,row,list(p)))
        # Ground tests complete before adding instances, independent of camera/worker ordering.
        for role,row,pos in accepted:
            name=row['kind'];src=models[name];bounds=info[name];scale=row['height']/(bounds['max'][2]-bounds['min'][2]);o=bpy.data.objects.new('V1337 '+role+' '+name,src.data);scene.collection.objects.link(o);o.scale=(scale,)*3;o.rotation_euler.z=row['angle'];o.location=Vector(pos)-Vector((0,0,bounds['min'][2]*scale));objects.append(o)
        positions=[[role,*pos,row['height'],row['angle'],row['kind']] for role,row,pos in accepted]
        audit={'trees':sum(role=='trees' for role,_,_ in accepted),'shrubs':sum(role=='shrubs' for role,_,_ in accepted),'rejected_non_ground':reject,'placement_hash':hashlib.sha256(json.dumps(positions,separators=(',',':')).encode()).hexdigest(),'materials_reused':True,'existing_roots_moved':0,'placement':'CPU hardscape/court clearance and water/path buffers; actual ground ray hit at runtime.'}
        print('V1337_LANDSCAPE',json.dumps(audit),flush=True)
    def update(case_id):
        nonlocal audit,enhancement_audit
        case=cfg['cases'][str(case_id)];scene.frame_set(case['scene_time'])
        if case['landscape'] and audit is None:build()
        for o in objects:o.hide_render=not case['landscape']
        if cfg.get('enhancement') and enhancement_audit is None:
            import importlib
            enhancement_audit=importlib.import_module(cfg['enhancement']).apply(scene,origin)
        pose=cfg['cameras'][case['camera']];cam.location=local(pose['position']);cam.rotation_euler=(local(pose['target'])-cam.location).to_track_quat('-Z','Y').to_euler();cam.data.lens=pose['lens'];bpy.context.view_layer.update()
        # Record the actual projected scale of the main hall, including roof/ornament envelope.
        from itertools import product
        lo=[1672.8366,1.2142,-43.2254];hi=[1707.1634,14.4998,-22.3542];p=np.array([list(local(q)) for q in product(*zip(lo,hi))]);iv=np.linalg.inv(np.array(cam.matrix_world));q=np.c_[p,np.ones(len(p))]@iv.T;fp=scene.render.resolution_x*cam.data.lens/cam.data.sensor_width;uv=np.c_[scene.render.resolution_x/2+fp*q[:,0]/-q[:,2],scene.render.resolution_y/2-fp*q[:,1]/-q[:,2]]
        record={'case_id':case_id,'camera':case['camera'],'landscape':case['landscape'],'scene_time':scene.frame_current,'pose':pose,'matrix_world':[list(r) for r in cam.matrix_world],'lens':cam.data.lens,'exposure':scene.view_settings.exposure,'world_strength':scene.world.node_tree.nodes['Background'].inputs[1].default_value,'main_hall_bbox_pixels':[uv.min(0).tolist(),uv.max(0).tolist()],'main_hall_width_px':float(np.ptp(uv[:,0])),'landscape_audit':audit if case['landscape'] else None,'noncontinuous_still':not bool(cfg.get('motion_review')),'enhancement_audit':enhancement_audit}
        if cfg.get('motion_review'):
            import importlib
            auditor=importlib.import_module(cfg.get('motion_auditor','v1346_motion'))
            record['motion']=auditor.audit_frame(scene,cam,case_id,origin,enhancement_audit)
        root=Path(os.environ['YMY_V83'])/str(scene.render.resolution_x)/'11';root.mkdir(parents=True,exist_ok=True);(root/f'{case_id:04}.v1337.json').write_text(json.dumps(record,ensure_ascii=False,indent=2));print('V1337_CASE',case_id,case['camera'],case['landscape'],flush=True)
    return update
