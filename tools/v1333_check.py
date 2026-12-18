"""Check binding continuity, fixed grip, fabric coordinates and planted-foot motion."""
from pathlib import Path
import os,json,hashlib,sys
import bpy,numpy as np
from v1333_people import figure
from v1333_motion import rig
from v1331_grip import pole_transform,POLE_A,POLE_B
out=Path('out/v1333-audit');out.mkdir(exist_ok=True);report={}
for shot in [16,13]:
 bpy.ops.wm.read_factory_settings(use_empty=True)
 if shot==16:figure((0,0,0),0,(.04,.08,.13),1,True)
 else:
  figure((-34,-.42,-1.356),1.42,(0,0,0),1,False);figure((-36.65,.26,-1.356),1.78,(0,0,0),.966,False)
 objects=[o for o in bpy.context.scene.objects if o.type=='MESH'];rest={o.name:np.array([v.co[:] for v in o.data.vertices]) for o in objects}
 material_rest={o.name:hashlib.sha256(np.array([v.vector[:] for v in o.data.attributes['actor_rest'].data],dtype='f').tobytes()).hexdigest() for o in objects}
 edges=[]
 if shot==16:
  body=next(o for o in objects if o.get('actor_role')=='coat');w=np.array([x.value for x in body.data.attributes['pole_weight'].data]);e=np.array([e.vertices[:] for e in body.data.edges]);delta=abs(w[e[:,0]]-w[e[:,1]]);edges=np.quantile(delta,[.9,.99,1]).tolist()
  assert delta.max()<.15,edges
 update=rig(shot);grip_errors=[];clearances=[];sole_heights=[];stance_drift=[];previous={}
 for f in range(144 if shot==16 else 150,192 if shot==16 else 198):
  update(f);bpy.context.view_layer.update()
  for o in objects:
   if o.get('actor_role')=='grip':
    p=np.array([v.co[:] for v in o.data.vertices]);expected=pole_transform(rest[o.name],f);grip_errors.append(float(abs(p-expected).max()));ends=pole_transform(np.stack((POLE_A,POLE_B)),f);axis=ends[1]-ends[0];axis/=np.linalg.norm(axis);q=p-ends[0];clearances.append(float(np.linalg.norm(q-np.outer(q@axis,axis),axis=1).min()-.019))
   if o.get('sole_marker') and shot==13:
    p=np.array([v.co[:] for v in o.data.vertices]);world=p@np.array(o.matrix_world)[:3,:3].T+np.array(o.matrix_world)[:3,3];sole_heights.append(float(world[:,2].min()+1.355999970436096));second=o.parent.scale.x<.99;period=1.24 if second else 1.32;u=(f/24/period+(.32 if second else 0)+(.5 if int(o['side'])<0 else 0))%1
    center=world.mean(0)
    if o.name in previous:
     pf,pu,pc=previous[o.name]
     if u<=.55 and pu<=.55 and u>=pu:stance_drift.append(float(np.linalg.norm(center-pc)))
    previous[o.name]=(f,u,center)
 for o in objects:
  now=hashlib.sha256(np.array([v.vector[:] for v in o.data.attributes['actor_rest'].data],dtype='f').tobytes()).hexdigest();assert now==material_rest[o.name]
 if shot==16:assert max(grip_errors)<1e-6 and min(clearances)>-.0005
 if shot==13:assert min(sole_heights)>-.0002 and max(stance_drift)<.0001,(min(sole_heights),max(stance_drift))
 report[str(shot)]={'frames':[144,191] if shot==16 else [150,197],'grip_max_transform_error_m':max(grip_errors) if grip_errors else None,'min_grip_vertex_clearance_m':min(clearances) if clearances else None,'foot_min_ground_clearance_m':min(sole_heights) if sole_heights else None,'max_stance_frame_displacement_m':max(stance_drift) if stance_drift else None,'binding_edge_delta_p90_p99_max':edges,'rest_texture_coordinates_unchanged':True,'visual_approval':False}
 print('ACTOR_CHECK',shot,report[str(shot)],flush=True)
destination=Path(sys.argv[1]) if len(sys.argv)>1 else out/'geometry-motion.json'
destination.write_text(json.dumps(report,indent=2))
