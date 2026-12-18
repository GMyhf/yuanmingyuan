"""Refit the three existing rigged actors in rest space without changing grip weights."""
from pathlib import Path
import hashlib,json,sys
import bpy
import numpy as np
from v1333_people import arm_centers,lean,grip_frame
boat_fix='--boat' in sys.argv
root=Path('out/v1351/assets-boat' if boat_fix else 'out/v1351/assets-final')
root.mkdir(parents=True,exist_ok=True)
dest=root/'actors.blend'
assert not dest.exists()
bpy.ops.wm.read_factory_settings(use_empty=True)
src=Path('out/v1333/assets-v3/actors.blend')
with bpy.data.libraries.load(str(src),link=False) as (a,b):
    b.collections=['Boatman','Attendant green','Attendant rust']
collections=b.collections
report={}
def smooth(u):
    u=np.clip(u,0,1)
    return u*u*(3-2*u)

def garment(p,boat):
    x,y,z=p.T
    q=p.copy()
    cy=.02+.16*np.maximum(0,z-.8)*boat
    a=np.arctan2(y-cy,x)
    # Gather weight toward the belt and release it at the hem.
    bottom=.66 if boat else .17
    mask=smooth((z-bottom-.014)/.052)*smooth((1.39-z)/.09)*smooth((abs(z-1.004)-.019)/.042)
    wave=13*a+2.5*z+1.1*np.sin(4*a+z*5)
    folds=(.005*np.sin(wave)+.0024*np.sin(22*a-z*5))*smooth((1.28-z)/.39)
    folds+=.005*np.sin(76*z+4*np.cos(a*3)+2*x)*np.exp(-((z-1.07)/.14)**2)
    folds+=.0038*np.sin(58*z+7*np.sin(a)+3*np.sin(13*x))*np.exp(-((z-1.23)/.15)**2)
    q[:,:2]+=np.column_stack((np.cos(a),np.sin(a)))*(.52*folds*mask)[:,None]
    if boat and boat_fix:
        # Smooth, continuous rest-space compression instead of discrete curve indices.
        arm=smooth((abs(x)-.142)/.085)*smooth((y-.11)/.08)
        cuff=smooth((.45-y)/.12)
        phase=64*y+21*z+2*np.sin(x*26+z*12)
        ripple=(.0027*np.sin(phase)+.0016*np.sin(phase*1.42+1.4))*cuff
        q[:,0]+=arm*(p[:,0]-q[:,0]+np.sign(x)*ripple)
        q[:,1]+=arm*(p[:,1]-q[:,1])
        q[:,2]+=arm*ripple*.74
        return q
    for s in (-1,1):
        shoulder=np.array([s*.147,.037,1.295])
        elbow=np.array([s*.236,.14,1.065+s*.087]) if boat else np.array([s*.205,.082,1.08])
        hand=np.array([.31-s*.107,.33+s*.105,1.15+s*.218]) if boat else np.array([s*.032,.225+(s+1)*.016,1.035-s*.013])
        path=arm_centers(lean(shoulder),lean(elbow),grip_frame(hand,elbow)[3]) if boat else arm_centers(shoulder,elbow,hand-[0,.035,0])
        idx=np.flatnonzero((z>.89)&(x*s>.065))
        for part in np.array_split(idx,32):
            v=p[part,None,:]-path[None,:,:]
            k=np.argmin((v*v).sum(2),axis=1)
            vec=v[np.arange(len(k)),k]
            dist=np.linalg.norm(vec,axis=1)
            tangent=np.gradient(path,axis=0)[k]
            t=np.clip((k+(vec*tangent).sum(1)/(tangent*tangent).sum(1))/90,0,1)
            rad=np.interp(t,[0,.4,.75,1],[.105,.082,.058 if boat else .090,.032 if boat else .068])
            w=smooth((1.32-dist/rad)/.32)*smooth((t-.07)/.22)*smooth((.91-t)/.12)
            crease=(.0031*np.sin(41*t+26*vec[:,0]+18*vec[:,2])+.0018*np.sin(67*t+32*vec[:,1]))*(.55+.45*np.exp(-((t-.55)/.21)**2))
            q[part]+=(p[part]-q[part])*w[:,None]+vec*(w*crease/np.maximum(dist,.01))[:,None]
    return q

for coll in collections:
    boat=coll.name=='Boatman'
    actor=next(o for o in coll.objects if o.get('actor_root'))
    for o in coll.objects:
        if o.type=='LIGHT':
            o.data.energy=3.0 if boat else 1.2
            o.data.color=(1,.82,.65)
        if o.type!='MESH':continue
        m=o.data
        p=np.empty((len(m.vertices),3),'f')
        m.vertices.foreach_get('co',p.ravel())
        x,y,z=p.T
        if o.get('actor_role')=='coat':
            q=garment(p,boat)
            report[coll.name]=dict(max_fold_m=float(np.linalg.norm(q-p,axis=1).max()))
        elif o.name.startswith('Actor anatomical head'):
            # The imported bust had a cut edge projecting well behind the neck.
            q=p.copy()
            center=.065+.16*(z-.8)*boat
            amount=smooth((1.469-z)/.038)*smooth((center+.031-y)/.038)
            radius=np.hypot(x,y-center)
            shrink=1-amount*np.maximum(0,1-.044/np.maximum(radius,.001))
            q[:,0]*=shrink
            q[:,1]=center+(y-center)*shrink
            q[:,2]-=.011*amount
        elif o.name.startswith('Actor loose trousers'):
            q=p.copy()
            q[:,0]+=.0035*np.sin(86*z+12*y)*np.exp(-((z-.4)/.14)**2)
        else:continue
        assert np.isfinite(q).all()
        m.vertices.foreach_set('co',q.ravel())
        m.attributes['actor_rest'].data.foreach_set('vector',q.ravel())
        m.update()
    for mat in {o.data.materials[0] for o in coll.objects if o.type=='MESH' and o.data.materials}:
        tree=mat.node_tree
        bs=tree.nodes.get('Principled BSDF')
        if mat.name.startswith('Actor woven cloth'):
            bs.inputs['Sheen Weight'].default_value=.09
            colors={'Boatman':(.038,.073,.105),'Attendant green':(.058,.143,.112),'Attendant rust':(.235,.099,.061)}
            for n in tree.nodes:
                if n.type=='VALTORGB':
                    for e,v in zip(n.color_ramp.elements,(.76,1.18)):e.color=(*(np.array(colors[coll.name])*v),1)
                if n.type=='TEX_NOISE' and n.inputs['Scale'].default_value<50:n.inputs['Scale'].default_value=16
        elif mat.name.startswith('Actor skin'):
            bs.inputs['Base Color'].default_value=(.32,.155,.087,1) if boat else (.43,.246,.156,1)
            bs.inputs['Subsurface Weight'].default_value=.065
bpy.data.libraries.write(str(dest),set(collections),fake_user=True)
report.update(source_sha256=hashlib.sha256(src.read_bytes()).hexdigest(),sha256=hashlib.sha256(dest.read_bytes()).hexdigest())
(root/'manifest.json').write_text(json.dumps(report,indent=2))
print(report)
