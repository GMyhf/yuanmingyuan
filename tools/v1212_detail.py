"""Paw-fitted bedrock and contact highlights on the simulated FLIP surface."""
import os
import numpy as np
import bpy
from mathutils.bvhtree import BVHTree

def hounds():
    dogs=[o for o in bpy.context.scene.objects if o.name.startswith('Hound') and o.type=='MESH']
    assert len(dogs)==10
    for i,dog in enumerate(dogs):
        rock=bpy.data.objects['Weathered outcrop.%03d'%(8*i+8)]
        p=np.empty(len(dog.data.vertices)*3,'f')
        dog.data.vertices.foreach_get('co',p)
        p=p.reshape(-1,3)-rock.location[:]
        feet=p[p[:,2]<.552]
        assert len(feet)
        spread=np.ptp(feet[:,0])>1
        angle=np.arctan2(*((feet[feet[:,0]>0,:2].mean(0)-feet[feet[:,0]<0,:2].mean(0))[::-1])) if spread else .36*np.sin(i)
        c,s=np.cos(angle),np.sin(angle)
        rot=np.array([[c,-s],[s,c]])
        phase=2.39996*i
        n=144
        a=np.arange(n)*2*np.pi/n
        t=np.linspace(.001,1,56)[:,None]
        radius=np.sin(t*np.pi*.61)*(1+.056*np.sin(5*a+phase)+.033*np.cos(9*a-2*phase)+.021*np.sin(16*a+phase+5*t))
        x=radius*np.cos(a)*(1.26 if spread else .84+.09*np.cos(phase))
        y=radius*np.sin(a)*(.59+.06*np.sin(phase))
        xy=np.stack([x,y],-1)@rot.T
        low=feet[feet[:,2]<.535]
        d=np.full(x.shape,10.)
        for q in np.unique(np.round(low[:,:2],2),axis=0):
            d=np.minimum(d,np.hypot(xy[:,:,0]-q[0],xy[:,:,1]-q[1]))
        free=np.clip((d-.048)/.18,0,1)
        free=free**2*(3-2*free)
        vein=x+.35*y+.035*np.sin(13*y+phase)+.14*np.sin(phase)
        relief=.075*np.sin(7*x+3*y+phase)*np.cos(9*y-phase)+.024*np.sin(16*x-14*y)+.013*np.cos(39*x+22*y+phase)
        z=.519+free*(relief-.062-.115*np.exp(-(np.sin(4.7*vein)/.23)**2)-.12*t**2)
        z-=.84*np.clip((t-.69)/.31,0,1)**1.35
        v=np.dstack([xy,z]).reshape(-1,3)
        j=np.arange(len(v)-n);k=np.where(j%n==n-1,j-n+1,j+1)
        faces=np.stack([j,j+n,k+n,k],1).tolist()+[list(range(n)),list(range(len(v)-1,len(v)-n-1,-1))]
        m=bpy.data.meshes.new('Fractured bearing stone')
        m.from_pydata(v.tolist(),[],faces)
        m.materials.append(rock.data.materials[0])
        m.polygons.foreach_set('use_smooth',np.ones(len(faces),bool))
        m.update()
        rock.data=m
        tree=BVHTree.FromPolygons(v.tolist(),faces)
        gaps=[q[2]-tree.ray_cast((q[0],q[1],1),(0,0,-1))[0].z for q in low]
        print('Bearing',i,len(low),min(gaps),max(gaps),flush=True)
        assert -.02<min(gaps)<0 and max(gaps)<.025

def setup():
    global terrain
    hounds()
    terrain=[]
    for i in range(8):
        rock=bpy.data.objects['Weathered outcrop'+('.%03d'%i if i else '')]
        terrain.append(BVHTree.FromPolygons([tuple(rock.matrix_world@p.co) for p in rock.data.vertices],
                                            [tuple(f.vertices) for f in rock.data.polygons]))
    tree=bpy.data.materials['Stag FLIP'].node_tree
    new,link=tree.nodes.new,tree.links.new
    mask=new('ShaderNodeAttribute')
    mask.attribute_name='Rock runoff'
    mix=tree.nodes['Material Output'].inputs['Surface'].links[0].from_node
    boost=new('ShaderNodeMath')
    boost.operation='MULTIPLY_ADD'
    boost.use_clamp=True
    boost.inputs[1].default_value=.43
    link(mask.outputs['Fac'],boost.inputs[0])
    link(mix.inputs[0].links[0].from_socket,boost.inputs[2])
    link(boost.outputs[0],mix.inputs[0])
    if os.getenv('YMY_V1213'):
        boost.inputs[1].default_value=.31
        rough=new('ShaderNodeMapRange')
        for i,v in enumerate((0,.86,.045,.128),1):rough.inputs[i].default_value=v
        link(mask.outputs['Fac'],rough.inputs[0])
        link(rough.outputs[0],tree.nodes['Principled BSDF'].inputs['Roughness'])
        print('V1213 soft contact highlights',flush=True)

def runoff(obj,v):
    # Suppress enhancement on flat sheets; favour the faces of descending rivulets.
    m=obj.data
    normals=np.empty(v.shape,'f')
    m.vertices.foreach_get('normal',normals.ravel())
    value=np.zeros(len(v),'f')
    for k in np.flatnonzero((v[:,2]>.40)&(v[:,2]<1.14)&(abs(v[:,0])<1.65)&(v[:,1]<.72)):
        p=v[k]+[0,42.4,-8.62]
        distance=.115
        for tree in terrain:
            hit=tree.find_nearest(p,distance)[3]
            if hit is not None:distance=hit
        value[k]=max(0,1-(distance/.115)**2)*(.18+.82*(1-abs(normals[k,2])**2))
    if os.getenv('YMY_V1213'):
        # Smooth only along mesh edges, never across separate sheets or air gaps.
        edges=np.empty((len(m.edges),2),'i')
        m.edges.foreach_get('vertices',edges.ravel())
        a,b=edges.T
        count=np.bincount(edges.ravel(),minlength=len(v))
        for _ in range(2):
            total=np.bincount(a,value[b],len(v))+np.bincount(b,value[a],len(v))
            value=.55*value+.45*total/np.maximum(count,1)
        value=value.astype('f')
    attr=m.attributes.new('Rock runoff','FLOAT','POINT')
    attr.data.foreach_set('value',value)
    print('Runoff highlights',np.count_nonzero(value>.25),flush=True)
