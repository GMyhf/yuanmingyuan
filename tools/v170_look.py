"""V17 试验：把大水法晨光的做法（接缝、磨损、潮痕同时影响底色、粗糙度和微表面）用到第 4、6、11、14、15 镜。机位、动作、建筑几何不动。
用法同 v160_fix：python v170_look.py <输出目录> <宽> <采样> <镜> <帧号...|--queue>；V170_OFF=skin,tree,sky 可逐项关闭
素材为 Poly Haven CC0，清单见 out/v150/manifest.json。磨损、潮痕、开片、褪色和树种均为艺术处理，**待核**。"""
import math, os, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import bpy
import numpy as np
import v140_previs as previs
import v150_real as real
import v160_fix as fix
from v150_real import Skin

OFF = os.environ.get('V170_OFF', '').split(',')
real.WIDE.update(rosewood_veneer1=1.1, rough_linen=.45)


def far(s, old, cell=.04):
    """远处表面换缩小贴图，细纹不足一个像素会逐帧跳。"""
    for x in set(s.t.nodes) - old:
        if x.type == 'TEX_IMAGE':
            k = Path(x.image.filepath).name.rsplit('_', 2)
            if k[1] == 'diff':
                x.image = real.coarse(f'V170 far {k[0]}', k[0], cell)


# ---- 第 15 镜：书屋
def lay(s):
    """屋里的构件多是拉伸过的方块，物体坐标不能用来铺贴图；世界坐标斜着取两维，六个面都不会拉成条。"""
    x, y, z = s.split(s.pos)
    return s.plane(s.math('ADD', x, s.math('MULTIPLY', z, .5)), s.math('ADD', y, z))


def limewall(mat):
    """白灰墙：抹子印、新旧粉刷的深浅、墙脚返潮、细裂。"""
    s = Skin(mat)
    z = s.split(s.pos)[2]
    c = s.mix(1, (.50, .455, .375), s.rel('grey_plaster_02', 1.1, .55, lay(s)), 'MULTIPLY')
    c = s.mix(s.span(s.noise((.9, .9, .7), 6, .62), .38, .66, 0, .32), c, (.36, .315, .24))
    drip = s.math('MULTIPLY', s.span(s.noise((5, 5, .35), 5, .6), .54, .72), s.span(z, .2, 1.0))
    c = s.mix(s.math('MULTIPLY', drip, .16), c, (.21, .175, .125))
    damp = s.span(s.math('ADD', z, s.math('MULTIPLY', s.noise((2.2, 2.2, 2.2), 5), -.9)), -.35, .35, 1, 0)
    c = s.mix(s.math('MULTIPLY', damp, .35), c, (.155, .135, .095))
    crack = s.math('MULTIPLY', s.span(s.math('ABSOLUTE', s.math('SUBTRACT', s.noise((1.5, 1.5, 1.2), 6, .55), .5)), .0, .0035, 1, 0), s.span(s.noise((.8, .8, .8), 2), .50, .60))
    s.color = s.mix(s.math('MULTIPLY', crack, .7), c, (.12, .10, .075))
    s.rough(.93)
    s.bs.inputs['Specular IOR Level'].default_value = .2
    trowel = s.noise((5, 5, 2.2), 3, .5)
    s.bump(s.math('SUBTRACT', s.math('ADD', s.tex('grey_plaster_02', 'disp', .8, lay(s)), s.math('MULTIPLY', trowel, 1.2)), crack), .0016)


def hardwood(mat, joint=0):
    """硬木家具：木纹顺着构件最长的方向走，棱角磨圆，常碰处发亮，凹处积灰。joint：窗下裙板的拼缝间距，米。"""
    s = Skin(mat)
    x, y, z = s.split(s.pos)
    axis = s.node('Attribute', attribute_name='v170_axis', attribute_type='OBJECT').outputs['Fac']
    grain = s.plane(s.math('ADD', y, z), x)             # 贴图里木纹是竖的
    for k, way in ((1, s.plane(s.math('ADD', x, z), y)), (2, s.plane(s.math('ADD', x, y), z))):
        pick = s.node('Mix', data_type='VECTOR')
        s.put(pick.inputs[0], s.math('COMPARE', axis, float(k), .1))
        s.put(pick.inputs[4], grain)
        s.put(pick.inputs[5], way)
        grain = pick.outputs[1]
    edge = s.edge(.006, .02, .22)
    c = s.mix(1, (.105, .040, .020), s.rel('rosewood_veneer1', .8, 1.7, grain), 'MULTIPLY')
    c = s.mix(s.span(s.noise((.9, .9, .9), 3), .4, .7, 0, .35), c, (.050, .021, .012))
    c = s.mix(s.math('MULTIPLY', edge, .5), c, (.23, .115, .060))
    up = s.split(s.geo.outputs['Normal'])[2]
    dust = s.math('MULTIPLY', s.span(up, .6, .95), s.span(s.noise((3.5, 3.5, 3.5), 6), .42, .72, 0, .16))
    s.color = s.mix(dust, c, (.30, .25, .19))
    r = s.math('ADD', s.span(s.noise((4, 4, 4), 3, .5), .3, .7, .36, .50), s.math('MULTIPLY', s.span(s.tex('rosewood_veneer1', 'rough', .8, grain), .2, .8), .14))
    s.rough(s.math('ADD', r, s.math('MULTIPLY', dust, .8)))
    s.bump(s.tex('rosewood_veneer1', 'disp', .8, grain), .0003)
    if joint:
        u = s.math('DIVIDE', y, joint)
        gap = s.span(s.math('ABSOLUTE', s.math('SUBTRACT', s.math('FRACT', u), .5)), .488, .497)
        tone = s.node('TexWhiteNoise', noise_dimensions='1D')
        s.put(tone.inputs['W'], s.math('FLOOR', u))
        c = s.mix(1, s.color, s.mix(tone.outputs[0], (.72, .74, .78), (1.22, 1.16, 1.08)), 'MULTIPLY')
        s.color = s.mix(s.math('MULTIPLY', gap, .9), c, (.012, .007, .004))
        s.bump(s.math('SUBTRACT', 1., gap), .004)


def celadon(mat):
    """青瓷：釉色灰青、薄处泛白、积釉处深，带开片。"""
    s = Skin(mat)
    thin = s.edge(.007, .01, .20)
    c = s.mix(s.span(s.noise((7, 7, 5), 4), .34, .68), (.265, .335, .275), (.36, .405, .325))
    c = s.mix(s.span(s.ao(.03), .85, .35, 0, .7), c, (.13, .20, .165))
    c = s.mix(s.math('MULTIPLY', thin, .75), c, (.56, .55, .45))
    v = s.node('TexVoronoi', feature='DISTANCE_TO_EDGE')
    s.put(v.inputs['Vector'], s.vec('ADD', s.pos, s.vec('MULTIPLY', s.node('TexNoise').outputs[1], (.004, .004, .004))))
    v.inputs['Scale'].default_value = 62
    net = s.span(v.outputs['Distance'], .0, .035, 1, 0)
    s.color = s.mix(s.math('MULTIPLY', net, .38), c, (.12, .095, .06))
    s.rough(s.span(s.noise((16, 16, 16), 4), .3, .7, .09, .22))
    s.bs.inputs['Subsurface Weight'].default_value, s.bs.inputs['Subsurface Scale'].default_value = .15, .004
    s.bump(s.noise((26, 26, 20), 2), .0012)


def leaves_of_paper(mat, sheet=False):
    """书口：一叠纸的细线，不是光板；纸色受潮发黄。sheet：单张卷纸只要纤维。"""
    s = Skin(mat)
    z = s.split(s.pos)[2]
    c = s.mix(1, s.color, s.rel('rough_linen', 1.2, .35, lay(s)), 'MULTIPLY')
    c = s.mix(s.span(s.noise((6, 6, 6), 6, .65), .42, .68, 0, .42), c, (.40, .285, .145))
    if not sheet:
        side = s.span(s.math('ABSOLUTE', s.split(s.geo.outputs['Normal'])[2]), .7, .3)
        line = s.noise((2.5, 2.5, 330), 3, .8)
        c = s.mix(s.math('MULTIPLY', side, s.span(line, .42, .62, 0, .62)), c, (.17, .125, .075))
        s.bump(s.math('MULTIPLY', side, line), .0022)
    s.color = c
    s.rough(.9)


def cloth(mat, tone, fade):
    """布面书函、锦垫：织纹、褪色、棱边磨白。"""
    s = Skin(mat)
    worn = s.edge(.004, .02, .2)
    c = s.mix(1, tone, s.rel('rough_linen', .5, 1.4, lay(s)), 'MULTIPLY')
    c = s.mix(s.span(s.noise((5, 5, 5), 6), .36, .68, 0, .7), c, fade)
    s.color = s.mix(s.math('MULTIPLY', worn, .55), c, (.42, .36, .26))
    s.rough(.88)
    s.bs.inputs['Sheen Weight'].default_value = .25
    s.bump(s.tex('rough_linen', 'disp', .5, lay(s)), .0012)


def aged_metal(mat):
    """铜包角、嵌线：氧化发暗，只有棱上露亮。"""
    s = Skin(mat)
    edge = s.edge(.004, .02, .2)
    old = s.span(s.noise((14, 14, 14), 6, .65), .34, .64)
    c = s.mix(old, (.30, .175, .070), (.075, .052, .030))
    s.color = s.mix(s.math('MULTIPLY', edge, .7), c, (.60, .40, .17))
    s.put(s.bs.inputs['Metallic'], s.span(old, 0, 1, .95, .55))
    s.rough(s.span(old, 0, 1, .30, .62))


def study(scene):
    M = bpy.data.materials
    roll = M['Paper'].copy()                     # 卷轴、画心、案上单张纸不是书口
    roll.name = 'V170 sheet'
    leaves_of_paper(roll, True)
    for o in scene.objects:
        if o.type == 'MESH' and o.data.materials and o.data.materials[0] == M['Paper'] and (o.name.startswith('Cylinder') or o.name in ('Cube.397', 'Cube.458', 'Cube.467')):
            o.data = o.data.copy()
            o.data.materials[0] = roll
    panel = M['Rosewood'].copy()
    panel.name = 'V170 panel'
    hardwood(panel, .31)
    for o in scene.objects:                      # 木纹走向：0、1、2 对应 x、y、z；窗下整块裙板改成竖拼
        if o.type == 'MESH':
            o['v170_axis'] = float(np.argmax(o.dimensions))
            if o.name.startswith('V1331 window surround') and o.dimensions.y > 2 and o.dimensions.z > .7 and o.dimensions.y < 12 and o.data.materials[0].name == 'Rosewood':
                o.data = o.data.copy()
                o.data.materials[0], o['v170_axis'] = panel, 2.
                print('PANEL', o.name, flush=True)
    for m in list(M):
        k = m.name.split('.')[0]
        if m in (roll, panel) or not m.users or not m.node_tree or not m.node_tree.nodes.get('Principled BSDF'):
            continue
        if k == 'Plaster':
            limewall(m)
        elif k == 'Rosewood':
            hardwood(m)
        elif k == 'Vermilion':
            real.lacquer(m, 'z')
            s = Skin(m)
            s.color = s.mix(1, s.color, (.55, .60, .66), 'MULTIPLY')
        elif k in ('Ridge', 'Lake'):             # 按室内曝光，窗外的山坡会晒白，底色压深才留得住绿
            bs = m.node_tree.nodes['Principled BSDF']
            bs.inputs['Base Color'].default_value = (.013, .021, .010, 1) if k == 'Ridge' else (.018, .034, .030, 1)
            if k == 'Ridge':
                bs.inputs['Specular IOR Level'].default_value = 0
        elif k == 'Celadon':
            celadon(m)
        elif k == 'Paper':
            leaves_of_paper(m)
        elif k.startswith(('Review aged pages', 'Review cloth')):      # 书架在五六米外：纸线、布纹不足一两个像素，镜头一移就跳，只留褪色深浅
            s = Skin(m)
            s.color = s.mix(s.span(s.noise((6, 6, 6), 3), .40, .68, 0, .40), s.color, (.40, .285, .145) if 'pages' in k else (.12, .115, .10))
            s.rough(.9)
        elif k == 'Indigo':
            cloth(m, (.030, .050, .070), (.085, .105, .115))
        elif k == 'Silk':
            cloth(m, (.36, .20, .055), (.42, .29, .125))
        elif k == 'Brass':
            aged_metal(m)
    rng = np.random.default_rng(1715)            # 案头那摞书原是对齐的方盒，每册错开一点；封面跟着自己那册走
    for i in range(4):
        turn, dx, dy = rng.normal(0, .035), rng.normal(0, .008), rng.normal(0, .008)
        for k in (459 + 2 * i, 460 + 2 * i):
            o = scene.objects[f'Cube.{k}']
            o.rotation_mode = 'XYZ'
            o.rotation_euler.z += turn
            o.location.x, o.location.y = o.location.x + dx, o.location.y + dy
    for o in scene.objects:                      # 书架背板原是一块深色光板，借硬木面，书才有靠
        if o.type == 'MESH' and o.data.materials and o.data.materials[0] and o.data.materials[0].name == 'Ink' and o.dimensions.x > 1:
            o.data = o.data.copy()
            o.data.materials[0] = M['Rosewood']
    if 'sky' not in OFF:                         # 盛夏晴天：屋里只留能显出光柱的薄尘，窗外不再发白
        real.SKY[15] = 'kloofendal_48d_partly_cloudy_puresky', 262, 2.4, 60      # 第 10 镜正午那片蓝天白云
        real.heavens(scene, 15)
        t = scene.world.node_tree                # 镜头直接看见的天压暗，屋里受光不变；相当于窗上贴减光片
        bg = next(x for x in t.nodes if x.type == 'BACKGROUND')
        path, dim = t.nodes.new('ShaderNodeLightPath'), t.nodes.new('ShaderNodeMapRange')
        dim.inputs['To Min'].default_value, dim.inputs['To Max'].default_value = bg.inputs[1].default_value, bg.inputs[1].default_value * .42
        t.links.new(path.outputs['Is Camera Ray'], dim.inputs[0])
        t.links.new(dim.outputs[0], bg.inputs[1])
        for o in scene.objects:
            if o.name.startswith('V1331 window surround') and o.data.materials[0].name.startswith('Sky haze'):
                o.hide_render = True             # 窗外原是一块灰白幕布，挡住天空
            if o.name.startswith('V140 air'):
                for x in o.data.materials[0].node_tree.nodes:
                    if x.type == 'VOLUME_SCATTER':
                        x.inputs['Density'].default_value *= .42


# ---- 第 4、6 镜：临水的石阶、殿宇
def weathered(mat, water, near):
    """汉白玉、青白石：棱角磨圆，立面雨痕，顶面积尘，近水处发暗生苔、越湿越亮。"""
    s = Skin(mat)
    if not near:                                 # 隔湖的石狮、石灯原来近纯白
        s.color = s.mix(1, s.color, (.62, .60, .55), 'MULTIPLY')
    old = set(s.t.nodes)
    real.stone(mat, water and water - .38)       # 湿痕只留水面上半米左右
    if not near:
        s.t = mat.node_tree
        far(s, old)


def boards(mat):
    """远处朱漆、绿漆木作：只留成片褪色、雨淋的檐下深浅，不留细纹。"""
    s = Skin(mat)
    z = s.split(s.pos)[2]
    c = s.mix(1, s.color, s.mix(s.span(s.noise((.8, .8, .35), 4), .34, .66), (.62, .64, .64), (1.05, 1.0, .92)), 'MULTIPLY')
    c = s.mix(s.span(s.noise((2.6, 2.6, .5), 4, .65), .50, .72, 0, .38), c, (.115, .100, .080))
    s.color = c
    s.rough(s.span(s.noise((2, 2, 1), 3), .3, .7, .45, .75))


def tiled(mat):
    """琉璃瓦：釉色成片深浅、落灰生霉；橙黄压下来一点，仍是黄琉璃。"""
    s = Skin(mat)
    s.color = s.mix(1, s.color, (.74, .72, .80), 'MULTIPLY')
    real.glaze(mat, False, True)


def meadow(mat):
    """远岸草坡：原来是一片光滑的浅绿，像高尔夫球场。"""
    s = Skin(mat)
    c = s.mix(s.span(s.noise((.10, .10, .10), 6, .62), .36, .64), (.024, .044, .011), (.058, .086, .024))
    s.color = s.mix(s.span(s.noise((.7, .7, .7), 5, .7), .46, .66, 0, .3), c, (.050, .046, .022))
    s.rough(.95)
    s.bump(s.noise((1.6, 1.6, 1.6), 5, .7), .22)


def foliage(mat):
    """顶点色树叶偏荧光绿：压饱和，成簇深浅。"""
    s = Skin(mat)
    for n in list(s.t.nodes):
        if n.type in ('BSDF_PRINCIPLED', 'BSDF_TRANSLUCENT'):
            k = n.inputs[0]
            src = k.links[0].from_socket if k.is_linked else tuple(k.default_value)
            h = s.node('HueSaturation')
            h.inputs['Saturation'].default_value = .72
            s.put(h.inputs['Color'], src)
            s.put(h.inputs['Value'], s.span(s.noise((1.1, 1.1, 1.1), 4), .32, .68, .50, .95))
            s.put(k, h.outputs[0])


def lake(mat):
    """湖水：深处偏灰绿，不是青绿漆面。"""
    s = Skin(mat)
    c = s.color
    s.color = s.mix(1, c, (.42, .36, .30), 'MULTIPLY') if not isinstance(c, tuple) else (.012, .020, .016)


def garden(scene, n):
    water = {4: -1.1, 6: -73.5}[n]
    seen = {}
    for o in scene.objects:
        if o.type == 'MESH' and not o.hide_render and o.data.materials and o.data.materials[0]:
            m = o.data.materials[0]
            if n == 4 and o.name == 'Garden.417':        # 后面那条彩船不是石头
                continue
            seen.setdefault(m.get('family') or '-', []).append(m)
    print('FAMILY', n, {k: len(set(v)) for k, v in seen.items()}, flush=True)
    todo = dict(stone=lambda m: weathered(m, water, n == 4), other=lambda m: weathered(m, None, n == 4), glaze=tiled, wood=boards, ground=meadow, leaf=foliage, water=lake)
    todo['plaster'] = lambda m: real.plaster13(m, water + 1.2, water + 6)
    for k, act in todo.items():
        for m in sorted(set(seen.get(k, ())), key=lambda m: m.name):
            if m.node_tree and m.node_tree.nodes.get('Principled BSDF'):
                act(m)


def hull(scene):
    """第 5 镜船身特写：和前后两镜的深色旧船接上。桐油木吃色变深，板面有实拍木纹，近水一带有潮痕，舷木磨亮。油色、磨损为艺术处理，**待核**。"""
    for part in ('planks', 'wale'):
        for m in {m for o in scene.objects if o.name.startswith('V160 boat ' + part) for m in o.data.materials}:
            s = Skin(m)
            seed = s.split(s.node('Attribute', attribute_name='rest').outputs['Vector'])[2]
            x, y, z = s.split(s.node('TexCoord').outputs['Object'])      # 船身坐标：花纹跟着船走；顶面、侧面都不拉丝
            rest = s.plane3(s.math('ADD', x, seed), y, z)
            line = s.node('Attribute', attribute_name='line').outputs['Fac']
            grain = s.plane(s.math('ADD', s.math('ADD', y, z), s.math('MULTIPLY', seed, .37)), s.math('MULTIPLY', s.math('ADD', x, seed), .45))      # 顺板长拉开，花纹成直纹
            c = s.mix(1, s.color, s.rel('rosewood_veneer1', .55, .7, grain), 'MULTIPLY')
            c = s.mix(1, c, (.56, .47, .42) if part == 'planks' else (.70, .62, .58), 'MULTIPLY')
            tide = s.math('ADD', line, s.math('MULTIPLY', s.math('SUBTRACT', s.noise((2.2, 2.2, 2.2), 5, .6, at=rest), .5), .10))      # 水线忽高忽低
            c = s.mix(s.math('MULTIPLY', s.span(tide, .10, .15, 1, 0), .62), c, (.016, .014, .010))
            c = s.mix(s.math('MULTIPLY', s.span(tide, .135, .150), s.span(tide, .152, .185, .30, 0)), c, (.13, .115, .085))      # 水痕上沿一道灰白
            worn = s.math('MULTIPLY', s.span(s.noise((1.6, 7, 7), 5, .6, at=rest), .56, .72), .32 if part == 'planks' else .5)
            s.color = s.mix(worn, c, (.150, .098, .058))
            r = s.math('ADD', s.span(s.noise((3, 3, 3), 4, at=rest), .3, .7, .40, .62), s.math('MULTIPLY', s.span(s.tex('rosewood_veneer1', 'rough', .55, grain), .2, .8), .12))
            s.rough(s.math('SUBTRACT', r, s.span(tide, .05, .13, .26, 0)))
            s.bump(s.tex('rosewood_veneer1', 'disp', .55, grain), .0006)
    for m in {m for o in scene.objects if 'oar' in o.name.lower() and o.type == 'MESH' for m in o.data.materials if m and m.node_tree.nodes.get('Principled BSDF')}:
        s = Skin(m)                              # 桨也用旧了，不再是新刨的木头
        s.color = s.mix(1, s.color, (.58, .50, .44), 'MULTIPLY')
        print('OAR', m.name, flush=True)


def trees4(scene):
    """石阶后的树冠是大片叶子，换成扫描树；位置照原树。树种为类比。"""
    for k in (337, 338, 342, 393, 396, 397):
        o = scene.objects[f'Garden.{k}']
        o.hide_render = o.hide_viewport = True
    rng = np.random.default_rng(1704)
    row = real.asset('tree_small_02', 'tree_small_02_LOD0')[0]
    for i, (x, y, tall) in enumerate(((21.8, 17.0, 5.6), (25.8, 20.6, 6.6), (28.2, 23.4, 6.0), (29.5, 17.2, 6.2), (30.5, 24.5, 7.4))):
        real.plant(scene, row, (x, y, -.6 - .22 * tall), 1.22 * tall / float(row[2][2] - row[1][2]), rng.uniform(0, math.tau), 'V170 tree')
    low = real.asset('searsia_burchellii', 'LOD0')
    for i in range(12):
        row = low[i % len(low)]
        real.plant(scene, row, (rng.uniform(20, 30), rng.uniform(16, 26), -.5), rng.uniform(1.2, 1.9) / float(row[2][2] - row[1][2]), rng.uniform(0, math.tau), 'V170 shrub')


# ---- 第 11 镜：水柱
def braid(scene, update, strands=6, sides=7, beats=(26, 59, 101), ripple=(52, 97, 73, 83), drag=1., thin=.0012, streaks=(61, 113), even=0, flutter=1., hold=(1.25, 1.5)):
    """照大水法的水束：主流收细、夹气发白，外层细水丝越往下游散得越开、断得越多。沿用原抛物线，出口和落点不动。
    beats、ripple：断续和粗细的节奏，越慢逐帧越连贯；drag：拖影相对原值的倍数；thin：细到多少就断开（米）；streaks：主流上白沫条纹的节奏；even：主流粗细沿程抹匀的采样数；flutter：水丝急摆的幅度；hold：水丝连续度的起点和沿程减量。缺省为 V17.0 的值。"""
    from v140_haiyan import solid, SHUTTER
    jet = scene.objects['V14 jets']
    R, S, J = 420, 14, 12
    me = jet.data
    read = lambda: (lambda q: (me.vertices.foreach_get('co', q), q.reshape(J, R, S, 3))[1])(np.empty(J * R * S * 3, 'f'))
    vel = np.empty(J * R * S * 3, 'f')
    me.attributes['velocity'].data.foreach_get('vector', vel)
    vel = vel.reshape(J, R, S, 3)[:, :, 0]
    update(0)
    line = read().mean(2)
    along = vel / np.linalg.norm(vel, axis=2, keepdims=True)
    a = np.cross(along, (0, 0, 1))
    a /= np.linalg.norm(a, axis=2, keepdims=True)
    b = np.cross(a, along)
    step = np.linalg.norm(np.diff(line, axis=1), axis=2)
    speed = np.linalg.norm(vel, axis=2) / SHUTTER
    age = np.concatenate((np.zeros((J, 1)), np.cumsum(step / ((speed[:, 1:] + speed[:, :-1]) / 2), 1)), 1)      # 离开兽口多久，秒
    x = np.linspace(0, 1, R)
    rng = np.random.default_rng(1711)
    girth = np.linalg.norm(read() - line[:, :, None], axis=3).mean(2)
    n = J * strands
    who, ph = np.repeat(np.arange(J), strands), rng.uniform(0, math.tau, (n, 6, 1))
    free, fat = rng.uniform(.35, 1.25, (n, 1)), rng.uniform(.16, .36, (n, 1))
    u = np.arange(sides) * math.tau / sides
    k, q = np.meshgrid(np.arange(R - 1), np.arange(sides), indexing='ij')
    quad = np.stack((k * sides + q, k * sides + (q + 1) % sides, (k + 1) * sides + (q + 1) % sides, (k + 1) * sides + q), -1).reshape(-1, 4)
    o = solid(scene, 'V170 strands', np.zeros((n * R * sides, 3)), (quad[None] + (np.arange(n) * R * sides)[:, None, None]).reshape(-1, 4), me.materials[0])
    o.data.attributes.new('velocity', 'FLOAT_VECTOR', 'POINT').data.foreach_set('vector', np.repeat(vel[who].reshape(-1, 3) * drag, sides, 0).astype('f').ravel())
    foam = o.data.attributes.new('Froth', 'FLOAT', 'POINT')
    ang = np.arange(S) * math.tau / S

    def go(t):
        update(t)
        T = t + 4
        born = T - age                                                       # 花纹随水走：只由离开兽口的时刻决定
        co = read()
        if even:
            fat_ = co - line[:, :, None]
            pad = np.pad(fat_, ((0, 0), (even, even), (0, 0), (0, 0)), mode='edge').cumsum(1)
            pad = np.concatenate((np.zeros_like(pad[:, :1]), pad), 1)
            co = line[:, :, None] + (pad[:, 2 * even + 1:] - pad[:, :-2 * even - 1]) / (2 * even + 1)
        sway = .030 * x ** 1.4
        shift = a * (sway * (np.sin(15 * born + ph[:J, 0]) + .5 * np.sin(37 * born + ph[:J, 1])))[..., None] + b * (sway * (np.sin(19 * born + ph[:J, 2]) + .5 * np.sin(43 * born + ph[:J, 3])))[..., None]
        core = (.80 - .34 * x ** 1.3) * (1 + .22 * np.sin(ripple[0] * born + ph[:J, 4]) * x + .20 * np.sin(ripple[1] * born + ph[:J, 5]) * x)
        me.vertices.foreach_set('co', (line[:, :, None] + shift[:, :, None] + (co - line[:, :, None]) * core[..., None, None]).astype('f').ravel())
        streak = np.sin(streaks[0] * born[..., None] + 3 * ang + ph[:J, 0][..., None]) * np.sin(streaks[1] * born[..., None] - 2 * ang + ph[:J, 1][..., None])
        me.attributes['Froth'].data.foreach_set('value', np.clip(.10 + .50 * x[None, :, None] + .30 * streak, .04, .85).astype('f').ravel())
        me.update()
        B = born[who]
        off = x ** 1.08 * (.030 + .062 * free) + girth[who] * .55
        lat = off * (.95 * np.sin(5.1 * B + ph[:, 0]) + .42 * flutter * np.sin(17 * B + ph[:, 1]) + .22 * flutter * np.sin(41 * B + ph[:, 2])) * .62
        ver = off * (.80 * np.cos(6.7 * B + ph[:, 3]) + .38 * flutter * np.cos(21 * B + ph[:, 4]) + .20 * flutter * np.cos(47 * B + ph[:, 5])) * .62
        c = line[who] + a[who] * lat[..., None] + b[who] * ver[..., None]
        beat = np.sin(beats[0] * B + ph[:, 1]) + .8 * np.sin(beats[1] * B + ph[:, 2]) + .55 * np.sin(beats[2] * B + ph[:, 3])
        whole = np.clip(hold[0] - hold[1] * x + .75 * beat, 0, 1)                   # 上游连成线，下游断成段
        r = girth[who] * fat * (1 + .3 * np.sin(ripple[2] * B + ph[:, 4])) * whole * np.clip(x / .06, 0, 1)
        r[r < thin] = 0
        ring = a[who][:, :, None] * np.cos(u)[:, None] + b[who][:, :, None] * np.sin(u)[:, None]
        o.data.vertices.foreach_set('co', (c[:, :, None] + ring * r[..., None, None]).astype('f').ravel())
        foam.data.foreach_set('value', np.repeat(np.clip(.22 + .45 * x + .18 * np.sin(ripple[3] * B + ph[:, 0]), .05, .9).astype('f').ravel(), sides))
        o.data.update()
    print('BRAID', n, 'girth', girth.min().round(4), girth.max().round(4), 'flight', age.max().round(2), flush=True)
    return go


# 镜：天空多转的角度（取哪片云）、镜头直接看见的天压到几成、雾留几成、所见天色的偏色
CLEAR = {13: (330, .36, .06, (.64, .95, 1.25)), 14: (330, .30, .05, (.48, .92, 1.25))}
if os.environ.get('V170_CLEAR'):                 # 试镜用：镜,转角,压暗,雾,红,绿,蓝
    k = [float(x) for x in os.environ['V170_CLEAR'].split(',')]
    CLEAR[int(k[0])] = (k[1], k[2], k[3], tuple(k[4:7]))


def clear_day(scene, dim, air, tint):
    """盛夏晴天：雾减薄；镜头直接看见的天压暗、偏蓝，相当于偏振镜，廊里受光不变。"""
    t = scene.world.node_tree
    bg = next(x for x in t.nodes if x.type == 'BACKGROUND')
    path, low, mix = (t.nodes.new('ShaderNode' + k) for k in ('LightPath', 'MapRange', 'Mix'))
    low.inputs['To Min'].default_value, low.inputs['To Max'].default_value = bg.inputs[1].default_value, bg.inputs[1].default_value * dim
    mix.data_type, mix.blend_type, mix.inputs[7].default_value = 'RGBA', 'MULTIPLY', (*tint, 1)
    t.links.new(path.outputs['Is Camera Ray'], low.inputs[0])
    t.links.new(low.outputs[0], bg.inputs[1])
    t.links.new(path.outputs['Is Camera Ray'], mix.inputs[0])
    t.links.new(bg.inputs[0].links[0].from_socket, mix.inputs[6])
    t.links.new(mix.outputs[2], bg.inputs[0])
    for o in scene.objects:
        if o.name.startswith('V140 air'):
            for x in o.data.materials[0].node_tree.nodes:
                if x.type == 'VOLUME_SCATTER':
                    x.inputs['Density'].default_value *= air


def corridor(scene):
    """第 13 镜：灰雾天改晴天，接上前面的正午和后面的书屋。日光方向、行人和建筑不动。"""
    turn, dim, air, tint = CLEAR[13]
    clear_day(scene, dim, air, tint)
    sun = next(o for o in scene.objects if o.type == 'LIGHT' and o.data.type == 'SUN').data
    sun.color = 1, .80, .56                      # 原是傍晚的橙，午后偏白一些
    import bmesh                                 # 两百多米外山坡上的旧树冠原来藏在雾里，雾散后像悬着的绿饼
    eye, gone = np.array(scene.camera.matrix_world.translation), 0
    for o in [o for o in scene.objects if o.type == 'MESH' and o.name.startswith('Garden') and not o.hide_render]:
        v = np.empty(len(o.data.vertices) * 3, 'f')
        o.data.vertices.foreach_get('co', v)
        m = np.array(o.matrix_world)
        w = v.reshape(-1, 3) @ m[:3, :3].T + m[:3, 3]
        pick = np.flatnonzero((np.hypot(w[:, 0] - eye[0], w[:, 1] - eye[1]) > 200) & (w[:, 2] > 8))
        if len(pick):
            b = bmesh.new()
            b.from_mesh(o.data)
            b.verts.ensure_lookup_table()
            bmesh.ops.delete(b, geom=[b.verts[i] for i in pick], context='VERTS')
            o.data = o.data.copy()
            b.to_mesh(o.data)
            b.free()
            gone += len(pick)
    print('FAR', gone, flush=True)


def desk(scene):
    """第 16 镜：桌面、书架换成第 15 镜那套深色旧硬木，两镜是同一张书案。"""
    for o in scene.objects:
        if o.type == 'MESH':
            o['v170_axis'] = float(np.argmax(o.dimensions))
    for m in list(bpy.data.materials):
        if m.name.split('.')[0] == 'Rosewood' and m.users and m.node_tree and m.node_tree.nodes.get('Principled BSDF'):
            hardwood(m)
            s = Skin(m)
            s.color = s.mix(1, s.color, (.62, .60, .60), 'MULTIPLY')      # 这一镜日光直射桌沿，再压深一档才和前一镜一致
        elif m.name.split('.')[0] == 'Silk' and m.users and m.node_tree and m.node_tree.nodes.get('Principled BSDF'):
            cloth(m, (.17, .095, .036), (.22, .145, .072))      # 诗卷下的黄绢垫，原是一道亮橙边


def lantern(scene):
    """第 14 镜与第 13 镜同一条廊：借用那套朱漆、彩画、绢面和天空；天压暗、檐下补一点地面反光，两头都留住层次。"""
    real.OFF = [*real.OFF, 'plants']
    for k in ('V14 robe 0', 'V14 robe 1'):       # 这一镜没有行人，给个空材质垫上
        if k not in bpy.data.materials:
            bpy.data.materials.new(k).use_nodes = True
    turn, dim, air, tint = CLEAR[14]
    real.SKY[13] = 'kloofendal_48d_partly_cloudy_puresky', 218, 1.5, turn
    real.dress(13, scene)
    clear_day(scene, dim, air, tint)
    from v140_cine import place                  # 日光照亮的砖地往上返的暖光
    lamp = bpy.data.lights.new('V170 bounce', 'AREA')
    lamp.shape, lamp.size, lamp.size_y, lamp.energy, lamp.color = 'RECTANGLE', 9, 2, 105, (1, .80, .58)
    o = bpy.data.objects.new('V170 bounce', lamp)
    o.location, o.rotation_euler = place(13, (98.5, 1.6, 476.4)), (math.pi, 0, 0)
    o.visible_camera = o.visible_glossy = False
    scene.collection.objects.link(o)


def seat(scene):
    """遗址镜头：右侧雕件底面比条石顶面高出 10 厘米上下，透光像悬空（左侧也有两三厘米）。把底部往下接实，越往上动得越少，轮廓和雕花不变。"""
    TOP = -6.70                                  # 条石顶面约 -6.67，压进去一点
    for key in ('apron', 'shell', 'wing'):
        for side in (-1, 1):
            o = scene.objects[f'V14 ruin {key}_{side}']
            o.data = o.data.copy()               # 倒地的残件借用同一网格，不能跟着变
            v = np.empty(len(o.data.vertices) * 3, 'f')
            o.data.vertices.foreach_get('co', v)
            m = np.array(o.matrix_world)
            w = v.reshape(-1, 3) @ m[:3, :3].T + m[:3, 3]
            low = np.full(len(w), w[:, 2].min())
            if key == 'apron':                   # 底边长，逐段量；取平滑轮廓，小缺口照留
                k = ((w[:, 0] - w[:, 0].min()) / .1).astype(int)
                line = np.full(k.max() + 1, 9.)
                np.minimum.at(line, k, w[:, 2])
                line = np.minimum(line, w[:, 2].min() + .16)
                pad = np.pad(line, 4, mode='edge')
                line = np.convolve(pad, np.hanning(11)[1:-1] / np.hanning(11).sum(), 'valid')
                low = np.interp(w[:, 0], w[:, 0].min() + .1 * (np.arange(len(line)) + .5), line)
            drop = np.minimum(TOP - low, 0)
            u = np.clip((w[:, 2] - low) / 1.2, 0, 1)
            w[:, 2] += drop * (1 - u * u * (3 - 2 * u))
            o.data.vertices.foreach_set('co', ((w - m[:3, 3]) @ np.linalg.inv(m[:3, :3]).T).astype('f').ravel())
            o.data.update()
            print('SEAT', o.name, round(float(drop.min()), 3), flush=True)


def dress(n, scene):
    if n in (1, 3, 24) and 'seat' not in OFF:
        seat(scene)
    if n == 13 and 'sky' not in OFF:
        corridor(scene)
    if n == 14:
        lantern(scene)
    if n == 16 and 'skin' not in OFF:
        desk(scene)
    if n == 15:
        study(scene)
    if n in (4, 6) and 'skin' not in OFF:
        garden(scene, n)
    if n == 4 and 'tree' not in OFF:
        trees4(scene)
    if n == 5 and 'skin' not in OFF:
        hull(scene)
    print('V170', n, flush=True)
    return []


def main():
    if int(sys.argv[4]) == 11 and 'water' not in OFF:
        import v140_haiyan
        plain = v140_haiyan.water
        v140_haiyan.water = lambda scene, *k, **kw: braid(scene, plain(scene, *k, **kw))
    if int(sys.argv[4]) == 13:                   # 写实材质、草木和行人动作都在 v150_real 里，先装上
        if 'sky' not in OFF:
            real.SKY[13] = 'kloofendal_48d_partly_cloudy_puresky', 218, 1.5, CLEAR[13][0]
        main_, previs.main = previs.main, lambda: None
        real.main()
        previs.main = main_
    run = previs.main

    def go():                                    # 等 v160_fix 装好它自己的 setup 再套一层
        old = previs.setup
        previs.setup = lambda n, scene: [*old(n, scene), *dress(n, scene)]
        run()
    previs.main = go
    fix.main()


if __name__ == '__main__':
    main()
