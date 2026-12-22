"""砌筑、收边与石雕。坐标系沿用 dashuifa_v6，水面高程为 -8.119。"""
from pathlib import Path
import bpy
import numpy as np
import math
from mathutils import Vector
from finish9 import T,MATS,basic,img

TAU=math.tau


def mesh(name,verts,faces,mat,smooth=True,col=None):
    pts=np.ascontiguousarray(verts,dtype='f').reshape(-1,3)
    fc=np.ascontiguousarray(faces,dtype='i')
    if not (np.isfinite(pts).all() and fc.ndim==2 and fc.min()>=0 and fc.max()<len(pts)):
        raise ValueError(name)
    me=bpy.data.meshes.new(name)
    me.vertices.add(len(pts))
    me.vertices.foreach_set('co',pts.ravel())
    me.loops.add(fc.size)
    me.loops.foreach_set('vertex_index',fc.ravel())
    me.polygons.add(len(fc))
    me.polygons.foreach_set('loop_start',np.arange(0,fc.size,fc.shape[1],dtype='i'))
    if smooth:me.polygons.foreach_set('use_smooth',np.ones(len(fc),dtype=bool))
    me.materials.append(mat)
    me.update(calc_edges=True)
    ob=bpy.data.objects.new(name,me)
    (col or bpy.context.scene.collection).objects.link(ob)
    return ob


def grid(rows,cols,wrap=False):
    i=np.arange((rows-1)*cols,dtype='i')
    if not wrap:i=i[i%cols!=cols-1]
    j=np.where(i%cols==cols-1,i-cols+1,i+1)
    return np.stack([i,j,j+cols,i+cols],1)


def batch(name,layers,mat,smooth=True):
    verts=[]
    faces=[]
    offset=0
    for v,f in layers:
        v=np.asarray(v).reshape(-1,3)
        verts.append(v)
        faces.append(np.asarray(f)+offset)
        offset+=len(v)
    return mesh(name,np.concatenate(verts),np.concatenate(faces),mat,smooth)


def tube(p,r,n=8):
    p=np.asarray(p,dtype='f')
    d=np.gradient(p,axis=0)
    d/=np.maximum(1.e-7,np.linalg.norm(d,axis=-1,keepdims=True))
    up=np.array([0.,1.,0.])
    if np.abs(d[:,1]).max()>.983:up=np.array([0.,0.,1.])
    a=np.cross(d,up)
    a/=np.maximum(1.e-6,np.linalg.norm(a,axis=-1,keepdims=True))
    b=np.cross(d,a)
    theta=np.arange(n)*TAU/n
    x=a[:,None,:]*np.cos(theta)[None,:,None]+b[:,None,:]*np.sin(theta)[None,:,None]
    pts=p[:,None,:]+x*np.broadcast_to(r,(len(p),))[:,None,None]
    return pts,grid(len(p),n,True)


def stoneblock(name,center,dims,mat,width=.019,rot=(0,0,0),rough=0,rng=None):
    x,y,z=dims
    v=np.array([[i*x*.5,j*y*.5,k*z*.5] for k in (-1,1) for i,j in ((-1,-1),(1,-1),(1,1),(-1,1))])
    if rough:
        v+=rng.uniform(-1,1,v.shape)*[rough,rough,.1*rough]
    ob=mesh(name,v,[(3,2,1,0),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)],mat,False)
    ob.location=center
    ob.rotation_euler=rot
    if width:
        b=ob.modifiers.new('磨圆石棱','BEVEL')
        b.width=min(width,min(dims)*.28)
        b.segments=3
        b.harden_normals=True
    return ob


def shaped(name,verts,faces,mat,bevel=0):
    me=bpy.data.meshes.new(name)
    me.from_pydata(np.asarray(verts).reshape(-1,3).tolist(),[],faces)
    me.materials.append(mat);me.update()
    ob=bpy.data.objects.new(name,me)
    bpy.context.scene.collection.objects.link(ob)
    if bevel:
        b=ob.modifiers.new('打磨','BEVEL')
        b.width=bevel;b.segments=2;b.harden_normals=True
    return ob


def pavement():
    rng=np.random.default_rng(1918)
    mat=bpy.data.materials['Court slate']
    mortar=basic('砌缝 · 粗砂',(.049,.045,.036),.79)
    stoneblock('垫层',(0.,44.,-8.943),(101.,76.,.405),mortar,0)
    # 地面留出真实接缝，分段错缝并保留中央园路。
    y=18.6
    for j in range(37):
        dy=rng.uniform(.79,1.22)
        x=-22.-(j%2)*.81
        while x<22.:
            w=rng.uniform(1.38,2.31)
            cx=x+w*.5
            cy=y+dy*.5
            if (cx/15.3)**2+((cy-47.)/13.)**2>.645:
                h=rng.uniform(.131,.149)
                stoneblock('青石铺地',(cx,cy,-8.697-h*.5+rng.uniform(-.003,.004)),(w-.011,dy-.012,h),
                     mat,rng.uniform(.008,.019),rot=(rng.uniform(-.005,.005),rng.uniform(-.004,.004),0),rough=.005,rng=rng)
            x+=w
        y+=dy
    # 池内为深色衬石，远阶前略抬高。
    stoneblock('池底',(0,44,-9.058),(32,20.8,.38),basic('池底青灰',(.026,.039,.029),.62),.025)


def vault(a,d,z):
    a,d,z=np.broadcast_arrays(a,d,z)
    return np.stack([(15.02+d)*np.sin(a),47.-(13.03+d)*np.cos(a),z],-1)


def coping():
    ivory=bpy.data.materials['Relief ivory']
    trim=bpy.data.materials['Relief carving']
    shadow=bpy.data.materials['Relief edge']
    rng=np.random.default_rng(486)
    profile=[(-.22,-8.84),(-.22,-7.965),(-.282,-7.934),(-.282,-7.868),(-.252,-7.836),
             (-.212,-7.836),(-.20,-7.773),(-.16,-7.749),(.55,-7.749),(.574,-7.786),
             (.574,-7.858),(.548,-7.891),(.509,-7.902),(.502,-7.937),(.46,-7.965),
             (.46,-8.022),(.397,-8.055),(.397,-8.453),(.46,-8.475),(.47,-8.531),
             (.571,-8.545),(.594,-8.576),(.594,-8.79)]
    # 按石块分出竖缝，线脚实切出槽。收窄至端部的半雕花。
    steps=13
    face=grid(len(profile),steps).tolist()
    face.extend([list(range(0,steps*len(profile),steps)),list(reversed(range(steps-1,steps*len(profile),steps)))])
    for k in range(-25,25):
        center=(k+.5)*.0615
        a=center+np.linspace(-.03044,.03044,steps)
        p=np.vstack([vault(a,d,z) for d,z in profile])
        # 面朝外，边角保留投影。
        o=shaped('池沿 · 须弥座',p,[f[::-1] for f in face],ivory,.0072)
        o.location.z=rng.uniform(-.002,.002)
        o.data.materials.append(shadow)
        for poly in o.data.polygons:
            if poly.index//(steps-1)>=18 or 13<=poly.index//(steps-1)<=14:
                poly.material_index=1
    from frieze9 import frieze
    frieze(vault,trim)
    for sign in [-1,1]:
        for k in range(5):
            stoneblock('池栏回折',(sign*15.16,47.74+1.51*k,-8.27),(.762,1.504,1.014),ivory,.023)
            stoneblock('池栏回折 · 压顶',(sign*15.16,47.74+1.51*k,-7.84),(.869,1.50,.168),trim,.024)


def load_mesh(asset,level=0):
    p=MATS/asset/(asset+'.blend')
    key=asset+'_LOD'+str(level)
    with bpy.data.libraries.load(str(p),link=False) as (lib,d):
        if key not in lib.objects:raise ValueError(asset)
        d.objects=[key]
    ob=d.objects[0]
    for m in ob.data.materials:
        if not m:continue
        for n in m.node_tree.nodes:
            if n.type=='TEX_IMAGE' and n.image:
                path=p.parent/'textures'/Path(n.image.filepath.replace('\\','/')).name
                if not path.is_file():
                    raise FileNotFoundError(path)
                n.image.filepath=str(path)
    return ob


def boulders():
    rng=np.random.default_rng(19073)
    types=['rock_07','rock_09','namaqualand_boulder_05']
    rocks=[]
    for asset in types:
        ob=load_mesh(asset,0)
        t=T('卵石 · '+asset)
        directory=asset+'/textures/'+asset
        color=t.tex(directory+'_diff_1k.jpg',uv=True)
        luminance=t.mono(color)
        tinted=t.blend(.69,color,luminance)
        c=t.blend(1.,tinted,(.405,.351,.303),'MULTIPLY')
        rough=t.tex(directory+'_rough_1k.exr',raw=True,uv=True)
        normal=t.node('NormalMap',{'Strength':.92,'Color':t.tex(directory+'_nor_gl_1k.exr',raw=True,uv=True)}).outputs[0]
        wet=t.map(t.add(t.z,t.mul(t.noise(5.2),.26)),-7.42,-8.08)
        c=t.blend(1.,c,t.map(wet,0,1,.96,.42),'MULTIPLY')
        r=t.mul(rough,t.map(wet,0,1,.98,.49))
        mat=t.apply(c,r,normal,Coat_Weight=t.mul(wet,.46),Coat_Roughness=.133)
        ob.data.materials.clear()
        ob.data.materials.append(mat)
        ob.data.polygons.foreach_set('use_smooth',np.ones(len(ob.data.polygons),bool))
        p=np.array(ob.bound_box)
        rocks.append((ob.data,p.mean(0),np.ptp(p,axis=0)))
    bases=[]
    for j,ob in enumerate(sorted([o for o in bpy.context.scene.objects if o.name.startswith('Weathered outcrop')],key=lambda o:o.name)):
        if j%8==0:
            bases.append(np.array(ob.location))
            continue
        bpy.data.objects.remove(ob,do_unlink=True)
    assert len(bases)==11
    for k,(x,y,z) in enumerate(bases):
        count=21 if not k else 12
        for j in range(count):
            a=(j+.33)*2.4+k*1.607
            stone,center,size=rocks[int(rng.integers(3))]
            ob=bpy.data.objects.new('湿石 · 池岛',stone)
            bpy.context.scene.collection.objects.link(ob)
            R=rng.uniform(.519,1.062)
            if not k:R*=1.27
            width=rng.uniform(.596,1.468) if j else 1.79
            pos=Vector((x+np.cos(a)*R*1.34,y+np.sin(a)*R,-8.115-.115*rng.random()))
            ob.rotation_euler=(rng.uniform(-.32,.27),rng.uniform(-.22,.37),a)
            scale=width/max(size[:2])
            ob.scale=(scale*rng.uniform(.7,1.18),scale,scale*rng.uniform(.60,.884))
            ob.location=pos-ob.rotation_euler.to_matrix()@Vector(center*np.array(ob.scale))
    return bases
