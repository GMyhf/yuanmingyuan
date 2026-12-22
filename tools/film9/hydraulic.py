"""喷泉形态研究。沿自由抛物线计算十股水、分叉和飞沫，按时间求值并写入形态键。"""
import math
import json
import numpy as np
import bpy
from finish9 import T
from geometry9 import mesh, grid, TAU

WATER=-8.119
G=9.81


def shaders():
    t=T('池水 · 倒影')
    # 近水线以长波为主。高频法线仅用于破碎倒影。
    ripple=t.noise(9.15,4.3,.57,xyz=t.scale(t.pos,(.62,1.61,1)),dist=.255)
    n=t.bump(ripple,.015,.28)
    r=t.node('VectorMath',[t.pos,(0.,41.64,WATER)],operation='DISTANCE').outputs['Value']
    churn=t.map(t.add(r,t.mul(t.noise(2.53,4.1,.66,dist=.86),1.187)),2.034,3.686,1.,0.)
    bubbles=t.noise(38.,2.4,.59,dist=.22)
    white=t.mul(churn,t.map(t.add(bubbles,t.mul(.469,ripple)),.733,.994))
    n=t.bump(bubbles,.019,t.mul(.254,churn),n)
    base=t.blend(white,(.025,.057,.046),(.717,.764,.719))
    pool=t.apply(base,t.map(white,.0,.65,.083,.326),n,IOR=1.333,Metallic=.09,Transmission_Weight=t.map(white,0.,.87,.60,.06),Coat_Weight=.24,Coat_Roughness=.063)
    def refract(t,scatter,roughness,normal=None):
        # 细流中空气泡混入逐渐增多。只有阴影射线使用透射近似。
        t.apply((.929,.94,.925),roughness,normal,IOR=1.333,Transmission_Weight=t.diff(1.,scatter))
        shadow=t.node('LightPath').outputs['Is Shadow Ray']
        thin=t.node('BsdfTransparent',[(.803,.824,.827,1.)])
        mix=t.node('MixShader',[shadow,t.bs.outputs[0],thin.outputs[0]])
        t.plug(t.out.inputs["Surface"],mix.outputs[0])
        return t.mat
    t=T('水束 · 透光')
    foam=t.noise(52,3,.645,xyz=t.scale(t.pos,(.623,1.17,1.03)),dist=.52)
    n=t.bump(foam,.008,.378)
    stream=refract(t,t.map(foam,.39,.64,.013,.264),t.map(foam,.31,.63,.026,.106),n)
    t=T('跌水 · 薄幕')
    displacement=t.noise(3.86,4,.58,xyz=t.scale(t.pos,(6,1.2,.74)),dist=.43)
    n=t.bump(displacement,.017,.51)
    fall=refract(t,t.map(displacement,.25,.64,.07,.485),.092,n)
    t=T('水雾 · 微滴')
    mist=refract(t,.32,.096)
    return pool,stream,fall,mist


def animate(obj,fn,period,save,frame):
    if not save:return
    me=obj.data
    obj.shape_key_add(name='Basis',from_mix=False)
    for j in range(period):
        kb=obj.shape_key_add(name=f'流相 {j:02d}',from_mix=False)
        pos=np.ascontiguousarray(fn(j/period),dtype='f').reshape(-1,3)
        if not np.isfinite(pos).all() or len(pos)!=len(me.vertices):
            raise ValueError(obj.name)
        kb.data.foreach_set('co',pos.ravel())
        for k in range(int(106/period)-1, int(337/period)+2):
            f=k*period+j
            for d in (-1,0,1):
                kb.value=1.-abs(d)
                kb.keyframe_insert(data_path="value",frame=f+d)
    animation=me.shape_keys.animation_data
    for layer in animation.action.layers:
        for strip in layer.strips:
            bag=strip.channelbag(animation.action_slot)
            if bag:
                for fc in bag.fcurves:
                    for k in fc.keyframe_points:k.interpolation='LINEAR'
    print('Animated',obj.name,len(me.vertices),period,flush=True)


def ribbons(scene,mat,save,frame):
    from mathutils import Vector
    from mathutils.bvhtree import BVHTree
    n=288
    outlet=np.array(json.loads(scene['outlets']))
    rng=np.random.default_rng(5020)
    count=len(outlet)
    start=outlet.copy()
    target=np.array([[0.,42.24,-5.62],[0.,40.84,-5.67],[0.,41.57,-5.45],
                     [0.,40.73,-5.59],[0.,42.65,-5.56],
                     [0.,42.51,-5.65],[0.,40.78,-5.73],[0.,41.93,-5.47],
                     [0.,41.23,-5.54],[0.,42.69,-5.38]])
    assert len(target)==count==10
    size=np.abs(outlet[:,0])
    h=.218+.081*size+rng.uniform(-.09,.16,count)
    ti=np.sqrt(8*h/G)
    # 水流遇到铜鹿表面的第一个三角面时终止，不把弹起的水滴留在空气里。
    body=scene.objects['Stag']
    context=bpy.context
    context.view_layer.update()
    tree=BVHTree.FromObject(body,context.evaluated_depsgraph_get())
    inv=body.matrix_world.inverted()
    end=target.copy()
    for j in range(count):
        def now(t):
            p=(1-t)*start[j]+target[j]*t
            p[2]+=h[j]*4*t*(1.-t)
            return inv@Vector(p)
        before=now(0)
        for k in range(1,81):
            after=now(k/80)
            delta=after-before
            hit,normal,face,dist=tree.ray_cast(before,delta.normalized(),delta.length)
            if hit is not None:
                end[j]=body.matrix_world@hit
                ti[j]*=(k-1+dist/delta.length)/80.
                break
            before=after
        else:
            raise ValueError('水流未触及铜鹿 '+str(j))
    scene['impacts']=json.dumps(end.tolist())
    # 向鹿座周围添加发散的短水束。中心保留通透区域。
    theta=np.arange(14)*2.399963
    uv=np.stack([np.cos(theta),np.sin(theta)],1)
    base=np.array([0.,41.77,-7.52])
    p=base+np.column_stack([uv*.79,np.zeros(len(theta))])
    q=base+np.column_stack([uv*rng.uniform(1.69,2.55,(len(theta),1)),np.full(len(theta),WATER+.015-base[2])])
    start=np.vstack([start,p])
    end=np.vstack([end,q])
    ti=np.r_[ti,np.sqrt(8*rng.uniform(.68,1.64,len(theta))/G)]
    velocity=(end-start)/ti[:,None]+np.array([0.,0.,G*.5])*ti[:,None]
    radius=np.r_[rng.uniform(.0163,.0214,count),rng.uniform(.011,.019,len(theta))]
    def flight(t,ind):
        dt=t*ti[ind,None]
        return start[ind]+velocity[ind]*dt-dt**2*np.array([0.,0.,.5*G])
    # 网格截面垂直于流速。外层细水丝在后半段打断规则的管状轮廓。
    ids=np.r_[np.arange(len(start)),np.tile(np.arange(count),4)]
    m=len(ids)
    r0=radius[ids,None].copy();r0[len(start):]*=rng.uniform(.211,.413,(4*count,1))
    arm=np.r_[np.zeros(len(start)),np.ones(4*count)][:,None]
    phase=rng.uniform(0,TAU,(m,1))
    freedom=rng.uniform(.62,1.3,(m,1))
    t=np.linspace(0,1,n)[None,:]
    dt=t*ti[ids,None]
    origin=start[ids,None,:]+dt[:,:,None]*velocity[ids,None,:]-dt[:,:,None]**2*np.array([0.,0.,G*.5])
    tangent=velocity[ids,None,:]-np.array([0.,0.,G])*dt[:,:,None]
    speed=np.linalg.norm(tangent,axis=2,keepdims=True)
    tangent/=speed
    a=np.cross(tangent,[0.,0.,1.]);a/=np.linalg.norm(a,axis=2,keepdims=True)
    b=np.cross(tangent,a)
    sides=9
    u=np.arange(sides)*TAU/sides
    circle=a[:,:,None,:]*np.cos(u)[None,None,:,None]+b[:,:,None,:]*np.sin(u)[None,None,:,None]
    section=np.sqrt(speed[:,0:1,0]/speed[:,:,0])
    def stream(phase_time):
        beta=phase_time*TAU
        turns=np.maximum(2,np.rint(6.4*ti[ids,None]))
        wave=turns*TAU*t-11*beta+phase
        drift=turns*.411*TAU*t-5*beta+2.4*phase
        ripple=19*TAU*t-10*beta+phase
        noise=42*TAU*t-13*beta+2*phase
        flutter=1.+.242*np.sin(wave)+.203*np.sin(2*wave+drift)+.245*t*np.sin(ripple)+.172*np.sin(noise)
        thickness=np.maximum(.003,1.-.677*t**1.5)*r0*section*np.maximum(.015,flutter)
        broken=np.clip(2.21*t-.329+.5*arm,0,1)*np.clip(2.41*np.cos(5.59*TAU*t+phase-8*beta)+.977*np.sin(ripple)+.82*np.cos(noise)+.69,0,.999)
        thickness*=1-broken
        off=t**1.08*(.058+.109*arm)*freedom
        lateral=a*(off*(.975*np.sin(drift)+.43*np.sin(wave)+.271*np.sin(ripple)+.153*np.sin(noise)))[:,:,None]
        vertical=b*(off*(.81*np.cos(2*drift+phase)+.39*np.cos(wave)+.173*np.cos(ripple)+.121*np.cos(noise)))[:,:,None]
        center=origin+lateral+vertical
        center[:,:,2]+=.053*np.sin(phase-beta)*4*t*(1.-t)
        detail=(1+.251*np.sin(wave[:,:,None]+3*u)+.156*np.cos(drift[:,:,None]+2*u))
        return center[:,:,None,:]+circle*(detail*thickness[:,:,None])[:,:,:,None]
    faces=(grid(n,sides,True)+np.arange(m)[:,None,None]*(n*sides)).reshape(-1,4)
    obj=mesh('喷泉 · 十犬射水与鹿座回流',stream(frame/43),faces,mat)
    animate(obj,stream,43,save,frame)
    return start,end,ti,velocity


def curtain(mat,save,frame):
    rng=np.random.default_rng(872)
    n=280; steps=34
    i,t,x=np.meshgrid(np.arange(10),np.linspace(0.,1.,steps),np.linspace(-1.,1.,n),indexing='ij')
    x*=1.438-.042*i
    front=54.147+.3*i
    lip=-7.18+.85*i+.073
    hold=rng.uniform(-.012,.012,(10,1,n))
    def sheet(phase):
        a=phase*TAU
        b=4.83*x+1.79*i
        c=13*t-4*a+b
        stretch=.355+.045*np.sin(b+a)+.019*np.sin(23*x-i)
        y=front-stretch*t+t*t*(.025*np.cos(c)+.012*np.sin(29*x+c)+.024*np.sin(73*x+2*t))+hold*t
        z=lip-.895*t*t+.009*np.sin(b+3*a)
        u=x+.025*np.sin(5.7*x+3*t+i-2*a)*t
        return np.stack([u,y,z],axis=-1)
    face=grid(steps,n)
    faces=(face+np.arange(10)[:,None,None]*(n*steps)).reshape(-1,4)
    obj=mesh('喷泉 · 十层叠瀑',sheet(frame/37),faces,mat)
    animate(obj,sheet,37,save,frame)


def drops(params,mat,save,frame):
    start,end,ti,velocity=params
    rng=np.random.default_rng(12940)
    # 随流的小水滴与落水后的反弹。短暂中断的水滴在收尾处缩到微小尺度。
    free=30693; splash=15021; foam=5817
    period=59
    count=free+splash+foam
    idx=np.r_[rng.integers(0,10,free*2//3),rng.integers(10,len(start),free-free*2//3)]
    src=start[idx].copy()
    lengths=ti[idx].copy()
    velocities=velocity[idx]+rng.normal(0,0.16,(free,3))*rng.uniform(.347,1.601,(free,1))
    # 水束沿程脱离。外围水珠逐步受空气阻力影响。
    outer=rng.random(free)
    velocities[:,2]+=outer**4*rng.uniform(-.49,.14,free)
    velocities[:,:2]*=1.-.031*outer[:,None]**3
    # 反弹起点围绕鹿座或犬流落点，不与主体混成实心一团。
    contact=end[np.r_[rng.integers(0,10,splash*2//3),rng.integers(10,len(end),splash-splash*2//3)]].copy()
    contact+=rng.normal(0,.064,contact.shape)
    contact[:,2]=np.maximum(WATER,contact[:,2])
    speed=rng.uniform(-1.44,2.71,splash)
    speed=np.where(contact[:,2]<WATER+.18,rng.uniform(.86,2.81,splash),speed)
    vt=rng.normal(0,1.17,(splash,3))
    on_body=contact[:,2]>WATER+.46
    vout=vt[on_body,0]
    vt[on_body,0]=np.sign(contact[on_body,0])*(.29+np.abs(vout)*.95)
    vt[on_body,1]+=np.sign(contact[on_body,1]-41.61)*.436
    vt[:,2]=speed
    dt=(speed+np.sqrt(speed**2+2*G*(contact[:,2]-WATER)))/G
    i=rng.integers(0,10,foam)
    jets=np.stack([rng.uniform(-1.,1.,foam)*(1.438-.042*i),53.81+.3*i+rng.normal(0,.08,foam),-7.98+.85*i],1)
    height=rng.uniform(.026,.211,foam)
    steam=np.stack([rng.normal(0,.38,foam),rng.normal(-.31,.29,foam),np.sqrt(2*G*height)],1)
    src=np.vstack([src,contact,jets])
    velocities=np.vstack([velocities,vt,steam])
    lengths=np.r_[lengths,dt,np.sqrt(8*height/G)]
    phase=rng.random(count)
    clock=np.maximum(1,np.floor(period/24/lengths))
    r=.00151+.01237*rng.random(count)**1.741
    r[:free]*=1.17-.44*outer
    r[free:free+splash]*=rng.uniform(.535,1.361,splash)
    r[free+splash:]*=1.38
    # 短轴贴合圆滴，长轴沿速度方向延展。跨周期时显式消隐。
    points=np.array([[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]],dtype=float)
    polys=np.array([[0,2,4],[2,1,4],[1,3,4],[3,0,4],[2,0,5],[1,2,5],[3,1,5],[0,3,5]])
    def form(u):
        tau=(phase+clock*u)%1
        age=tau*(period/24.)/clock
        time=np.minimum(lengths,age)
        s=src+velocities*time[:,None]-np.array([0,0,.5*G])*time[:,None]**2
        motion=velocities-np.array([0.,0.,G])*time[:,None]
        vel=motion/np.maximum(.001,np.linalg.norm(motion,axis=1,keepdims=True))
        rad=np.clip(np.minimum(time,lengths-time)*24.-.94,.00003,1)*r
        displace=points+vel[:,None,:]*np.sum(vel[:,None,:]*points,axis=2,keepdims=True)*.40
        return s[:,None,:]+displace*rad[:,None,None]
    face=(polys+6*np.arange(count)[:,None,None]).reshape(-1,3)
    obj=mesh('喷泉 · 飞沫',form(frame/period),face,mat)
    animate(obj,form,period,save,frame)
    if hasattr(obj,'cycles'):obj.cycles.motion_steps=2


def basin(mat,save,frame):
    a,r=np.meshgrid(np.linspace(-np.pi*.5,np.pi*.5,377),np.linspace(.001,1,124))
    x=15.07*np.sin(a)*r
    y=47.-13.11*np.cos(a)*r
    u=np.hypot(x,y-41.66)
    v=np.hypot(.82*x,y-53.)
    def wave(phase):
        q=phase*TAU
        z=WATER+.009*np.sin(9*u-3*q)*np.exp(-.27*u)
        z+=.0053*np.sin(13.8*v-3*q)+.006*np.cos(6.8*y+1.76*x-2*q)
        z+=.004*np.sin(4.72*x+9.73*y+6*q)+.0038*np.sin(17*x-2.15*y+4*q)
        z+=(.029*np.sin(15*u+3*x+1.3*y-6*q)+.018*np.cos(21*x+13*y-4*q))*np.exp(-.33*(u-1.65)**2)
        return np.stack([x,y,z],axis=2)
    obj=mesh('喷泉 · 受水池',wave(frame/55),grid(*a.shape)[:,::-1],mat)
    animate(obj,wave,55,save,frame)
    mesh('喷泉 · 池尾',[(-14.81,46.98,WATER-.010),(14.81,46.98,WATER-.010),(14.81,54.3,WATER-.01),(-14.81,54.3,WATER-.01)],[(0,1,2,3)],mat,False)


def build(scene,save,frame):
    pool,stream,fall,foam=shaders()
    basin(pool,save,frame)
    params=ribbons(scene,stream,save,frame)
    curtain(fall,save,frame)
    drops(params,foam,save,frame)
