"""Afternoon study: surface breakup and secondary light at the stag."""
import numpy as np
import bpy
from mathutils import Vector
from v106_water import smooth
from opening_v2 import curves

def tines(transform,metal):
    c,s=np.cos(.35),np.sin(.35)
    rot=np.array([[c,0,s],[0,1,0],[-s,0,c]])
    paths=[]
    t=np.linspace(0,1,48)[:,None]
    for side in (-1,1):
        a,b,d,e=np.array([[.03,.06,-.02],[.1,.2,-.06],[.14,.36,-.03],[.12,.5,.04]])*[side,1,1]
        for u,dx,dy,dz in [(.34,.052,.153,.116),(.69,.06,.152,.108),(.82,-.036,.116,-.092)]:
            base=(1-u)**3*a+3*u*(1-u)**2*b+3*u*u*(1-u)*d+u**3*e
            p=base+np.hstack([side*dx*t**.8,dy*(.67*t+.33*t*t)*(1+.044*side),dz*(1.5*t-.5*t**3)])
            paths.append((transform(p@rot.T+[0,1.36,.6]),.048*(1-t[:,0])**.74+.0013))
    curves('Tapered crown forks',metal,paths)

def breakup():
    from v105_fluid import mesh
    from opening_v3 import mouths
    rng=np.random.default_rng(123)
    points=[];sizes=[];vectors=[]
    for high,name,count in [(False,'Broken streams',30),(True,'High plume',18)]:
        obj=bpy.data.objects[name]
        lines=list(obj.data.splines)[:count]
        assert len(lines)==count
        for i,line in enumerate(lines):
            p=np.array([tuple(k.co)[:3] for k in line.points])
            r=np.array([k.radius for k in line.points])
            if not high:assert np.linalg.norm(p[0]-mouths[i//3])<.0001
            t=np.linspace(0,1,len(r))
            u=t*(2.55 if high else 1)
            z=rng.uniform(0,6.28)
            noise=np.sin(42*u+z)+.55*np.sin(85*u-z)+.31*np.sin(129*u+4*z)
            w=smooth((u-.12)/.54)
            p[:,0]+=.023*w*np.sin(39*u+z)
            p[:,1]+=.032*w*np.sin(54*u-z)
            if not high:
                # Merge the subsidiary strands into one core at the mouth.
                if i%3:r*=.53*smooth((u-.15)/.31)
                else:r*=1.23
            r*=np.clip(1+.28*w*noise,.28,1.6)*(1-w*smooth((noise+.6)/1.03))
            line.points.foreach_set('co',np.c_[p,np.ones(len(p))].astype('f').ravel())
            line.points.foreach_set('radius',r.astype('f'))
            idx=np.flatnonzero((u[:-1]>.18)&(u[:-1]<1.04))
            k=rng.choice(idx,650 if high else 310)
            q=rng.random((len(k),1))
            center=p[k]*(1-q)+p[k+1]*q
            tangent=p[k+1]-p[k]
            tangent/=np.maximum(np.linalg.norm(tangent,axis=1)[:,None],1e-7)
            radius=.002+.011*rng.random((len(k),1))**2
            sigma=(.006+(.058 if high else .033)*w[k,None])*rng.uniform(.2,1.3,(len(k),1))
            points.append(center+rng.normal(size=center.shape)*sigma)
            sizes.append(radius)
            vectors.append(tangent)
    p=np.vstack(points);r=np.vstack(sizes);v=np.vstack(vectors)
    unit=np.array([(x,y,z) for x in (-1,1) for y in (-1,1) for z in (-1,1)],float)/np.sqrt(3)
    tri=np.array([[0,1,3],[0,3,2],[4,6,7],[4,7,5],[0,4,5],[0,5,1],[2,3,7],[2,7,6],[0,2,6],[0,6,4],[1,5,7],[1,7,3]])
    xyz=p[:,None,:]+r[:,None,:]*(unit+1.75*(v@unit.T)[:,:,None]*v[:,None,:])
    mesh('Sheared beads',xyz.reshape(-1,3),(tri+8*np.arange(len(p))[:,None,None]).reshape(-1,3),bpy.data.materials['Sunlit spray'])
    print('V123 secondary droplets',len(p),flush=True)

def finish(scene,cam,f,static=True):
    if static:breakup()
    for name in ('Sunlit spray','Shutter spray','Aerated water','Fine haze'):
        m=bpy.data.materials[name]
        nt=m.node_tree
        bs=nt.nodes['Principled BSDF']
        bs.inputs['Transmission Weight'].default_value=.88
        bs.inputs['Roughness'].default_value=.078
        bs.inputs['Base Color'].default_value=(.89,.96,.99,1)
        noise=nt.nodes.new('ShaderNodeTexNoise')
        noise.inputs['Scale'].default_value=39
        nt.links.new(nt.nodes.new('ShaderNodeNewGeometry').outputs['Position'],noise.inputs[0])
        bump=nt.nodes.new('ShaderNodeBump')
        bump.inputs['Strength'].default_value=.21
        bump.inputs['Distance'].default_value=.003
        nt.links.new(noise.outputs[0],bump.inputs['Height'])
        nt.links.new(bump.outputs[0],bs.inputs['Normal'])
    for name,pos,target,size,energy,color in [
        ('Court bounce',(-4,36,-2),(0,41.5,-5.2),5,760,(1,.88,.71)),
        ('Spray rim',(2.8,46,1),(0,42,-4),3.5,1450,(.87,.95,1))]:
        data=bpy.data.lights.new(name,'AREA')
        data.energy=energy;data.shape='DISK';data.size=size;data.color=color
        ob=bpy.data.objects.new(name,data)
        scene.collection.objects.link(ob)
        ob.location=pos
        ob.rotation_euler=(Vector(target)-Vector(pos)).to_track_quat('-Z','Y').to_euler()
    if f==264:
        cam.location=(-3.6,32.3,-3.5)
        cam.rotation_euler=(Vector((0,42.5,-3.72))-cam.location).to_track_quat('-Z','Y').to_euler()
        cam.data.lens=33
    print('V123 camera',f,cam.location,flush=True)
