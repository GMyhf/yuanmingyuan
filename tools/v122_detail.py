"""V12.2: cast anatomy, carved stone and local secondary spray."""
import bpy,numpy as np
from mathutils import Vector
from opening_v2 import curves
from dashuifa_v6 import mesh
from v106_water import smooth

def sculpt(p,deer,pose):
    x,y,z=p.T
    if deer:
        # Bulge the cheek behind the eye; retain the muzzle and eye anchor.
        c,s=np.cos(.35),np.sin(.35)
        X=x*c-(z-.6)*s
        Z=x*s+(z-.6)*c
        Y=y-1.36
        d=X*(.19*np.exp(-((Y+.023)/.029)**2-(Z/.047)**2)
             -.09*np.exp(-((Y+.012)/.022)**2-((Z-.105)/.031)**2))
        x+=c*d
        z-=s*d
        x*=1+.095*np.exp(-((y-1.18)/.125)**2-((z-.47)/.05)**2)
        y-=.012*np.exp(-((y-.78)/.09)**2-((z-.31)/.092)**2)
    else:
        a=(0,-.05,-.4)[pose]
        dy=y-.48-(0,.06,0)[pose]
        h=.48+dy*np.cos(a)+(z+.24)*np.sin(a)
        u=-.24-dy*np.sin(a)+(z+.24)*np.cos(a)
        x*=1+.11*np.exp(-((u-.20+.48*(h-.47))/.065)**2-((h-.47)/.118)**2)-.09*np.exp(-((u+.047)/.082)**2-((h-.47)/.078)**2)
    return p

def crown(transform,metal):
    c,s=np.cos(.35),np.sin(.35)
    rot=np.array([[c,0,s],[0,1,0],[-s,0,c]])
    paths=[]
    def cast(p,r):
        paths.append((transform(p@rot.T+[0,1.36,.6]),r))
    for side in (-1,1):
        t=np.linspace(0,1,55)[:,None]
        a,b,d,e=np.array([[.03,.06,-.02],[.1,.2,-.06],[.14,.36,-.03],[.12,.5,.04]])*[side,1,1]
        axis=(1-t)**3*a+3*t*(1-t)**2*b+3*t*t*(1-t)*d+t**3*e
        tangent=np.gradient(axis,axis=0)
        tangent/=np.linalg.norm(tangent,axis=1)[:,None]
        normal=np.cross(tangent,[0,0,1])
        normal/=np.linalg.norm(normal,axis=1)[:,None]
        other=np.cross(tangent,normal)
        for phi in np.arange(8)*np.pi/4:
            q=phi+.46*np.sin(5*t+phi)
            p=axis+(.0206-.013*t)*(normal*np.cos(q)+other*np.sin(q))
            cast(p,.005*np.sin(np.pi*t[:,0])**.45)
        for i in range(3):
            q=np.linspace(0,2*np.pi,65)[:,None]
            r=.023+.0016*np.cos(13*q+i)
            cast(axis[i+1]+r*(normal[i+1]*np.cos(q)+other[i+1]*np.sin(q)),.008+.0015*np.sin(15*q[:,0]))
    curves('Chased antler ridges',metal,paths)

def relief():
    verts=[];faces=[]
    u,v=np.meshgrid(np.linspace(0,1,23),np.linspace(-1,1,13),indexing='ij')
    def leaf(x,y,z,angle,length,width,bend):
        a=length*u
        b=width*v*(.06+np.sin(np.pi*u)**.69)*(.91+.09*np.cos(8*np.pi*u))+bend*u*u
        h=np.sin(np.pi*u)**.62*(.047+.073*(1-v*v)+.032*np.exp(-80*v*v)+.012*np.cos(20*u-6*abs(v)))
        k=len(verts)
        verts.extend(np.stack([x+a*np.cos(angle)-b*np.sin(angle),y-h,z+a*np.sin(angle)+b*np.cos(angle)],2).reshape(-1,3).tolist())
        for i in range(22):
            for j in range(12):
                n=k+13*i+j
                faces.append((n,n+13,n+14,n+1))
    for s in (-1,1):
        for z in (-5.3,-3.2,-1,2.43):
            for a in np.arange(12)*np.pi/6:
                leaf(s*5.66,52.64 if z<0 else 52.96,z,a,.24 if z<0 else .36,.052 if z<0 else .078,.023)
        for j in range(10):
            for sign in (-1,1):
                leaf(s*5.66+sign*.27,52.705,-5.64+j*.677,1.57+sign*.41,.42,.087,sign*.084)
        for j in range(13):
            leaf(s*5.66+(j-6)*.145,52.704,1.34,1.57,.28,.069,0)
    mesh('Undercut foliate panels',verts,faces,bpy.data.materials['Relief pale'],True)

def spray():
    from v105_fluid import mesh as fast
    from opening_v3 import mouths
    lines=bpy.data.objects['Broken streams'].data.splines
    rng=np.random.default_rng(122)
    points=[];scales=[]
    for i,start in enumerate(mouths):
        for j in range(3):
            sp=lines[i*3+j]
            t=np.linspace(0,1,len(sp.points))
            pos=np.array([tuple(pt.co)[:3] for pt in sp.points])
            assert np.linalg.norm(pos[0]-start)<.0001
            # Delayed separation, then a ragged transition into individual beads.
            pos+=(smooth((t-.24)/.76)*(.085*(j-1)))[:,None]*[.18,.93,.32]
            r=(.021 if not j else .010)*(1-.46*t)
            r*=1-smooth((t-.48)/.47)*smooth((np.sin(64*t+i+j)+.75)/.88)
            sp.points.foreach_set('co',np.c_[pos,np.ones(len(t))].astype('f').ravel())
            sp.points.foreach_set('radius',r.astype('f'))
            u=rng.uniform(.38,1,185)
            q=np.stack([np.interp(u,t,col) for col in pos.T],1)
            q+=rng.normal(size=q.shape)*(.004+.084*(u-.38)**2)[:,None]
            points.append(q)
            scales.append((.002+.009*rng.random((len(u),1))**3)*[1,1,1.25])
        # Rebound at the animal, followed by gravity-driven spray.
        n=255
        age=rng.uniform(0,.77,(n,1))
        velocity=rng.normal(0,[.86,.96,1],(n,3))+[0,0,1.15]
        q=pos[-1]+age*velocity-age**2*[0,0,4.905]
        keep=q[:,2]>-8.23
        points.append(q[keep])
        scales.append((.002+.011*rng.random((sum(keep),1))**2)*[1,1,1.6])
    p=np.vstack(points)
    size=np.vstack(scales)
    unit=np.vstack([np.eye(3),-np.eye(3)])
    tri=np.array([(0,1,2),(1,3,2),(3,4,2),(4,0,2),(1,0,5),(3,1,5),(4,3,5),(0,4,5)])
    mat=bpy.data.materials['Sunlit spray']
    fast('Jet satellites',(p[:,None,:]+size[:,None,:]*unit).reshape(-1,3),
         (tri+6*np.arange(len(p))[:,None,None]).reshape(-1,3),mat)
    print('V122 mouth anchors',len(mouths),'drops',len(p),flush=True)

def finish(scene,cam,f,static=True):
    relief()
    if static:spray()
    for m in bpy.data.materials:
        if not m.name.startswith('Bronze patinated'):continue
        tree=m.node_tree
        bs=tree.nodes['Principled BSDF']
        color=bs.inputs['Base Color']
        mix=tree.nodes.new('ShaderNodeMixRGB')
        mix.inputs[0].default_value=.31
        mix.inputs[2].default_value=(.295,.145,.056,1)
        tree.links.new(color.links[0].from_socket,mix.inputs[1])
        tree.links.new(mix.outputs[0],color)
        bs.inputs['Metallic'].default_value=.79
    if f!=180:
        eye,target,lens={108:((-6.8,33,-4.94),(0,41.6,-5.04),33),
                         264:((1.5,37.5,-1.0),(4.6,53,-.75),44)}[f]
        cam.location=eye
        cam.rotation_euler=(Vector(target)-Vector(eye)).to_track_quat('-Z','Y').to_euler()
        cam.data.lens=lens
    print('V122 camera',f,cam.location,flush=True)
