"""Explicit actor roles: stance feet stay fixed; the grip keeps the V13.31 pole transform."""
import math,json,os
from pathlib import Path
import bpy,numpy as np
from v1331_grip import pole_transform

def foot_pose(points,side,ankle,frame,second):
    period=1.24 if second else 1.32;cycle=frame/24/period+(.32 if second else 0);u=(cycle+(.5 if side<0 else 0))%1
    swing=max(0,(u-.55)/.45);dy=.69*(.275-u+swing*swing*(3-2*swing))-ankle[1]
    angle=.11*math.sin(2*math.pi*swing);q=points.copy();y=points[:,1]-ankle[1];z=points[:,2]-ankle[2]
    q[:,1]=ankle[1]+y*math.cos(angle)-z*math.sin(angle)+dy
    q[:,2]=ankle[2]+y*math.sin(angle)+z*math.cos(angle)+.065*math.sin(math.pi*swing)**2
    # The rotation correction uses the full shoe envelope, not each mesh's own bbox.
    # A conservative 12-cm fore/aft radius keeps swing soles above the ground.
    clearance=.055*(1-math.cos(angle))+.13*abs(math.sin(angle))
    q[:,2]+=clearance
    return q,u

def rig(shot):
    actors=[]
    for root in bpy.context.scene.objects:
        if not root.get('actor_root'):continue
        parts=[]
        for obj in root.children:
            if obj.type!='MESH':continue
            p=np.empty((len(obj.data.vertices),3),'f');obj.data.vertices.foreach_get('co',p.ravel());weights=None
            if 'pole_weight' in obj.data.attributes:
                weights=np.empty(len(p));obj.data.attributes['pole_weight'].data.foreach_get('value',weights)
            parts.append((obj,p,obj.get('actor_role','body'),weights))
        actors.append((root,root.location.copy(),parts))
    assert len(actors)==(1 if shot==16 else 2)
    def update(frame):
        stats=[];t=frame/24
        for root,origin,parts in actors:
            second=root.scale.x<.99;period=1.24 if second else 1.32;phase=math.tau*(t/period+(.32 if second else 0))
            if shot==13:
                root.rotation_euler.z=math.pi/2;root.location.x=origin.x-(t-6.5)*.69/period*root.scale.x
            for obj,p,role,weights in parts:
                q=p.copy();z=p[:,2]
                if shot==16:
                    if role in ('pole','grip'):q=pole_transform(p,frame)
                    else:
                        angle=-.055*math.sin(t*2.32-.62)*np.clip((z-.70)/.30,0,1);y=p[:,1];h=z-.8
                        q[:,1]=y*np.cos(angle)-h*np.sin(angle);q[:,2]=.8+y*np.sin(angle)+h*np.cos(angle)
                        if weights is not None:q=q*(1-weights[:,None])+pole_transform(p,frame)*weights[:,None]
                elif role in ('foot','leg'):
                    ankle=np.array(obj['ankle']);side=int(obj['side']);stepped,u=foot_pose(p,side,ankle,frame,second)
                    w=np.ones(len(p)) if role=='foot' else np.clip((.72-z)/.54,0,1)
                    q=p*(1-w[:,None])+stepped*w[:,None]
                    if obj.get('sole_marker'):
                        stats.append({'actor':root.name,'side':side,'phase':u,'stance':u<=.55,'sole_min_local_z':float(q[:,2].min()),'sole_center_local':q.mean(0).tolist()})
                else:
                    w=np.clip((z-.17)/.9,0,1);q[:,0]+=.010*math.sin(phase)*w;q[:,2]+=.005*(1-math.cos(2*phase))*w
                    # Gentle skirt movement fades to zero at the standing ankle region.
                    if role=='coat':q[:,1]+=.022*np.sin(phase+z*2.0)*np.tanh(p[:,0]*12)*np.clip((1-z)/.65,0,1)
                obj.data.vertices.foreach_set('co',q.ravel());obj.data.update()
        if os.getenv('YMY_V83'):
            folder=Path(os.environ['YMY_V83'])/str(bpy.context.scene.render.resolution_x)/str(shot);folder.mkdir(parents=True,exist_ok=True);(folder/f'{frame:04}.actor.json').write_text(json.dumps({'frame':frame,'shot':shot,'feet':stats}))
    return update
