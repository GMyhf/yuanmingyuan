"""An editable garden vignette. Plants use linked collection instances."""
from math import sin, cos, tau, exp, sqrt, pi
from random import Random
from mathutils import noise
import bpy
from . import ripples
from .mesh import (V, X, Y, Z, Mesh, ORIGIN, clamp, smooth, rgb, az, frame,
                   empty, collection, instance)
from . import studio as st, surface as S, lotus, insects, willow, shore


def lake(c):
    mesh = Mesh()
    water = rgb('d2ebe3')
    def level(t,q):
        def scaled(s,center):
            if s<.31:
                return -15.+s*(center+14.16)/.31
            if s<.69:
                return center+(s-.5)*1.68/.38
            return center+.84+(s-.69)*(14.16-center)/.31
        x,y = scaled(t,-2.62),scaled(q,-2.594)
        return V((x,y,ripples.level(x,y))),water
    mesh.patch(513,513,level,flip=True)
    surf = S.layer('湖水 · 细波',ior=1.333,rough=.054, glass=1., noise=11., detail=3,
                   bump=.0035, strength=.26, variance=.018, stretch=(.55,1.23,1.))
    ripples.animate(mesh.finish(c,'水面 · 西风',surf))
    # Low-frequency colour falloff in the shallows is baked into the sand, not a backdrop.
    def bed(t,q):
        x,y = (t-.5)*36.,(q-.5)*36.
        z = -.41+.042*sin(4*x+sin(8*y))+.034*cos(2*y)
        return V((x,y,z)),rgb('394736')*(.84+.21*sin(4*x+5*y))
    mesh.patch(42,42,bed,flip=True)
    mesh.finish(c,'浅滩 · 淤泥',S.layer('湖底',rough=.83,noise=7,bump=.03,variance=.73))


def plants(lib,c):
    bloom = lotus.flower(lib,'莲 · 初绽',seed=11)
    bud = lotus.flower(lib,'莲 · 欲放',seed=18,h=.585,lean=(-.031,.015,0),tilt=(-.16,.04,1),stage='bud')
    cup = lotus.flower(lib,'莲 · 半开',seed=8,h=.632,lean=(.026,-.016,0),stage='cup',featured=False)
    white = lotus.flower(lib,'莲 · 白花',seed=137,h=.58,white=True,featured=False)
    pod = lotus.flower(lib,'莲 · 成蓬',seed=48,h=.48,stage='pod',tilt=(.24,-.37,1))
    leaves = [lotus.pad(lib,'立叶 · 青',seed=4), lotus.pad(lib,'立叶 · 嫩',seed=12,pale=True),
              lotus.pad(lib,'立叶 · 深',seed=5,fine=False),lotus.pad(lib,'立叶 · 老',seed=56,fine=False,pale=True)]
    low = lotus.pad(lib,'浮叶 · 初生',seed=63,floating=True,fine=False)
    rng = Random(31)
    for i,(a,x,y,scale,rot) in enumerate([(bloom,0,0,1.,0.), (bud,-.267,.105,1.,.2),
            (pod,.373,.22,1.02,.0), (cup,.84,.27,.91,2.3),
            (white,-.9,.94,1.03,1.78), (bud,-.64,1.32,1.19,1.42),
            (cup,-.49,1.76,.95,.5),(white,.13,1.59,.94,.74)]):
        ob=instance(c,a, '塘中 · '+a.name,(x,y,0),scale,rot)
        if i==1:
            anchor=ob
    for i,(x,y,scale) in enumerate([
            (-.137,-.205,.96),(.248,-.195,1.13),(.12,.29,1.02),(-.51,.02,1.04),
            (-.035,.488,1.15),(.55,.46,1.11),(.565,-.15,.79),(-.62,-.246,.74),
            (.17,-.57,.71),(-.75,.68,1.17),(.84,.02,1.),(.95,.68,.781)]):
        instance(c,leaves[i%4], '近岸 · 荷叶',(x,y,0),scale,rng.uniform(0,tau))
    for i in range(235):
        x,y = rng.uniform(-4.5,3.8),rng.uniform(-1.4,5.8)
        if x*x+y*y<1.06 or (x>1.18 and y<.83) or (x<-1.2 and y<-.2) or shore.measure(x,y)>-.26:
            continue
        typ = rng.choice(leaves[2:]) if rng.random()<.61 else low
        instance(c,typ,'水塘 · 荷叶',(x,y,0),rng.uniform(.65,1.39),rng.uniform(0,tau))
        if rng.random()<.092 and shore.measure(x+.21,y-.13)<-.24:
            a = rng.choice([bud,white,cup,pod])
            instance(c,a,'水塘 · 莲',(x+.21,y-.13,0),rng.uniform(.82,1.29),rng.uniform(0,tau))
    for p in [(-.48,-.38,0),(.51,-.65,0),(-.24,.39,0),(-.24,.82,0),(.66,.42,0),(.83,-.37,0)]:
        instance(c,low,'浮叶',p,rng.uniform(.49,.96),rng.uniform(0,tau))
    return bud,anchor


def sway(c):
    """Rock about the submerged base. Keep the artist's exact frame 72 pose."""
    for index,ob in enumerate(c.objects):
        if ob.type!='EMPTY' or not ob.instance_collection or '浮叶' in ob.instance_collection.name:
            continue
        x,y,_=ob.location
        delay=1.88*x+.96*y+.12*sin(index*1.71)
        amp=.0086 if '立叶' in ob.instance_collection.name else .0052
        if ob.instance_collection.name=='莲 · 欲放':
            amp=.0033
        def wind(t):
            return (.78*sin(t*.083+delay)+.41*sin(t*.194+1.85*delay)+.23*cos(.293*t+2.16*y))
        for f in [0,7,16,24,32,40,48,56,64,72,80,88,96,104,112,120,128,136,143]:
            ob.rotation_euler.x=.53*amp*(wind(f+3)-wind(75))
            ob.rotation_euler.y=amp*(wind(f)-wind(72))
            for k in (0,1):
                ob.keyframe_insert('rotation_euler',index=k,frame=f,group='夏日微风')


def build():
    s = st.start('圆明园 · 夏日水岸')
    lib = bpy.data.collections.new('自然模型 · 原件')
    lib.use_fake_user = True
    cameras = collection(s,'01  观察机位',5)
    lights = collection(s,'02  天光',3)
    land = collection(s,'03  水岸',6)
    flowers = collection(s,'04  荷塘',4)
    st.sunlight(s,lights,(-.48,-.59,.94),7.68,.392,-.22)
    lake(land)
    shore.soil(land)
    shore.rocks(land)
    bud,anchor = plants(lib,flowers)
    wings = collection(s, '05  蜓影', 1)
    facing = .168
    point, surface = insects.perch(bud,'荷瓣 · 分层舒卷',(-.267,.105,0),.2,heading=facing)
    red = insects.dragon(lib,'赤蜻 · 停歇',support=surface)
    perched=instance(wings,red,'蜻蜓 · 落在花尖',point,1.,facing)
    perched.parent=anchor
    perched.matrix_parent_inverse=anchor.matrix_basis.inverted()
    sway(flowers)
    blue = insects.dragon(lib,'蓝蜻 · 展翼',cool=True,pose='hover')
    flyer = instance(wings,blue,'蜻蜓 · 近水',(.71,-.408,.217),1.03,2.26)
    for t,x,y,z,yaw,bank in [(0,.916,-.61,.14,2.26,.04),(18,.76,-.426,.184,2.14,.11),
                             (36,.73,-.437,.191,2.35,-.08),(53,.694,-.414,.22,2.51,.033),
                             (72,.71,-.408,.217,2.26,.021),(98,.653,-.382,.243,2.76,.18),
                             (112,.52,-.456,.286,3.57,.14),(143,.303,-.69,.283,4.24,-.09)]:
        flyer.location=(x,y,z)
        flyer.rotation_euler=(bank,.062,yaw)
        flyer.keyframe_insert('location',frame=t,group='巡水')
        flyer.keyframe_insert('rotation_euler',frame=t,group='巡水')
    print('PERCH',tuple(point),'feet',[round(red[k][2]*1000,2) for k in red.keys() if k.startswith('foot')])
    st.camera(cameras,'03 · 小荷',point+V((.041,-.214,.158)),point+V((-.010,0,.005)),
              109,25,point+V((.001,-.001,.006)))
    first = st.camera(cameras,'01 · 荷风',(.43,-1.26,1.319),(-.070,.01,.625),84,5.2,
                      (.042,.008,.692))
    st.camera(cameras,'02 · 莲房',(.264,-.597,1.276),(.042,.008,.685),77,11,
              (.041,.009,.698))
    treegroup = collection(s,'06  堤柳',4)
    large = willow.willow(lib,'堤柳 · 老干')
    sapling = willow.willow(lib,'堤柳 · 新枝',seed=54,young=True,animated=False)
    for x,y,r,a in [(3.21,1.26,.96,3.53),(-6.87,5.94,.93,2.61),(-10.95,.11,1.13,.02)]:
        shore.plant_tree(treegroup,large,x,y,r,a)
    for x,y,r,a in [(-1.71,7.71,.79,1.19),(.042,7.87,.52,2.14),
                    (-9.63,4.35,.64,.29),(-8.12,7.11,1.05,.39)]:
        shore.plant_tree(treegroup,sapling,x,y,r,a)
    forest = collection(s,'07  远岸林木',4)
    edge = collection(s,'08  芦苇与草穗',3)
    shore.grove(lib,forest)
    shore.greens(lib,edge)
    st.camera(cameras,'04 · 堤柳',(-5.4,-11.84,1.84),(.84,1.61,3.33),28,6.3,(2.89,1.45,2.81))
    from .wildlife import bank, school
    bank(s,cameras,lib)
    school(s,cameras,lib)
    st.camera(cameras,'09 · 临波',(-5.98,-5.47,.79),(-.71,.16,1.21),33,5.1,(-.77,.15,.52))
    st.camera(cameras,'10 · 碧叶',(.21,-2.57,.94),(-.38,.36,.51),68,4.5,(-.065,-.021,.64))
    from . import moss
    moss.install(s,lib,cameras)
    from . import pollen
    pollen.install(s,lib,cameras)
    st.stage(s,first)
    s['说明']='水岸小景与可复用的自然资产。美术推演，不代表某处历史植被实录。'
    note=bpy.data.texts.new('水岸生境 · 使用说明.txt')
    note.write('圆明园　水岸生境　/　夏日物候习作\n\n'
               '这是独立的水岸小景。所有花、草、树木和动物均为三维模型，使用真实比例的米制单位。\n'
               '01–13 号机位在第一个集合中，选中相机按 Ctrl + 小键盘 0 切换，F12 查看材质。\n'
               '实体视图只显示顶点色。停在第 72 帧。0–143 帧，24 fps，默认 50% 分辨率、CPU 两线程。\n'
               '资产浏览器选择当前文件，或用文件 → 追加 → Collection 复用单件。每件的变换原点已定位。\n'
               '集合可链接复用。要改某一棵树或单只动物，请先复制相应原件，或将实例转为真实物体。\n'
               '蜻蜓与花蕾由父级一起受风，莲叶轻摆，水波、柳梢和动物姿态均可在时间轴检查。\n'
               '美术习作，不作确切植物配置、动物名录或史迹考证。\n')
    return s
