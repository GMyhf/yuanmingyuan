"""Local anatomy, stratified rock plinths and travelling surface waves."""
import bpy
import numpy as np
from dashuifa_v6 import mesh
from opening_v2 import material

def sculpt(local,deer,pose):
    # Inverse pose about the hip, as in src/sculpt/animals.js. Never edit cached arrays.
    p=local.copy()
    x,y,z=p.T
    if deer:
        Y,Z=y,z
        chest,hip,span=.86,.83,1.5
    else:
        a=(0,-.05,-.4)[pose]
        dy=y-.48-(0,.06,0)[pose]
        Y=.48+dy*np.cos(a)+(z+.24)*np.sin(a)
        Z=-.24-dy*np.sin(a)+(z+.24)*np.cos(a)
        chest,hip,span=.47,.45,1
    def bell(u,v,w,h,slope=0):
        return np.exp(-((Z-u+slope*(Y-v))/w)**2-((Y-v)/h)**2)
    shoulder=bell(.28 if deer else .255,chest,.064*span,.117*span,.36)
    thigh=bell(-.38 if deer else -.24,hip,.083*span,.124*span,-.34)
    flank=bell(-.105,chest,.095,.104)
    ribs=bell(.085,chest,.16,.115)*np.cos(77*(Z+.26*Y))
    x*=1+.142*shoulder+.135*thigh-.069*flank+.018*ribs
    y-=.014*bell(.19,chest-.119*span,.114,.051)
    import os
    if deer and os.getenv('YMY_V109'):
        from v109_detail import anatomy
        return anatomy(p,bell)
    return p

def rocks(x,y,top,deer,rng,mat):
    # Broad bearing slab and fractured satellite stones, with a common bedding angle.
    for k in range(8):
        a=k*2.4
        radius=0 if not k else rng.uniform(.59,1.08)
        center=np.array([x+radius*np.cos(a),y+radius*.68*np.sin(a),top-.51])
        h=.525 if not k else rng.uniform(.22,.49)
        scale=[.84 if deer else 1.06,1.01 if deer else .53,h] if not k else [rng.uniform(.32,.66),rng.uniform(.24,.5),h]
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=4,location=center)
        o=bpy.context.object
        o.name='Weathered outcrop'
        m=o.data
        p=np.array([tuple(v.co) for v in m.vertices])
        p=np.sign(p)*abs(p)**.62
        u,v,w=p.T.copy()
        f=np.zeros(len(p))
        for freq in (3,7,15,29):
            f+=.31/freq*np.sin(freq*(u+.6*w)+rng.uniform(0,6))*np.cos(freq*(v-.36*w))
        f-=.107*np.exp(-((w+.21*u-.11*v-.13)/.105)**2)
        p*=1+f[:,None]
        p[:,0]+=.17*w
        p[:,2]+=.12*u-.065*v
        p*=scale
        if not k:p[:,2]=np.minimum(.519,p[:,2]+.135)
        m.vertices.foreach_set('co',p.astype('f').ravel())
        m.polygons.foreach_set('use_smooth',np.ones(len(m.polygons),bool))
        m.materials.append(mat)
        m.update()

def wet():
    from look_v8 import grain
    m=bpy.data.materials['Relief wet rock']
    grain(m,3.6,((.029,.033,.027),(.269,.232,.172)),.94,.023,(.82,1.12,4.8),True)
    tr=m.node_tree
    bs=tr.nodes.get('Principled BSDF')
    bs.inputs['Metallic'].default_value=0
    split=tr.nodes.new('ShaderNodeSeparateXYZ')
    tr.links.new(tr.nodes.new('ShaderNodeNewGeometry').outputs['Position'],split.inputs[0])
    ramp=tr.nodes.new('ShaderNodeMapRange')
    for i,v in enumerate((-8.25,-7.77,.16,.61),1):ramp.inputs[i].default_value=v
    tr.links.new(split.outputs['Z'],ramp.inputs[0])
    tr.links.new(ramp.outputs[0],bs.inputs['Roughness'])

def waves():
    from v102_detail import edge
    pool=bpy.data.objects['Pool']
    mat=pool.data.materials[0]
    bpy.data.objects.remove(pool,do_unlink=True)
    n=960
    rings=186
    X,Y=edge(np.arange(n)*2*np.pi/n)
    r=np.arange(1,rings+1)[:,None]/rings
    x=np.r_[0,(X*r).ravel()]
    y=np.r_[43.4,(43.4+(Y-43.4)*r).ravel()]
    xyz=np.stack([x,y,np.full_like(x,-8.26)],1).astype('f')
    i=np.arange(n*(rings-1))+1
    j=np.where(i%n==0,i-n+1,i+1)
    faces=[(0,k+1,(k+1)%n+1) for k in range(n)]+np.stack([i,i+n,j+n,j],1).tolist()
    m=mesh('Pool',xyz.tolist(),faces,mat,True).data
    ends=np.array([tuple(sp.points[-1].co)[:3] for sp in bpy.data.objects['Tower spray and stag plume'].data.splines])
    hits=ends[(abs(ends[:,0])<4)&(abs(ends[:,2]+8.26)<.05)]
    import os
    if os.getenv('YMY_V106'):
        from v106_water import jets
        hits=np.repeat([xyz[-1]+[0,42.4,-8.62] for xyz,r in list(jets(53))[::2]],9,axis=0)
    assert len(hits)>0
    modes=[]
    for idx,(cx,cy,cz) in enumerate(hits[::9]):
        d=np.hypot(x-cx,y-cy)
        modes.append((d*(12+idx*.75)+idx*1.39,.013*np.exp(-d*.37),.42+.022*idx))
    d=np.hypot(x, y-52.7)
    modes.append((d*9,.019*np.exp(-.24*d),.34))
    def update(f):
        h=.004*np.sin(3*x+5*y-f*.17)*np.sin(2*y+f*.12)
        for phase,amp,speed in modes:h+=amp*np.sin(phase-speed*f)
        xyz[:,2]=-8.26+h
        m.vertices.foreach_set('co',xyz.ravel())
        m.update()
    return update

def features(deer,pose,transform,metal):
    def rx(a):
        c,s=np.cos(a),np.sin(a)
        return np.array([[1,0,0],[0,c,-s],[0,s,c]])
    if deer:
        c,s=np.cos(.35),np.sin(.35)
        R=np.array([[c,0,s],[0,1,0],[-s,0,c]])
        center=np.array([0,1.36,.6])
    else:
        B=rx((0,-.05,-.4)[pose])
        R=B@rx(-(.05,-.1,.3)[pose]-.25)
        center=B@np.array([0,.26,.68])+[0,.48+(0,.06,0)[pose],-.24]
    dark=bpy.data.materials.get('Burnished recess') or material('Burnished recess',(.032,.023,.014),.26)
    from opening_v2 import curves
    paths=[]
    for side in (-1,1):
        eye=np.array([.042*side,.02,.05] if deer else [.028*side,.02,.045])
        rad=.015 if deer else .011
        for pos,size in [(eye,[rad]*3),([.014*side,-.044,.216] if deer else [.009*side,.008,.18],[.005,.004,.003])]:
            bpy.ops.mesh.primitive_uv_sphere_add(segments=16,ring_count=10)
            o=bpy.context.object
            p=np.array([tuple(v.co) for v in o.data.vertices])*size+pos
            o.data.vertices.foreach_set('co',transform(p@R.T+center).astype('f').ravel())
            o.data.materials.append(dark)
            o.data.update()
        t=np.linspace(-1,1,23)
        p=eye+rad*np.stack([side*(.78-.51*t),.15+.77*(1-t*t),t],1)
        paths.append((transform(p@R.T+center),rad*(.13+.15*(1-t*t))))
    curves('Cast eyelids',metal,paths)
