"""Absolute-time deformation: order and GPU assignment never change a pose."""
import numpy as np
import bpy
from math import pi, sin, cos

def rig(shot):
    if __import__('os').getenv('YMY_V1333'):
        from v1333_motion import rig as revised_rig
        return revised_rig(shot)
    actors=[]
    for root in bpy.context.scene.objects:
        if not root.name.startswith(('Boatman','Palace attendant')): continue
        parts=[]
        for obj in root.children:
            name=obj.data.materials[0].name
            mesh=obj.type=='MESH'
            for points in ([obj.data.vertices] if mesh else [s.points for s in obj.data.splines]):
                p=np.empty((len(points),3 if mesh else 4),'f')
                points.foreach_get('co',p.ravel())
                x,y,z=p[:,:3].T
                role='body'
                if shot==13 and z.max()<.5 and name.startswith(('Hair','Indigo')):
                    role='foot'
                if shot==16:
                    if name.startswith('Bamboo'):role='pole'
                    elif obj.name.startswith('Detailed hand'):role='grip'
                    elif not __import__('os').getenv('YMY_V1331') and z.min()>.85 and z.max()<1.45 and y.mean()>.105:role='grip'
                weights=None
                if shot==16 and __import__('os').getenv('YMY_V1331'):
                    if obj.get('v1331_pole_grip'):role='rigid_grip'
                    if mesh and 'pole_weight' in obj.data.attributes:
                        weights=np.empty(len(points));obj.data.attributes['pole_weight'].data.foreach_get('value',weights)
                parts.append((points,p,role,obj.data if mesh else None,weights))
        actors.append((root,root.location.copy(),parts))
    assert len(actors)==(2 if shot==13 else 1)
    def update(f):
        t=f/24
        for root,origin,parts in actors:
            second=root.scale.x<.99
            period=1.24 if second else 1.32
            cycle=t/period+(.32 if second else 0)
            phase=2*pi*cycle
            if shot==13:
                root.rotation_euler.z=pi/2
                root.location.x=origin.x-(t-6.5)*.69/period*root.scale.x
            # Rotate the bamboo around the immersed end; both hands follow it.
            a=.108+.079*sin(t*2.32-.62)
            lift=.075*max(0,cos(t*2.32-.62))**3
            for points,p,role,data,weights in parts:
                q=p.copy()
                x,y,z=p[:,:3].T
                if shot==13:
                    if role=='foot':
                        sign=np.sign(x.mean())
                        u=(cycle+(.5 if sign<0 else 0))%1
                        swing=max(0,(u-.55)/.45)
                        dy=.69*(.275-u+swing*swing*(3-2*swing))
                        w=np.clip((.44-z)/.29,0,1)
                        q[:,1]+=w*(dy-sign*(.092 if not second else -.092))
                        q[:,2]+=w*.052*sin(pi*swing)**2
                    else:
                        q[:,0]+=.024*sin(phase)*np.clip(z/.72,0,1)
                        q[:,2]+=.013*(1-cos(2*phase))*np.clip(z/.65,0,1)
                        q[:,1]+=.082*np.sin(phase+z*2.6)*np.tanh(x*12)*np.clip(1-z/.85,0,1)
                        q[:,1]+=.018*cos(phase)*np.tanh(x*10)*np.clip((z-.87)/.33,0,1)
                else:
                    # Lean from the hips; soften the transition at the shoulder.
                    lean=np.clip((z-.69)/.8,0,1)
                    w=1 if role=='pole' or (role=='grip' and y.mean()>.19 and np.ptp(y)<.14) else np.clip((y-.094)/.086,0,1) if role=='grip' else 0
                    if role=='rigid_grip':w=1
                    if weights is not None:w=weights
                    q[:,1]+=(1-w)*lean*(.115*sin(t*2.32-.62)) + w*((y+.374)*(cos(a)-1)+(z+.31)*sin(a))
                    q[:,2]+=(1-w)*lean*(-.027*sin(t*2.32-.62)) + w*((z+.31)*(cos(a)-1)-(y+.374)*sin(a)+lift)
                points.foreach_set('co',q.ravel())
                if data is not None:data.update()
    return update
