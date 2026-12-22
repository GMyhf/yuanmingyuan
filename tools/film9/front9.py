"""立面装配与院墙，保留底模的庭院坐标、斜台地和栏杆。"""
import math
import bpy
import numpy as np
import restoration,crest9
from geometry9 import grid,tube,batch,stoneblock,mesh,TAU
from finish9 import stone,basic

def strip(s):
    # 只移除由本镜重做的部位。严查底模结构，避免误套到其他版本。
    if len(s.objects)!=611 or len([o for o in s.objects if o.name.startswith('Hound')])!=10:
        raise RuntimeError('底模与第 9 镜研究版不匹配')
    for ob in tuple(s.objects):
        remove=ob.name.startswith(('Acanthus and mouldings','Carved roses and coping','Fluted stone florets','Fluted conch'))
        if ob.name.startswith('Ashlar'):
            i=int(ob.name.partition('.')[2] or 0)
            remove=not (81<=i<=84 or 151<=i<=154 or 181<=i<=198 or 200<=i<=217)
        if ob.name.startswith('Turned stone'):
            remove=min(v[1] for v in ob.bound_box)+ob.location.y<55.8
        if remove:bpy.data.objects.remove(ob,do_unlink=True)


def profile(x,y,z,rows,material,name,flutes=20):
    # 旋制石胎。每一层还可带有不同纵向凹槽深度。
    count=flutes*8
    p=np.asarray([(t,r,o[0] if o else 0) for t,r,*o in rows])
    t,r,a=p.T
    angle=np.arange(count)*TAU/count
    rr=r[:,None]+a[:,None]*(.38-.5*np.cos(flutes*angle)-.12*np.cos(2*flutes*angle))
    v=np.stack([x+rr*np.cos(angle),y+rr*np.sin(angle),z+t[:,None]+0*rr],axis=-1)
    return mesh(name,v,grid(len(rows),count,True),material)


def finials(side,light,mat,shade):
    x=side*6.58;y=53.39
    for z,w,h in ((1.11,1.994,.161),(1.246,1.643,.134),(1.46,1.138,.38),(1.70,1.263,.14),(1.826,1.423,.125)):
        stoneblock('柱顶 · 方涩',(x,y,z),(w,w,h),light if h<.18 else mat,.028)
    profile(x,y,1.88,[
         (0,.55),(.032,.638),(.073,.638),(.106,.577),(.153,.47),(.286,.343),(.49,.276,.029),
         (.544,.3),(.579,.488),(.648,.5),(.688,.428),(.863,.494,.04),(1.070,.474,.051),
         (1.39,.368,.045),(1.62,.309,.028),(1.901,.234,.019),(2.128,.231),
         (2.174,.297),(2.221,.311),(2.249,.256),(2.343,.207),(2.528,.291,.021),
         (2.625,.374),(2.664,.433),(2.729,.416),(2.779,.352),(2.827,.358,.035),
         (3.03,.381,.062),(3.177,.298,.051),(3.298,.172,.03),(3.325,.031),(3.325,.001)
    ],mat,'柱顶 · 宝瓶',14)
    layers=[]
    # 贴身涡卷由瓶颈向下展开，一对钩状叶饰托住莲心。
    for a in np.arange(4)*TAU/4:
        for d in (-1,1):
            v=np.array([(.225,.265,2.64),(.267,.205,2.48),(.259,.156,2.29),(.327,.141,2.041),
                        (.416,.155,1.72),(.531,.19,1.406),(.561,.22,1.12),(.51,.293,.945),
                        (.408,.384,.872),(.233,.475,.899),(.171,.526,1.031),(.209,.519,1.131),(.296,.471,1.114)])
            t=np.linspace(0,1,87)
            span=np.linspace(0,1,len(v))
            u,r,w=np.array([np.interp(t,span,c) for c in v.T])
            u*=d
            pts=np.array([x+u*np.cos(a)+r*np.sin(a),y+u*np.sin(a)-r*np.cos(a),1.88+w]).T
            for _ in range(5):pts[1:-1]=(pts[:-2]+pts[2:]+pts[1:-1]*2)*.25
            layers.append(tube(pts,np.interp(t,[0,.12,.39,.61,.91,1],[.041,.08,.058,.097,.045,.078]),12))
    batch('柱顶 · 垂莲',layers,light)
    # 内侧小型花器与承托。
    x=side*4.317
    y=53.51
    for z,w,h in ((-3.63,1.558,.26),(-3.371,1.145,.279),(-3.131,.887,.216),(-2.965,1.06,.129)):
        stoneblock('花座 · 须弥',(x,y,z),(w,w,h),mat,.029)
    urn=[(0,.51),(.05,.54),(.097,.514),(.141,.337),(.212,.26),(.374,.217,.022),(.55,.219),
         (.595,.308),(.654,.31),(.702,.266),(.799,.309,.017),(.88,.44,.032),
         (1.076,.578,.061),(1.241,.597,.052),(1.378,.556,.019),(1.423,.625),(1.477,.63),
         (1.521,.54),(1.547,.413),(1.673,.35,.029),(1.762,.326),(1.855,.389),
         (1.894,.474),(1.956,.475),(1.991,.401),(1.98,.274),(1.866,.267)]
    profile(x,y,-2.9,urn,light,'花座 · 螭耳瓶',16)
    layers=[]
    for d in (-1,1):
        t=np.linspace(0.,1.,60)
        a=-.53*np.pi+t*np.pi*1.34
        layers.append(tube(np.stack([x+d*(.512+.26*np.cos(a)),y+.014*np.sin(t*3.14),-1.586+.338*np.sin(a)],1),.059+.013*np.cos(5*a),10))
    batch('花座 · 瓶耳',layers,light)


def wall(mat,light,shade):
    rng=np.random.default_rng(1552)
    for d in (-1,1):
        # 按台地高差逐层砌筑，并让内层退入影中。
        for i in range(15):
            z=-8.77+i*.625
            end=min(24.,6.65+(.87-z)/.28)
            x=6.71
            if end<x+.12:continue
            while x<end-.05:
                w=min(rng.uniform(1.47,2.89),end-x)
                if end-x-w<.53:w=end-x
                stoneblock('台地 · 条石',(d*(x+w*.5),56.969,z+.311),(w-.013,.347,.619),
                           mat,rng.uniform(.011,.019),rough=.003,rng=rng)
                x+=w
        # 石砌横梁承住栏杆。大斜面采用长短相间的线脚。
        for z,w,h in [(1.136,.64,.151),(.931,.785,.167),(.714,.856,.117),
                      (2.05,.475,.069),(2.17,.547,.142),(2.276,.489,.075)]:
            stoneblock('山阶 · 扶栏',(d*15.44,56.69,z-.28*(15.44-6.8)),
                        (18.194,w,h),light,.019,(0,d*math.atan(.28),0))
        for k in (0,1):
            for z,w,h in [(.173,.19,.19),(.057,.23,.079),(-.334,.21,.105),(-.447,.32,.126)]:
                stoneblock('花槽 · 线脚',(d*14.785,56.235-.86*k,z-.28*(14.785-6.80)-k*1.94),
                           (17.312,w,h),mat,.019,(0,d*math.atan(.28),0))
        for x,y,z,w,h in [(9.66,54.534,-3.684,2.593,1.958),(13.74,54.48,-6.51,1.439,1.391)]:
            stoneblock('侧苑 · 种植台',(d*x,y,(z-7.618)*.5),(w,h,z+7.618),mat,.021)
            stoneblock('侧苑 · 花台沿',(d*x,y,z),(w+.114,h+.097,.156),light,.018)
        for x,y,z in [(8.79,57.24,.78),(12.126,57.91,-.765)]:
            stoneblock('后苑 · 花池',(d*x,y,z-.527),(2.467,1.089,1.089),mat,.022)
        for x in (11.11,15.27,19.43):
            z=.14-(x-6.8)*.28-1.94
            for h,w,dz,y in [(-1.55,.52,.25,55.38),(-1.747,.591,.128,55.361),(-1.883,.404,.161,55.497)]:
                stoneblock('花槽 · 承托',(d*x,y,z+h),(w,.912,dz),light,.024)
            stoneblock('花槽 · 柱脚',(d*x,55.85,(-8.679+z-1.925)/2),(.483,1.91,8.687+z-1.904),mat,.021)
        # 斜阶尽头为暗部墙面与两道退进的檐口。
        for j in range(14):
            stoneblock('夹墙 · 砌石',(d*4.22,56.965,-7.992+.641*j),
                       (5.43,.62,.63),shade,.014)
        for z,depth,h in ((.437,.83,.085),(.568,1.04,.144),(.734,1.203,.127),(.87,.938,.168)):
            stoneblock('夹墙 · 檐口',(d*4.239,56.977,z),(5.76,depth,h),light,.018)


def foundation(mat,light,shade):
    for side in (-1,1):
        for i in range(7):
            x=1.054+(i+.5)*1.902
            stoneblock('台座 · 素身',(side*x,53.461,-7.69),(1.889,4.076,1.297),mat,.012)
            for h,z,w in ((.145,-7.052,4.386),(.19,-6.899,4.475),(.262,-6.682,4.534)):
                stoneblock('台座 · 压顶',(side*x,53.437,z),(1.894,w,h),light,.012)
        # 翼后留出暗部，以墙衬托卷草外缘。
        stoneblock('台座 · 后墙',(side*4.647,55.523,-3.672),(6.32,1.515,5.89),shade,.017)
        stoneblock('夹墙 · 内进',(side*2.37,55.61,-3.394),(1.562,2.157,8.236),mat,.017)
        stoneblock('狮座 · 外柱脚',(side*6.584,53.52,-3.592),(2.627,1.932,.174),light,.021)
        stoneblock('狮座 · 内柱脚',(side*2.416,53.515,-3.59),(1.923,1.7,.12),light,.017)
        for j in range(9):
            # 槽壁立柱上部不越过翼石的卷首。
            stoneblock('壁槽 · 内侧',(side*1.64,55.66,-6.632+j*.942),(.273,2.68,.935),shade,.013)
    stoneblock('水阁 · 内壁',(0,57.41,-2.89),(3.749,.6,9.722),shade,.024)
    stoneblock('水阁 · 起拱',(0,55.299,1.818),(3.259,1.127,1.42),shade,.017)
    stoneblock('水阁 · 额枋',(0,55.813,1.049),(3.252,2.051,.22),mat,.033)
    stoneblock('水阁 · 最上层',(0,56.27,.768),(2.97,1.589,.373),shade,.017)
    stoneblock('券心 · 合龙石',(0,53.139,2.514),(.327,.389,1.625),mat,.046)
    for j,r in enumerate([.165,.131,.104,.089,.07,.054]):
        stoneblock('券心 · 璎珞',(0,52.929,2.173-.092*j),(r*2,r*1.3,.177),light,.054)
    for i in range(10):
        z=-7.18+.85*i
        y=54.185+.3*i
        w=3.71-.052*i
        stoneblock('跌水 · 台阶',(0,y+1.611,z-.451),(w,3.105,.923),shade,.021)
        stoneblock('跌水 · 水唇',(0,y+.292,z+.004),(w+.06,.61,.132),mat,.016)


def build(s):
    strip(s)
    finish=stone('汉白玉 · 旋草',1.06)
    mat=stone('墙身 · 青白石',.954)
    light=bpy.data.materials['Relief pale']
    shade=bpy.data.materials['Relief shadow']
    restoration.place(finish)
    crest9.crown(finish)
    foundation(mat,light,shade)
    wall(mat,light,shade)
    for d in (-1,1):
        crest9.bracket(d,finish)
        finials(d,light,finish,shade)
