"""背景树阵、叶片、剪形灌木及少量飘落物。"""
import math
from pathlib import Path
import bpy
import numpy as np

from geometry9 import load_mesh,mesh,batch,tube,TAU
from finish9 import basic,T


def leaf_shader(name,low,high,c=.16,shape=False):
    t=T(name)
    field=t.noise(2.2,3.2)
    tint=t.map(field,.315,.733)
    green=t.blend(tint,low,high)
    if shape:
        tex=t.tex('tree_small_02/textures/tree_small_02_leaves_diff_1k.png',uv=True)
        green=t.blend(.32,green,tex,'MULTIPLY')
    t.apply(green,.57,Specular_IOR_Level=.25)
    transmit=t.node('BsdfTranslucent',{'Color':green})
    shader=t.node('MixShader',[c,t.bs.outputs[0],transmit.outputs[0]]).outputs[0]
    if shape:
        opacity=t.tex('tree_small_02/textures/tree_small_02_leaves_alpha_1k.png',raw=True,uv=True)
        passthrough=t.node('BsdfTransparent')
        shader=t.node('MixShader',[t.map(opacity,.316,.74),passthrough.outputs[0],shader]).outputs[0]
    t.plug(t.out.inputs[0],shader)
    return t.mat


def wood(motion=False):
    rng=np.random.default_rng(1208)
    ob=load_mesh('tree_small_02',1)
    a=leaf_shader('林间 · 白蜡叶',(.028,.051,.021),(.227,.264,.064),.31,True)
    for i,mat in enumerate(ob.data.materials):
        if 'leaves' in mat.name:ob.data.materials[i]=a
    height=ob.dimensions.z
    def elm(x,y,z,h,label):
        copy=bpy.data.objects.new(label,ob.data)
        bpy.context.scene.collection.objects.link(copy)
        copy.location=x,y,z
        s=h/height
        copy.scale=(s*rng.uniform(.80,1.18),s*rng.uniform(.90,1.21),s)
        copy.rotation_euler=(rng.uniform(-.115,.135),rng.uniform(-.123,.113),rng.random()*TAU)
        return copy
    # 留出石拱后方的天空。各树复用同一份几何和 UV。
    for side in (-1,1):
        for x,y,h in [(6.3,72,10.8),(12.3,69,13.4),(17.4,76,16.9),(19.4,68,16.7),
                      (22.9,62,15.3),(28.6,66,21.1),(11.0,85,15.4),(26.8,84,21.7),
                      (20.7,53,14.3),(23.8,48,15.8),(18.5,43,11.4),(25.8,39,16.2),
                      (28,33,22),(21.1,26,16.6),(25.1,14,17.5),(18.2,9.6,13.8)]:
            elm(side*(x+rng.uniform(-1.8,1.8)),y+rng.uniform(-3,3),-8.98,h*rng.uniform(.90,1.14),'远林 · 层叠')
    for x,y,h in [(-19.4,29,15.),(-27.6,25.5,20.),(-15.6,20.5,15.5),(19,32,14.4),
                  (-12,-2,16.5),(3,-7,18.4),(11.4,-3,16.)]:
        elm(x,y,-9,h,'庭荫 · 镜外')
    for side in (-1,1):
        for x,y,h in [(25.4,53.5,15.2),(31.7,60.16,12.5),(39.88,64.83,16.8),(42.58,47.45,17.54),
                      (46.83,59.2,19.1),(32.54,51.,10.41),(29.9,75.8,14.18),(38.92,78.318,20.1)]:
            elm(side*x,y,-8.91,h,'深庭 · 远景')
    for x,y,h in [(-29.6,64.9,10.4),(-22.3,59.8,8.9),(-37.,68.4,11.5),(-44.7,68.6,12.8),
                  (-47.83,77.7,14.1),(-54.3,75.4,16.36),(-32.7,71.34,14.31),(-38.7,76.8,13.21),
                  (-54.8,83.2,16.9),(-43.4,63.4,10.38),(-52.6,68.4,11.46),(-56.21,65.5,9.26)]:
        elm(x,y,-8.55,h,'林带 · 北坡')
    # 长焦视向后方添山坡树阵。树的根部藏入坡面。
    from geometry9 import stoneblock
    rise=basic('北坡 · 远岸',(.042,.049,.016),.87)
    stoneblock('北坡 · 草岸',(-40.9,65.33,-5.61),(35.11,17.93,6.85),rise,.182,(0,-.045,.017))
    for j in range(19):
        x=-25.4-j*1.831
        elm(x,57.77+4.998*rng.random(),-3.465,4.977+3.13*rng.random(),'林带 · 低树')
    for j,(x,y,h,a) in enumerate([(-11.9,23.1,12.54,.825),(11.83,22.,13.1,3.892)]):
        o=elm(x,y,-8.87,h,'近树 · 障景')
        o.scale=(h/4.56,)*3
        o.rotation_euler=(.06,.22 if x<0 else -.2,a)
        if motion:wind(o,43+j,1.37*j)
    for j,t in enumerate([obj for obj in bpy.context.scene.objects if obj.name.startswith(('远林','庭荫'))]):
        x,y,z=t.location
        if (y<45 and abs(x)>11) or (abs(x)>23 and y<57):
            bpy.data.objects.remove(t,do_unlink=True)
        elif motion:
            wind(t,j,float(rng.random()*TAU))
    return elm


def leaf_mesh(label,p,d,w,mat,rng):
    n=len(p)
    if n==0:return
    z=np.array([0.,0.,1.])
    across=np.cross(d,z)
    across/=np.maximum(.0001,np.linalg.norm(across,axis=1,keepdims=True))
    # 叶面轻折，让叶缘和中脉能接住来自侧面的光。
    across=(across+z*rng.normal(0,.32,(n,1)))*w[:,None]
    low=p+.41*d-z*w[:,None]*.20
    vertices=np.stack([p,low-across,low+z*w[:,None]*.41,low+across,p+d],axis=1)
    faces=np.array([(0,1,2),(0,2,3),(2,1,4),(2,4,3)])
    return mesh(label,vertices,(faces+np.arange(n)[:,None,None]*5).reshape(-1,3),mat,True)


def parterre():
    rng=np.random.default_rng(641)
    olive=leaf_shader('斜坡 · 新叶',(.046,.066,.018),(.246,.251,.061),.28)
    box=leaf_shader('斜坡 · 旧叶',(.013,.028,.005),(.12,.164,.033),.30)
    cypress=leaf_shader('瓶梅 · 绿枝',(.016,.032,.017),(.109,.159,.058),.31)
    stem=basic('短枝',(.073,.043,.014),.73)
    boughs=[]
    positions=[]
    for s in [-1,1]:
        for k in [0,1]:
            y=56.34-k*.86
            # 让枝叶成团、枝梢外垂，露出一部分花槽。
            for j in range(147):
                x=rng.uniform(6.75,22.85)
                if j%5==0 and k==1:continue
                base=.256-(x-6.8)*.28-1.94*k
                crown=rng.uniform(.17,.41)
                reach=rng.uniform(.18,.46)
                cnt=rng.integers(70,152)
                rad=rng.random(cnt)**.38
                a=rng.random(cnt)*TAU
                u=np.cos(a)*rad*reach
                v=np.sin(a)*rad*.295
                h=np.sqrt(np.maximum(.001,1.-rad**2))*crown+rng.normal(0,.051,cnt)
                positions.append(np.stack([s*(x+u),y-.03+v,base+.047+h-.28*u],1))
                if rng.random()<.57:
                    t=np.linspace(0,1,15)
                    xpos=s*(x+.19*np.sin(t*3.32))
                    ypos=y-.37*np.sin(t*2.1)
                    zpos=base+.073+.17*np.sin(t*3.34)-rng.uniform(.37,.83)*t**1.4
                    pts=np.stack((xpos,ypos,zpos),1)
                    boughs.append(tube(pts,.014-.011*t,5))
                    positions.append(np.repeat(pts,4,axis=0)+rng.normal(0,.054,(60,3)))
            for j in [6.95,11.11,15.27,19.43]:
                u=np.linspace(0,1,16)
                z=.14-(j-6.8)*.28-1.94*k+.74
                boughs.append(tube(np.stack([s*j+.003*u,y+.0*u,z+.45*u],1),.026-.009*u,7))
        # 枝叶代替早期的同心灰锥。花瓶的比例沿用底模。
        for x,z,h in [(4.317,-2.384,1.876)]:
            n=5800
            t=rng.random(n)**1.31
            a=rng.random(n)*TAU
            r=(.373-.261*t)*(.98+.19*np.sin(t*19.76+.22*a)+rng.normal(0,.173,n))
            r*=np.clip((1-t)*8,.04,1.)
            p=np.stack([s*x+r*np.cos(a),53.5+r*np.sin(a),z+1.35+t*h],1)
            q=np.stack([.084*np.cos(a),.084*np.sin(a),rng.uniform(.07,.18,n)],1)
            leaf_mesh('瓶栽 · 针叶',p,q,rng.uniform(.015,.037,n),cypress,rng)
            t=np.linspace(0,1,40)
            for a in np.arange(11)*TAU/11:
                boughs.append(tube(np.stack([s*x+.236*np.sin(t*np.pi)*np.cos(a),
                  53.5+.254*np.sin(t*np.pi)*np.sin(a),z+1.3+h*t],1),.043-.04*t,6))
    batch('花台 · 枝',boughs,stem)
    p=np.concatenate(positions)
    n=len(p)
    a=rng.random(n)*TAU
    d=np.stack([np.cos(a),np.sin(a),rng.uniform(-.9,1.24,n)],1)*rng.uniform(.066,.159,(n,1))
    for i,mat in enumerate([box,olive,box]):
        leaf_mesh('花台 · 小叶',p[i::3],d[i::3],rng.uniform(.019,.048,len(p[i::3])),mat,rng)

def scatter():
    rng=np.random.default_rng(912)
    for c in [(.242,.091,.023),(.197,.146,.035),(.091,.065,.022),(.105,.128,.035)]:
        pile=basic('庭中落叶',c,.76)
        a=rng.uniform(-1.18,1.18,164)
        dr=.76+np.minimum(5.8,rng.exponential(1.51,len(a)))
        p=np.stack([(15.02+dr)*np.sin(a),47-(13.03+dr)*np.cos(a),rng.uniform(-8.699,-8.679,len(a))],1)
        d=rng.normal(0.,.071,(len(p),3))
        d[:,2]=rng.uniform(.0,.027,len(p))
        leaf_mesh('落叶 · 溅水缘',p,d,rng.uniform(.013,.033,len(p)),pile,rng)

def wind(ob,n,t0):
    # 围绕每株树自身的根部轻摆，幅度不足四分之一度。
    x,y,z=ob.rotation_euler[:]
    for f in range(100,348,4):
        t=(f-108)/24.
        a=.59*math.sin(2.77*t+.17*n)+.32*math.sin(1.45*t+t0)+.16*math.sin(4.67*t+.81*n)
        b=.65*math.cos(1.51*t+.4+n*.27)+.29*math.sin(2.96*t+t0)+.21*math.sin(4.11*t-.6*t0)
        ob.rotation_euler=x+.0028*a,y+.0044*b,z
        ob.keyframe_insert(data_path='rotation_euler',frame=f,index=0)
        ob.keyframe_insert(data_path='rotation_euler',frame=f,index=1)


def shrubs():
    # 斜阶两侧的散生灌木，枝叶围绕不同枝干聚生。树顶轮廓不剪成规则球体。
    rng=np.random.default_rng(790)
    gloss=leaf_shader('海棠 · 叶面',(.019,.052,.018),(.117,.153,.039),.253)
    gold=leaf_shader('海棠 · 阳面',(.068,.073,.017),(.286,.229,.055),.325)
    sprigs=basic('花木 · 侧枝',(.05,.028,.013),.732)
    branches=[]
    leaves=[]
    for d in (-1,1):
        for x,y,z,r,count in [(9.66,54.216,-3.69,1.35,29),(13.74,54.45,-6.966,1.47,38),
                              (16.96,52.812,-8.66,1.456,39),(20.43,55.19,-8.66,1.24,32),
                              (8.79,56.79,.788,1.055,18),(12.126,57.83,-.767,1.30,29)]:
            for j in range(count):
                root=np.array((x*d,y,z))
                a=rng.random()*TAU
                amp=r*rng.uniform(.43,1.37)
                top=root+[amp*np.sin(a),amp*np.cos(a)*.637,(2.-.67*amp/r)*r*rng.uniform(.54,1.51)]
                m1=root+[.24*(top[0]-root[0]),.21*(top[1]-root[1]),r*.48]
                m2=top-rng.normal([0.,0.,.37],[.16,.15,.12])
                t=np.linspace(0,1,12)[:,None]
                b=(1.-t)**3*root+3*t*(1.-t)**2*m1+3*t**2*(1.-t)*m2+t**3*top
                branches.append(tube(b,np.linspace(.031,.006,12),5))
                for k in (7,9,11):
                    n=rng.integers(31,115)
                    center=b[k]+rng.normal(0,.083,3)
                    leaves.append(center+rng.normal(0,[.201,.187,.128],(n,3)))
    batch('院隅 · 海棠枝',branches,sprigs)
    p=np.vstack(leaves)
    n=len(p)
    a=rng.random(n)*TAU
    d=np.stack([np.cos(a),np.sin(a),rng.uniform(-1.11,1.12,n)],1)*rng.uniform(.085,.161,(n,1))
    warm=rng.uniform(0,1,n)<.147
    for mask,m in [(warm,gold),(~warm,gloss)]:
        leaf_mesh('院隅 · 海棠',p[mask],d[mask],rng.uniform(.023,.061,mask.sum()),m,rng)
