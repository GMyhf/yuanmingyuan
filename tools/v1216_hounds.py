"""Hound-only cast planes and aerated, broken free jets; no FLIP cache changes."""
import bpy
import numpy as np
from v105_fluid import mesh
from v106_water import smooth
from opening_v2 import material


def shape(form, pose):
    from v1215_face import frame
    R,c=frame(False,pose)
    q=(form-c)@R
    x,y,z=q.T.copy()
    def patch(h,u,w,l):
        return np.exp(-((y-h)/w)**2-((z-u)/l)**2)
    side=np.tanh(x/.018)
    # Broad cast planes: cheekbone, hollow beneath it, brow and muzzle bridge.
    dx=side*(.010*patch(-.005,.005,.022,.035)
             -.006*patch(-.030,.035,.015,.045)
             +.0035*patch(.033,.040,.012,.025)
             -.004*patch(.005,.110,.022,.043))
    dy=(.003*patch(.033,.045,.013,.038)
        +.004*patch(.019,.100,.014,.048)
        -.004*patch(-.058,.112,.012,.040))
    mask=smooth((.073-y)/.018)*smooth((y+.094)/.019)*smooth((z+.105)/.025)
    orbit=np.exp(-((abs(x)-.031)/.023)**4-((y-.021)/.025)**4-((z-.043)/.030)**4)
    mask*=1-orbit
    q[:,0]+=dx*mask
    q[:,1]+=dy*mask
    return q@R.T+c


def water_material():
    m=material('Hound clear aerated water',(.99,.995,1),.10)
    nt=m.node_tree;new,link=nt.nodes.new,nt.links.new
    bs=nt.nodes['Principled BSDF']
    bs.inputs['Transmission Weight'].default_value=1
    bs.inputs['IOR'].default_value=1.333
    geom=new('ShaderNodeNewGeometry')
    noise=new('ShaderNodeTexNoise')
    noise.inputs['Scale'].default_value=185
    noise.inputs['Detail'].default_value=3
    noise.inputs['Roughness'].default_value=.68
    link(geom.outputs['Position'],noise.inputs['Vector'])
    bump=new('ShaderNodeBump')
    bump.inputs['Strength'].default_value=.26
    bump.inputs['Distance'].default_value=.0014
    link(noise.outputs['Fac'],bump.inputs['Height'])
    link(bump.outputs['Normal'],bs.inputs['Normal'])
    attr=new('ShaderNodeAttribute');attr.attribute_name='Entrained air'
    scatter=new('ShaderNodeBsdfTranslucent')
    scatter.inputs['Color'].default_value=(.86,.95,1,1)
    mix=new('ShaderNodeMixShader')
    link(attr.outputs['Fac'],mix.inputs[0])
    link(bs.outputs[0],mix.inputs[1]);link(scatter.outputs[0],mix.inputs[2])
    link(mix.outputs[0],nt.nodes['Material Output'].inputs['Surface'])
    air=material('Hound bubble interface',(1,1,1),.045)
    ab=air.node_tree.nodes['Principled BSDF']
    ab.inputs['Transmission Weight'].default_value=1
    ab.inputs['IOR'].default_value=1.333
    return m,air


def sphere_template():
    # Smooth closed spheres, avoiding the old octahedral "crystal" silhouettes.
    n=12;rows=7
    a=np.arange(n)*2*np.pi/n
    b=np.arange(1,rows)*np.pi/rows
    v=np.vstack(([0,0,1],np.stack(np.broadcast_arrays(np.sin(b[:,None])*np.cos(a),
                 np.sin(b[:,None])*np.sin(a),np.cos(b[:,None])),axis=-1).reshape(-1,3),[0,0,-1]))
    faces=[]
    for j in range(n):
        k=(j+1)%n
        faces.append((0,1+j,1+k))
        for r in range(rows-2):
            p=1+r*n+j;q=1+r*n+k
            faces.extend(((p,p+n,q),(q,p+n,q+n)))
        p=1+(rows-2)*n
        faces.append((len(v)-1,p+k,p+j))
    return v,np.array(faces)


def setup(anchors,mouths):
    from v1215_face import heads
    water,air=water_material()
    bpy.context.scene.cycles.max_bounces=12
    bpy.context.scene.cycles.transmission_bounces=12
    template,faces=sphere_template()
    objects=[]
    paths=[]
    for (_,o,b),tip,free in zip((h for h in heads if not h[0]),mouths,anchors[::3]):
        t=np.linspace(0,1,45)[:,None]
        inside=(1-t)**2*(o+np.array([0,-.022,.052])@b)+2*t*(1-t)*(o+np.array([0,-.029,.13])@b)+t*t*tip
        p=np.vstack((inside[:-1],free))
        d=np.r_[0,np.cumsum(np.linalg.norm(np.diff(p,axis=0),axis=1))]
        arc=np.linspace(0,d[-1],max(100,int(d[-1]/.008)))
        xyz=np.stack([np.interp(arc,d,col) for col in p.T],1)
        paths.append((xyz,arc,d[44]))
    assert len(paths)==10

    def put(name,v,f,mat,aeration=None):
        assert np.isfinite(v).all()
        obj=mesh(name,v,f,mat);objects.append(obj)
        if aeration is not None:
            attr=obj.data.attributes.new('Entrained air','FLOAT','POINT')
            attr.data.foreach_set('value',np.asarray(aeration,'f'))
        return obj

    def beads(name,centers,radii,tangents,mat,airweight,reverse=False):
        if not len(centers):return
        v=template[None,:,:]+.42*(tangents@template.T)[:,:,None]*tangents[:,None,:]
        v=centers[:,None,:]+radii[:,None,None]*v
        f=(faces+len(template)*np.arange(len(v))[:,None,None]).reshape(-1,3)
        if reverse:f=f[:,::-1]
        put(name,v.reshape(-1,3),f,mat,np.repeat(airweight,len(template)))

    def update(f):
        for obj in objects:
            data=obj.data;bpy.data.objects.remove(obj,do_unlink=True);bpy.data.meshes.remove(data)
        objects.clear()
        sec=(f-300)/24
        count=0;gaps=0
        for i,(base,d,lip) in enumerate(paths):
            rng=np.random.default_rng(12160+i)
            travel=d-sec*2.7
            phase=i*2.39996
            beyond=np.maximum(d-lip,0)
            p=base.copy()
            tangent=np.gradient(p,axis=0)
            tangent/=np.linalg.norm(tangent,axis=1)[:,None]
            a=np.cross(tangent,[0,0,1]);a/=np.linalg.norm(a,axis=1)[:,None]
            b=np.cross(tangent,a)
            strength=.0015+.006*smooth(beyond/.55)
            p+=strength[:,None]*(np.sin(47*travel+phase)[:,None]*a+.62*np.sin(71*travel-phase)[:,None]*b)
            r=(.0165-.006*smooth(beyond/2.5))*(1+.23*np.sin(81*travel+phase)+.12*np.sin(149*travel-2*phase))
            neck=.5+.5*np.sin(36*travel+phase+.35*np.sin(13*travel))
            r*=1-.95*smooth(beyond/.24)*smooth((neck-.55)/.4)
            keep=(beyond<.045)|(neck<(.93-.38*smooth((beyond-.045)/.36)))
            # Broken topology, tapered ends, and a noncircular rippled cross section.
            starts=np.flatnonzero(keep & ~np.r_[False,keep[:-1]])
            ends=np.flatnonzero(keep & ~np.r_[keep[1:],False])
            verts=[];tris=[];weights=[]
            n=18;theta=np.arange(n)*2*np.pi/n
            for lo,hi in zip(starts,ends):
                if hi-lo<2:continue
                ids=np.arange(lo,hi+1);rr=r[ids].copy()
                if lo:rr[:3]*=[.16,.65,.91]
                rr[-3:]*=[.91,.65,.16]
                jitter=1+.16*np.sin(3*theta[None,:]+58*travel[ids,None]+phase)+.08*np.sin(7*theta[None,:]-91*travel[ids,None])
                ring=p[ids,None,:]+rr[:,None,None]*jitter[:,:,None]*(np.cos(theta)[None,:,None]*a[ids,None,:]+.87*np.sin(theta)[None,:,None]*b[ids,None,:])
                k=sum(len(v) for v in verts);verts.append(ring.reshape(-1,3))
                g=np.arange((len(ids)-1)*n);nextcol=(g//n)*n+(g+1)%n
                tris.extend(np.stack((g,nextcol,g+n),1)+k)
                tris.extend(np.stack((nextcol,nextcol+n,g+n),1)+k)
                for j in range(1,n-1):
                    tris.extend(((k,k+j+1,k+j),(k+(len(ids)-1)*n,k+(len(ids)-1)*n+j,k+(len(ids)-1)*n+j+1)))
                airy=.13+.24*(.5+.5*np.sin(103*travel[ids]+phase))**3+.14*smooth(beyond[ids]/.35)
                weights.extend(np.repeat(airy,n))
            put('Hound turbulent jet',np.vstack(verts),np.array(tris),water,weights)
            gaps+=len(starts)-1
            # Small internal cavities: reversed normals model water-to-air interfaces.
            k=rng.choice(np.flatnonzero(keep & (r>.008)),310)
            angle=rng.uniform(0,2*np.pi,len(k));offset=r[k]*rng.uniform(.05,.44,len(k))
            centers=p[k]+offset[:,None]*(np.cos(angle)[:,None]*a[k]+np.sin(angle)[:,None]*b[k])
            radii=r[k]*rng.uniform(.055,.16,len(k))
            beads('Hound entrained bubbles',centers,radii,tangent[k],air,np.zeros(len(k)),True)
            # Rounded detached ligaments and fine satellites, concentrated after the lip.
            u=(rng.random(650)+sec*.39)%1
            idx=np.minimum((u*(len(p)-1)).astype(int),len(p)-2)
            pos=p[idx].copy()
            spread=.002+.027*smooth(beyond[idx]/.65)
            pos+=rng.normal(size=pos.shape)*spread[:,None]
            radii=(.0011+.0042*rng.random(len(idx))**2)*(.55+.45*smooth(beyond[idx]/.25))
            beads('Hound rounded spray',pos,radii,tangent[idx],water,np.full(len(idx),.18))
            count+=len(k)+len(idx)
        print('V1216 hounds',f,'bubbles_and_drops',count,'detached_intervals',gaps,flush=True)
    return update
