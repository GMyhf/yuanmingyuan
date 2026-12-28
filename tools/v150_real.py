"""V15 写实试验：只改第 10–13 镜的天空、材质、水和植被，机位、日光方向、建筑几何与人物不动。
python v150_real.py <输出目录> <宽> <采样> <10|11|12|13> <帧号...|--queue>   参数同 v140_previs.py；V150_OFF=sky,skin,plants,water 可逐项关闭
素材为 Poly Haven CC0（实拍全景天空、扫描树石草、实拍表面），清单见 out/v150/manifest.json。
磨损、雨痕、积灰、苔迹及植物种类均为艺术处理，**待核**，不代表史实。"""
import math, os, re, sys
from pathlib import Path
import bpy
import numpy as np
from mathutils import Vector
sys.path.insert(0, str(Path(__file__).resolve().parent))
import v140_previs as previs

ASSETS = Path('out/v150').absolute()
OFF = os.environ.get('V150_OFF', '').split(',')
WIDE = dict(peeling_painted_wall=2., wood_peeling_paint_weathered=1.2, red_plaster_weathered=2.5, worn_mossy_plasterwall=2.6,
            concrete_wall_007=2.4, grey_plaster_02=1.8, leafy_grass=1.6, coral_fort_wall_01=2.)       # 贴图铺一遍的实际宽度，米
HAIYAN = (10, 11, 12)                            # 海晏堂三镜同一场景（scenes/8.blend），石材、池石、树须一致
SKY = {10: ('kloofendal_48d_partly_cloudy_puresky', 218, 1.5, 38), 13: ('qwantani_late_afternoon_puresky', 218, 1.5, 0)}   # 太阳方位、天光照度、为取云而多转的角度
SKY[11] = SKY[12] = SKY[10]
CLOCK = []                                       # 随时间走的数值节点
POOL = -15.29                                    # 海晏堂池面；池底在 -15.65
images = {}


def image(k, m):
    if (k, m) not in images:
        im = images[k, m] = bpy.data.images.load(str(ASSETS / 'tex' / f'{k}_{m}_2k.jpg'))
        im.colorspace_settings.name = 'sRGB' if m == 'diff' else 'Non-Color'
        px = np.empty(len(im.pixels), 'f')
        im.pixels.foreach_get(px)
        c = px.reshape(-1, im.channels)[::97, :3]
        im['mean'] = [float(x) for x in (np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4) if m == 'diff' else c).mean(0)]
    return images[k, m]


class Skin:
    """在原材质末端继续接节点；底色仍取原模型的颜色。"""
    def __init__(self, mat):
        self.t = mat.node_tree
        self.bs = self.t.nodes['Principled BSDF']
        self.geo = self.node('NewGeometry')
        self.pos = self.geo.outputs['Position']              # 园林构件的物体坐标是横放的（y 朝上），高度、走向一律看世界坐标
        self.obj = self.node('TexCoord').outputs['Object']   # 三向投影按物体法线选面，只能配物体坐标

    def node(self, kind, **kw):
        n = self.t.nodes.new('ShaderNode' + kind)
        for k, v in kw.items():
            setattr(n, k, v)
        return n

    def put(self, socket, v):
        if hasattr(v, 'links'):
            self.t.links.new(v, socket)
        elif isinstance(v, (tuple, list)) and len(v) == 3 and len(socket.default_value) == 4:
            socket.default_value = (*v, 1)
        else:
            socket.default_value = v

    def math(self, op, a, b=0., c=0.):
        n = self.node('Math', operation=op)
        for i, v in enumerate((a, b, c)):
            self.put(n.inputs[i], v)
        return n.outputs[0]

    def vec(self, op, a, b=(0, 0, 0)):
        n = self.node('VectorMath', operation=op)
        self.put(n.inputs[0], a)
        self.put(n.inputs[1], b)
        return n.outputs['Value' if op == 'DOT_PRODUCT' else 'Vector']

    def span(self, v, a, b, lo=0., hi=1.):
        n = self.node('MapRange', interpolation_type='SMOOTHSTEP')
        for i, x in enumerate((v, a, b, lo, hi)):
            self.put(n.inputs[i], x)
        return n.outputs[0]

    def mix(self, k, a, b, mode='MIX'):
        n = self.node('Mix', data_type='RGBA', blend_type=mode, clamp_result=False)
        self.put(n.inputs[0], k)
        self.put(n.inputs[6], a)
        self.put(n.inputs[7], b)
        return n.outputs[2]

    def noise(self, stretch, detail=5., rough=.6, at=None):
        n = self.node('TexNoise')
        n.inputs['Scale'].default_value, n.inputs['Detail'].default_value, n.inputs['Roughness'].default_value = 1, detail, rough
        self.put(n.inputs['Vector'], self.vec('MULTIPLY', at or self.pos, stretch))
        return n.outputs[0]

    def tex(self, k, m, scale=1., at=None):
        """缺省按三个方向投影；给了 at 就按平面坐标铺，用来控制木纹方向。"""
        n = self.node('TexImage', image=image(k, m))
        if at is None:
            n.projection, n.projection_blend = 'BOX', .3
        s = 1 / (WIDE[k] * scale)
        self.put(n.inputs[0], self.vec('MULTIPLY', at or self.obj, (s, s, s)))
        return n.outputs[0]

    def rel(self, k, scale=1., gain=1., at=None):
        """贴图除以自身均值，乘上去不改整体亮度。"""
        d = self.vec('DIVIDE', self.tex(k, 'diff', scale, at), tuple(image(k, 'diff')['mean']))
        n = self.node('VectorMath', operation='POWER')
        self.put(n.inputs[0], d)
        n.inputs[1].default_value = (gain,) * 3
        return n.outputs[0]

    @property
    def color(self):
        s = self.bs.inputs['Base Color']
        return s.links[0].from_socket if s.is_linked else tuple(s.default_value)

    @color.setter
    def color(self, v):
        self.put(self.bs.inputs['Base Color'], v)

    def rough(self, v):
        self.put(self.bs.inputs['Roughness'], v)

    def edge(self, radius, lo=.02, hi=.22):
        """圆角法线，同时返回棱角处的磨损遮罩。"""
        n = self.node('Bevel', samples=6)
        n.inputs['Radius'].default_value = radius
        for b in [x for x in self.t.nodes if x.type == 'BUMP' and not x.inputs['Normal'].is_linked]:
            self.put(b.inputs['Normal'], n.outputs[0])
        if not self.bs.inputs['Normal'].is_linked:
            self.put(self.bs.inputs['Normal'], n.outputs[0])
        return self.span(self.math('SUBTRACT', 1., self.vec('DOT_PRODUCT', n.outputs[0], self.geo.outputs['Normal'])), lo, hi)

    def bump(self, height, distance, strength=1.):
        s = self.bs.inputs['Normal']
        old = s.links[0].from_socket if s.is_linked else None
        n = self.node('Bump')
        n.inputs['Strength'].default_value, n.inputs['Distance'].default_value = strength, distance
        self.put(n.inputs['Height'], height)
        if old:
            self.put(n.inputs['Normal'], old)
        self.put(s, n.outputs[0])

    def split(self, v):
        n = self.node('SeparateXYZ')
        self.put(n.inputs[0], v)
        return n.outputs

    def plane(self, u, v):
        n = self.node('CombineXYZ')
        self.put(n.inputs[0], u)
        self.put(n.inputs[1], v)
        return n.outputs[0]

    def plane3(self, x, y, z):
        n = self.node('CombineXYZ')
        for i, v in enumerate((x, y, z)):
            self.put(n.inputs[i], v)
        return n.outputs[0]

    def clock(self):
        n = self.node('Value')
        CLOCK.append(n)
        return n.outputs[0]

    def swirl(self, stretch, t, speed, detail=2., out=1):
        """随时间翻动的噪声；out=1 取三通道，0 取单值。"""
        n = self.node('TexNoise', noise_dimensions='4D')
        n.inputs['Scale'].default_value, n.inputs['Detail'].default_value = 1, detail
        self.put(n.inputs['Vector'], self.vec('MULTIPLY', self.pos, stretch))
        self.put(n.inputs['W'], self.math('MULTIPLY', t, speed))
        return n.outputs[out]

    def ao(self, distance):
        n = self.node('AmbientOcclusion', samples=8)
        n.inputs['Distance'].default_value = distance
        return n.outputs['AO']


def coarse(name, k, cell=.02, scale=1.):
    """远处屋面用的缩小贴图：Cycles 不做多级贴图，细到不足一个像素的纹理会逐帧跳动。cell：每格边长（米）。"""
    if name not in bpy.data.images:
        im = image(k, 'diff').copy()
        im.name = name
        n = max(16, round(WIDE[k] * scale / cell))
        im.scale(n, n)
    return bpy.data.images[name]


def lacquer(mat, along):
    """朱漆或彩画木作：漆面深浅不一，棱角和受磨处露出旧木，朝上的面落灰。along：木纹走向。"""
    s = Skin(mat)
    x, y, z = s.split(s.pos)
    up = s.split(s.geo.outputs['Normal'])[2]
    across = s.math('ADD', s.math('MULTIPLY', x, .7), s.math('MULTIPLY', y, 1.1))
    grain = s.plane(z, across) if along == 'z' else s.plane(x, s.math('ADD', y, z))
    edge = s.edge(.012, .015, .16)
    c = s.mix(.75, s.color, s.rel('red_plaster_weathered', 1, 1.6), 'MULTIPLY')
    c = s.mix(s.span(s.noise((.9, .9, .35)), .42, .72, 0, .35), c, (.20, .055, .030) if along == 'z' else (.16, .045, .027))      # 晒褪、受潮的大块差异
    fleck = s.math('DIVIDE', s.vec('DOT_PRODUCT', s.tex('wood_peeling_paint_weathered', 'diff', 1, grain), (.6, .3, .1)), .10)
    patch = s.span(s.noise((2.2, 2.2, 1.1)), .50, .68)
    worn = s.math('MAXIMUM', s.math('MULTIPLY', s.span(fleck, .9, 1.7), patch), s.math('MULTIPLY', edge, s.span(s.noise((9, 9, 5)), .40, .58)))
    wood = s.mix(1, (.17, .115, .075), s.rel('wood_peeling_paint_weathered', .7, .5, grain), 'MULTIPLY')
    c = s.mix(s.math('MULTIPLY', worn, .85), c, wood)
    dust = s.math('MULTIPLY', s.span(up, .55, .95), s.span(s.noise((2.6, 2.6, 2.6)), .35, .70, .10, .55))
    s.color = s.mix(dust, c, (.21, .175, .135))
    r = s.math('ADD', s.span(s.noise((3, 3, 1.4), 6), .3, .7, .26, .52), s.math('MULTIPLY', s.math('MAXIMUM', worn, dust), .35))
    s.rough(s.math('MINIMUM', r, .9))
    s.bump(s.math('SUBTRACT', s.tex('red_plaster_weathered', 'disp', .6), s.math('MULTIPLY', worn, .5)), .0022)


def painted(mat):
    """檐下彩画：矿物颜料发灰、起粉、局部脱落。"""
    s = Skin(mat)
    c = s.mix(.8, s.color, s.rel('grey_plaster_02', .6, 1.5), 'MULTIPLY')
    s.color = s.mix(s.span(s.noise((5, 5, 5), 8, .7), .56, .66, 0, .55), c, (.13, .105, .08))
    s.rough(.82)


def paving(mat):
    """铺地：砖缝不再笔直，砖面有磨损、污渍和明暗差，脚走多的地方略亮。"""
    s = Skin(mat)
    brick = next(n for n in s.t.nodes if n.type == 'TEX_BRICK')
    wob = s.node('TexNoise')
    wob.inputs['Scale'].default_value = 9
    s.put(wob.inputs['Vector'], s.geo.outputs['Position'])
    shift = s.vec('MULTIPLY', s.vec('SUBTRACT', wob.outputs[1], (.5, .5, .5)), (.022, .022, 0))
    s.put(brick.inputs['Vector'], s.vec('ADD', s.geo.outputs['Position'], shift))
    joint = brick.outputs['Factor' if 'Factor' in brick.outputs else 'Fac']
    c = s.mix(.9, s.color, s.rel('concrete_wall_007', .8, 1.7), 'MULTIPLY')
    c = s.mix(.6, c, s.rel('grey_plaster_02', 1.3, 1.5), 'MULTIPLY')
    stain = s.span(s.noise((.55, .55, .55), 7, .65), .46, .68)
    c = s.mix(s.math('MULTIPLY', stain, .55), c, (.060, .054, .045))
    s.color = s.mix(s.math('MULTIPLY', joint, .8), c, (.050, .046, .034))
    s.rough(s.math('ADD', s.span(s.tex('concrete_wall_007', 'rough', .8), .3, .9, .42, .80), s.math('MULTIPLY', stain, -.12)))
    s.bump(s.math('SUBTRACT', s.tex('concrete_wall_007', 'disp', .8), s.math('MULTIPLY', joint, .8)), .006)


def stone(mat, pool=None):
    """西洋楼石面：接在 v140_stone 之后。棱角磨圆，挑檐下有雨痕，近水处发暗生苔。"""
    s = Skin(mat)
    z = s.split(s.pos)[2]
    up = s.split(s.geo.outputs['Normal'])[2]
    edge = s.edge(.022, .02, .20)
    c = s.mix(.5, s.color, s.rel('worn_mossy_plasterwall', 1.4, 1.), 'MULTIPLY')
    side = s.span(s.math('ABSOLUTE', up), .75, .35)
    streak = s.math('MULTIPLY', s.span(s.noise((3.4, 3.4, .16), 7, .68), .49, .66), side)
    c = s.mix(s.math('MULTIPLY', streak, .42), c, (.12, .112, .096))
    ledge = s.math('MULTIPLY', s.span(up, .5, .9), s.span(s.noise((2, 2, 2), 6), .40, .62))
    c = s.mix(s.math('MULTIPLY', ledge, .5), c, (.095, .088, .066))                       # 顶面积尘、生霉
    crack = s.span(s.ao(.10), .75, .25)
    c = s.mix(s.math('MULTIPLY', crack, .6), c, (.045, .040, .032))
    c = s.mix(s.math('MULTIPLY', edge, .30), c, (.62, .59, .52))
    dry = c
    if pool is not None:
        wet = s.span(s.math('ADD', z, s.math('MULTIPLY', s.noise((1.6, 1.6, 1.1)), -.9)), pool - .35, pool + .55, 1, 0)
        c = s.mix(s.math('MULTIPLY', wet, .72), c, (.040, .046, .026))
        line = s.span(s.math('ADD', z, s.math('MULTIPLY', s.noise((2.4, 2.4, 1), 5), -.30)), pool + .22, pool + .44, 1, 0)    # 紧贴水面的湿痕：石色变深、发亮，高低不匀
        c = s.mix(s.math('MULTIPLY', line, .74), c, (.040, .042, .026))
        s.rough(s.math('SUBTRACT', .82, s.math('MAXIMUM', s.math('MULTIPLY', wet, .45), s.math('MULTIPLY', line, .60))))
        # 池底：石底生藻，水面波纹聚光成晃动的亮线。藻斑、光纹为艺术处理
        bed = s.math('MULTIPLY', s.span(z, POOL - .12, POOL - .28), s.span(up, .6, .9))
        moss = s.mix(s.span(s.noise((1.3, 1.3, 1.3), 6, .65), .38, .60, .20, .88), s.mix(1, dry, (.62, .60, .54), 'MULTIPLY'), (.040, .046, .020))
        t, net = s.clock(), []
        for size, speed, tilt in ((2.6, .55, .0), (3.7, -.43, 5.)):
            wob = s.vec('MULTIPLY', s.vec('SUBTRACT', s.swirl((1.7, 1.7, 1.7), t, .35), (.5, .5, .5)), (.55, .55, 0))
            at = s.vec('ADD', s.vec('MULTIPLY', s.vec('ADD', s.pos, wob), (size, size, 0)), s.plane3(0, 0, s.math('ADD', s.math('MULTIPLY', t, speed), tilt)))
            v = s.node('TexVoronoi', feature='DISTANCE_TO_EDGE')
            v.inputs['Scale'].default_value = 1
            s.put(v.inputs['Vector'], at)
            net.append(s.math('POWER', s.span(v.outputs['Distance'], .0, .20, 1, 0), 2.2))
        light = s.math('ADD', .55, s.math('MULTIPLY', s.math('ADD', net[0], net[1]), 1.15))
        c = s.mix(bed, c, s.mix(1, moss, s.plane3(light, light, light), 'MULTIPLY'))
    s.color = c
    s.bump(s.math('ADD', s.tex('coral_fort_wall_01', 'disp', .9), s.math('MULTIPLY', s.noise((38, 38, 38), 6), .35)), .010, .8)


def glaze(mat, tiles, far=True):
    """琉璃：釉色逐块深浅不同、局部脱釉落灰。tiles：远看是光板的屋面，按坡向补出瓦垄起伏（只是凹凸，非新增构件）。"""
    s = Skin(mat)
    n = s.geo.outputs['Normal']
    up = s.split(n)[2]
    old = set(s.t.nodes)
    c = s.mix(.5, s.color, s.rel('grey_plaster_02', 1.8 if far else .9, 1.6), 'MULTIPLY')
    for x in set(s.t.nodes) - old:
        if far and x.type == 'TEX_IMAGE':
            x.image = coarse('V150 far plaster', 'grey_plaster_02', .04, 1.8)
    if tiles:
        cross = s.vec('CROSS_PRODUCT', n, (0, 0, 1))
        eaves = s.vec('NORMALIZE', cross)
        slope = s.vec('CROSS_PRODUCT', n, eaves)
        u = s.math('DIVIDE', s.vec('DOT_PRODUCT', s.pos, eaves), .26)
        v = s.math('DIVIDE', s.vec('DOT_PRODUCT', s.pos, slope), .32)
        wave = s.math('ABSOLUTE', s.math('SINE', s.math('MULTIPLY', u, math.pi)))
        row = s.math('FRACT', v)
        on = s.math('MULTIPLY', s.span(up, .15, .35), s.span(up, .985, .95))
        patch = s.span(s.noise((.9, .9, .9), 2), .35, .65)       # 成片深浅；逐块随机的一块只有两三个像素，动起来会跳
        c = s.mix(on, c, s.mix(1, c, s.mix(patch, (.78, .80, .76), (1.14, 1.12, 1.06)), 'MULTIPLY'))
        c = s.mix(s.math('MULTIPLY', on, s.span(wave, .42, .05, 0, .10)), c, (.030, .032, .022))
        s.bump(s.math('MULTIPLY', s.math('ADD', wave, s.math('MULTIPLY', row, .10)), on), .012)
    s.color = s.mix(s.span(s.noise((1.6, 1.6, .7), 3, .6), .52, .68, 0, .55), c, (.115, .105, .078))
    s.rough(s.span(s.noise((4, 4, 4), 2), .3, .7, .20, .55))


RINGS = .16, 0.                                 # 海晏堂落点圈纹：圈形走样多少米、波峰断掉几成（0 为整圈）


def clear_water(scene):
    """海晏堂池水：原材质是不透明的青绿漆面。改为折射、反射按菲涅耳分配，水色随视线在水中的路程加深，另有少量悬浮物。
    落点圈纹原是叠在水面上的圆片，透明后会露边，改为直接算进水面起伏。"""
    rings = [o for o in scene.objects if o.name.startswith('V14 rings')]
    feet = [points(o)[:, :2].mean(0) for o in rings]
    for o in rings:
        o.hide_render = o.hide_viewport = True
    mat = next(m for o in scene.objects if o.type == 'MESH' and o not in rings for m in o.data.materials if m and m.get('family') == 'water')
    s = Skin(mat)
    t = s.clock()
    x, y, _ = s.split(s.pos)
    wander = s.math('MULTIPLY', s.math('SUBTRACT', s.swirl((2.2, 2.2, 2.2), t, .5, 2, 0), .5), RINGS[0])
    broken = s.span(s.swirl((4.6, 4.6, 4.6), t, .9, 3, 0), .40, .60, 1 - RINGS[1], 1.) if RINGS[1] else None
    total = 0.
    for i, (fx, fy) in enumerate(feet):
        dx, dy = s.math('SUBTRACT', x, float(fx)), s.math('SUBTRACT', y, float(fy))
        q = s.math('SQRT', s.math('ADD', s.math('MULTIPLY', dx, dx), s.math('MULTIPLY', dy, dy)))
        w = s.math('ADD', q, wander)
        fade = s.math('MULTIPLY', s.math('EXPONENT', s.math('DIVIDE', q, -.62)), s.span(q, .05, .22))
        if broken is not None:
            fade = s.math('MULTIPLY', fade, broken)
        wave = s.math('ADD', s.math('SINE', s.math('SUBTRACT', s.math('MULTIPLY', w, 41.), s.math('MULTIPLY', t, 15.))),
                      s.math('MULTIPLY', s.math('SINE', s.math('ADD', s.math('SUBTRACT', s.math('MULTIPLY', w, 67.), s.math('MULTIPLY', t, 23.)), 1.7 * i)), .5))
        total = s.math('ADD', total, s.math('MULTIPLY', fade, wave))
    s.bump(total, .0075)
    s.bump(s.swirl((5.5, 5.5, 5.5), t, .9, 3, 0), .009)
    normal = s.bs.inputs['Normal'].links[0].from_socket
    face = s.math('ABSOLUTE', s.vec('DOT_PRODUCT', s.geo.outputs['Incoming'], s.geo.outputs['True Normal']))
    deep = s.math('DIVIDE', .36, s.math('SQRT', s.math('SUBTRACT', 1., s.math('DIVIDE', s.math('SUBTRACT', 1., s.math('MULTIPLY', face, face)), 1.777))))
    tint = s.plane3(*(s.math('EXPONENT', s.math('MULTIPLY', deep, -k)) for k in (1.15, .36, .40)))
    fres, gloss, refr, murk, clear, path = (s.node(k) for k in ('Fresnel', 'BsdfGlossy', 'BsdfRefraction', 'BsdfDiffuse', 'BsdfTransparent', 'LightPath'))
    fres.inputs['IOR'].default_value = refr.inputs['IOR'].default_value = 1.333
    gloss.inputs['Roughness'].default_value, refr.inputs['Roughness'].default_value = .035, .0
    gloss.inputs['Color'].default_value = (1, 1, 1, 1)
    murk.inputs['Color'].default_value, clear.inputs['Color'].default_value = (.055, .105, .085, 1), (.80, .93, .90, 1)
    s.put(refr.inputs['Color'], tint)
    for n in (fres, gloss, refr):
        s.put(n.inputs['Normal'], normal)

    def blend(k, a, b):
        n = s.node('MixShader')
        for i, v in enumerate((k, a, b)):
            s.put(n.inputs[i], v)
        return n.outputs[0]
    body = blend(s.math('SUBTRACT', 1., s.math('EXPONENT', s.math('MULTIPLY', deep, -.30))), refr.outputs[0], murk.outputs[0])
    top = blend(fres.outputs[0], body, gloss.outputs[0])
    through = s.math('MAXIMUM', path.outputs['Is Shadow Ray'], path.outputs['Is Diffuse Ray'])        # 池底受光：阳光与天光直接穿过，不靠焦散采样
    s.put(next(n for n in s.t.nodes if n.type == 'OUTPUT_MATERIAL').inputs['Surface'], blend(through, top, clear.outputs[0]))
    print('WATER', mat.name, 'feet', len(feet), flush=True)


def tick(t):
    for n in CLOCK:
        n.outputs[0].default_value = t


def pane(mat):
    """窗：旧玻璃略有波纹，映出天空。"""
    s = Skin(mat)
    s.color = (.012, .015, .016)
    s.rough(.06)
    s.bs.inputs['Specular IOR Level'].default_value = .9
    s.bump(s.noise((2.2, 2.2, 2.2), 2), .010, .6)


def ground(mat):
    s = Skin(mat)
    c = s.mix(1, (.052, .060, .024), s.rel('leafy_grass', 1, 1.2), 'MULTIPLY')
    s.color = s.mix(s.span(s.noise((.7, .7, .7), 6), .45, .65, 0, .35), c, (.062, .050, .030))
    s.bump(s.tex('leafy_grass', 'disp'), .03)


def heavens(scene, n):
    """实拍全景天空。日轮压掉，直射光仍由原来的太阳灯给，天空转到日轮与灯同一方位。"""
    name, az, fill, more = SKY[n]
    im = bpy.data.images.load(str(ASSETS / 'tex' / f'{name}_4k.hdr'))
    w, h = im.size
    px = np.empty(w * h * im.channels, 'f')
    im.pixels.foreach_get(px)
    c = px.reshape(h, w, im.channels)[:, :, :3]
    lum = c.mean(2)
    row, col = np.unravel_index(lum[h // 2:].argmax(), (h - h // 2, w))
    top = float(np.quantile(lum[h // 2:], .985)) * 2.5
    el = (np.arange(h) + .5) / h * math.pi - math.pi / 2
    weight = np.where(el > 0, np.sin(el) * np.cos(el), 0) * (math.pi / h) * (math.tau / w)
    have = float((np.minimum(lum, top) * weight[:, None]).sum())
    seen = -((col + .5) / w - .5) * math.tau
    want = math.radians(90 - az + more)
    t = scene.world.node_tree
    t.nodes.clear()
    node = lambda k: t.nodes.new('ShaderNode' + k)
    co, turn, env, low, bg, out = node('TexCoord'), node('Mapping'), node('TexEnvironment'), node('VectorMath'), node('Background'), node('OutputWorld')
    turn.vector_type = 'POINT'
    turn.inputs['Rotation'].default_value[2] = seen - want
    env.image, low.operation, low.inputs[1].default_value = im, 'MINIMUM', (top,) * 3
    bg.inputs[1].default_value = fill / have
    for a, b in ((co.outputs['Generated'], turn.inputs[0]), (turn.outputs[0], env.inputs[0]), (env.outputs[0], low.inputs[0]), (low.outputs[0], bg.inputs[0]), (bg.outputs[0], out.inputs[0])):
        t.links.new(a, b)
    print('SKY', name, 'sun', round(math.degrees(seen)), 'el', round(math.degrees(el[row + h // 2])), 'clip', round(top, 2), 'strength', round(fill / have, 3), flush=True)


def leafy(mat, share=.42):
    """叶片透光：逆光时叶子才会发亮。"""
    if not mat.node_tree or mat.get('v150'):
        return
    t = mat.node_tree
    bs = next((x for x in t.nodes if x.type == 'BSDF_PRINCIPLED'), None)
    if not bs or not bs.inputs['Base Color'].is_linked or not bs.inputs['Alpha'].is_linked:
        return
    mat['v150'] = True
    src, targets = bs.inputs['Base Color'].links[0].from_socket, [l.to_socket for l in bs.outputs[0].links]
    tr, mx, clear, cut = (t.nodes.new('ShaderNode' + k) for k in ('BsdfTranslucent', 'MixShader', 'BsdfTransparent', 'MixShader'))
    gain = t.nodes.new('ShaderNodeMix')
    gain.data_type, gain.blend_type, gain.inputs[0].default_value, gain.inputs[7].default_value = 'RGBA', 'MULTIPLY', 1, (1.35, 1.45, .75, 1)
    t.links.new(src, gain.inputs[6])
    t.links.new(gain.outputs[2], tr.inputs[0])
    t.links.new(bs.inputs['Alpha'].links[0].from_socket, cut.inputs[0])
    t.links.new(clear.outputs[0], cut.inputs[1])
    t.links.new(tr.outputs[0], cut.inputs[2])
    mx.inputs[0].default_value = share
    t.links.new(bs.outputs[0], mx.inputs[1])
    t.links.new(cut.outputs[0], mx.inputs[2])
    for s in targets:
        t.links.new(mx.outputs[0], s)


def asset(k, want):
    """取扫描件里名称符合 want 的网格；包里还有散叶、低精度件和占位方块，不用。"""
    with bpy.data.libraries.load(str(ASSETS / 'mod' / k / f'{k}.blend')) as (src, dst):
        dst.objects = src.objects
    rows = []
    for o in dst.objects:
        if o and o.type == 'MESH' and re.search(want, o.name):
            v = np.empty(len(o.data.vertices) * 3, 'f')
            o.data.vertices.foreach_get('co', v)
            v = v.reshape(-1, 3)
            rows.append((o.data, v.min(0), v.max(0), o.name))
            for m in o.data.materials:
                if m:
                    leafy(m)
    print('ASSET', k, [(r[3], len(r[0].polygons), [round(float(x), 2) for x in r[2] - r[1]]) for r in rows], flush=True)
    assert rows
    return rows


def plant(scene, row, at, scale, turn, name='V150 plant'):
    me, lo, hi, _ = row
    o = bpy.data.objects.new(name, me)
    c = Vector(((lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, lo[2])) * scale
    c.rotate(__import__('mathutils').Euler((0, 0, turn)))
    o.location, o.scale, o.rotation_euler[2] = Vector(at) - c, (scale,) * 3, turn
    scene.collection.objects.link(o)
    return o


def parts(o, pick):
    """选中顶点按相连关系分块，返回各块的顶点号。"""
    e = np.empty(len(o.data.edges) * 2, 'i')
    o.data.edges.foreach_get('vertices', e)
    e = e.reshape(-1, 2)
    e = e[pick[e[:, 0]] & pick[e[:, 1]]]
    lab = np.arange(len(pick))
    while True:
        low = np.minimum(lab[e[:, 0]], lab[e[:, 1]])
        new = lab.copy()
        np.minimum.at(new, e[:, 0], low)
        np.minimum.at(new, e[:, 1], low)
        new = new[new]
        if (new == lab).all():
            break
        lab = new
    return [np.flatnonzero(pick & (lab == k)) for k in np.unique(lab[pick])]


def points(o):
    v = np.empty(len(o.data.vertices) * 3, 'f')
    o.data.vertices.foreach_get('co', v)
    m = np.array(o.matrix_world)
    return v.reshape(-1, 3) @ m[:3, :3].T + m[:3, 3]


def rocks(scene, rng):
    """池心叠石：旧件是发白的光滑石块，按每块原位置、原大小换成扫描石。"""
    o = scene.objects['Garden.059']
    tint = np.empty(len(o.data.vertices) * 4, 'f')
    o.data.color_attributes['Tint'].data.foreach_get('color', tint)
    v = points(o)
    groups = parts(o, tint.reshape(-1, 4)[:, :3].min(1) > .95)
    kinds = asset('rock_moss_set_01', 'rock0') + asset('boulder_01', 'LOD0')
    for m in {m for r in kinds for m in r[0].materials if m}:        # 压去红褐，向青白石靠
        bs = next(x for x in m.node_tree.nodes if x.type == 'BSDF_PRINCIPLED')
        src = bs.inputs['Base Color'].links[0].from_socket
        h = m.node_tree.nodes.new('ShaderNodeHueSaturation')
        h.inputs['Saturation'].default_value, h.inputs['Value'].default_value = .42, 1.25
        m.node_tree.links.new(src, h.inputs['Color'])
        m.node_tree.links.new(h.outputs[0], bs.inputs['Base Color'])
    jet = scene.objects.get('V14 jets')                            # 水柱中线靠近水面的一段：石头须让开落点
    line = points(jet).reshape(12, -1, 14, 3).mean(2) if jet else np.zeros((0, 1, 3))
    line = line[line[..., 2] < -13.2]
    done = moved = 0
    for g in groups:
        lo, hi = v[g].min(0), v[g].max(0)
        size = hi - lo
        if size.max() < .35:
            continue
        row = kinds[int(rng.integers(len(kinds)))]
        ext = row[2] - row[1]
        at, k, turn, step = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, lo[2] - .1], float(np.cbrt(np.prod(size) / np.prod(ext)) * 1.5), rng.uniform(0, math.tau), 0
        while len(line) and step < 14:
            half = np.abs([[math.cos(turn), math.sin(turn)], [math.sin(turn), math.cos(turn)]]) @ ext[:2] * k / 2 * .85
            if not ((np.abs(line[:, :2] - at[:2]) < half + .10).all(1) & (line[:, 2] < at[2] + ext[2] * k)).any():
                break
            at[0], k, step = at[0] + .22, k * .96, step + 1         # 向墙根退，同时略缩小
        moved += step > 0
        plant(scene, row, at, k, turn, 'V150 rock')
        done += 1
    v[np.concatenate(groups)] = v[groups[0][0]] - (0, 0, 400)       # 旧件沉到地下，不改源文件
    back = np.linalg.inv(np.array(o.matrix_world))
    o.data.vertices.foreach_set('co', (v @ back[:3, :3].T + back[:3, 3]).astype('f').ravel())
    o.data.update()
    print('ROCKS', len(groups), done, '让开水柱', moved, flush=True)


def trees10(scene, rng):
    """左侧园树：树干原位换成扫描树。"""
    trunk, crown = scene.objects['Garden.285'], scene.objects['Garden.286']
    v = points(trunk)                                              # 每根枝干是独立的一块，取各块最低点，贴地的才是树根
    feet = np.array([v[g][v[g][:, 2].argmin()] for g in parts(trunk, np.ones(len(v), bool))])
    spots = []
    for p in feet[(feet[:, 2] < -12.5)][feet[feet[:, 2] < -12.5][:, 2].argsort()]:
        if all(np.hypot(*(p[:2] - q[:2])) > 3.5 for q in spots):
            spots.append(p)
    print('TREES', len(spots), np.round(spots, 1).tolist(), flush=True)
    trunk.hide_render = crown.hide_render = trunk.hide_viewport = crown.hide_viewport = True
    kinds = [asset(k, f'{k}_LOD0')[0] for k in ('tree_small_02', 'jacaranda_tree')]
    for i, p in enumerate(spots):
        row = kinds[i % 2]
        tall = float(row[2][2] - row[1][2])
        plant(scene, row, p - (0, 0, .15), rng.uniform(14, 16) / tall, rng.uniform(0, math.tau), 'V150 tree')
    low = asset('searsia_burchellii', 'LOD0')
    for p in spots:
        for _ in range(2):
            row = low[int(rng.integers(len(low)))]
            plant(scene, row, p + (rng.normal(0, 1.8), rng.normal(0, 1.8), -.1), rng.uniform(1.2, 2.0) / float(row[2][2] - row[1][2]), rng.uniform(0, math.tau), 'V150 shrub')


def breeze(scene):
    """扫描树随风轻摆：越高越外摆幅越大，根部不动。返回逐秒更新函数。"""
    rows = {}
    for o in scene.objects:
        if o.name.startswith('V150 tree') and o.data.name not in rows:
            p = np.empty(len(o.data.vertices) * 3, 'f')
            o.data.vertices.foreach_get('co', p)
            p = p.reshape(-1, 3)
            k = o.scale[0]
            h = np.clip((p[:, 2] - p[:, 2].min()) * k / 14, 0, 1)
            rows[o.data.name] = (o.data, p, k, .055 * h ** 1.6 / k)
    print('BREEZE', [(k, len(v[1])) for k, v in rows.items()], flush=True)

    def update(t):
        for me, p, k, amp in rows.values():
            q, x, y = p.copy(), p[:, 0] * k, p[:, 1] * k
            gust = .65 + .35 * math.sin(t * .8)
            q[:, 0] += amp * gust * (np.sin(t * 1.6 + x * .45 + y * .3) + .4 * np.sin(t * 4.3 + x * 2.1 + p[:, 2] * k * 1.6))
            q[:, 1] += amp * gust * .6 * np.sin(t * 2.0 + y * .6 + x * .25)
            me.vertices.foreach_set('co', q.ravel())
            me.update()
    return update


def breeze13(scene):
    """廊外草木轻风。树和灌木按离地高度摆，根部不动；草丛各自绕根倾斜，风自左向右掠过，前后错开。"""
    rows, wind = {}, np.array((.35, .94, 0))
    for o in scene.objects:
        if o.type == 'MESH' and not o.hide_render and o.name.startswith(('V1331 broad', 'V1331 conifer', 'V150 shrub')) and o.data.name not in rows:
            p = np.empty(len(o.data.vertices) * 3, 'f')
            o.data.vertices.foreach_get('co', p)
            p, m = p.reshape(-1, 3), np.array(o.matrix_world)
            w = p @ m[:3, :3].T + m[:3, 3]
            tall = np.clip((w[:, 2] - w[:, 2].min()) / 10, 0, 1)
            back = np.linalg.inv(m[:3, :3])
            amp = (.075 if o.name.startswith('V1331') else .16) * tall ** (1.6 if o.name.startswith('V1331') else 1.2)
            rows[o.data.name] = (o.data, p, w - m[:3, 3], amp, (back @ wind).astype('f'), (back @ np.array((-.94, .35, 0))).astype('f'))
    grass = [o for o in scene.objects if o.name.startswith('V150 grass')]
    turn = np.array([o.rotation_euler[2] for o in grass])
    at = np.array([o.location[:2] for o in grass])
    own = np.random.default_rng(1513).uniform(0, math.tau, len(grass))
    size = np.random.default_rng(1514).uniform(.6, 1.3, len(grass))
    print('BREEZE', [(k, len(v[1])) for k, v in rows.items()], 'grass', len(grass), '指纹', hex(__import__('zlib').crc32(np.round(np.c_[at, turn], 4).astype('f4').tobytes())), flush=True)

    def update(t):
        gust = .65 + .35 * math.sin(t * .8)
        for me, p, w, amp, a, b in rows.values():
            x, y, z = w[:, 0], w[:, 1], w[:, 2]
            far = amp * gust * (.35 + np.sin(t * 1.6 - y * .30 + x * .2) + .35 * np.sin(t * 4.3 - y * 1.7 + z * 1.3))
            cross = amp * gust * .5 * np.sin(t * 2.1 + x * .5 + z * .4)
            me.vertices.foreach_set('co', (p + far[:, None] * a + cross[:, None] * b).astype('f').ravel())
            me.update()
        lean = np.radians(size * (1.6 + 2.6 * np.sin(t * 1.7 - at @ wind[:2] * .55 + own * .12) + .9 * np.sin(t * 4.6 + own)) * (.6 + .4 * math.sin(t * .8 - .4)))
        ax, ay = -wind[1] * lean, wind[0] * lean                   # 绕水平轴倾向下风，再换到各丛自身的朝向
        rx, ry = np.cos(turn) * ax + np.sin(turn) * ay, -np.sin(turn) * ax + np.cos(turn) * ay
        for o, i, j in zip(grass, rx.tolist(), ry.tolist()):
            o.rotation_euler[0], o.rotation_euler[1] = i, j
    return update


def lawn13(scene, rng):
    """左侧草地：在镜头看得见的泥地上逐丛种草。"""
    cam, hits = scene.camera, []
    for f in (0, 84, 167):                                          # 取首、中、尾三帧合起来的范围：草的分布不能随起渲的帧号变
        previs.aim_camera(13, scene, f, None)
        dg = bpy.context.evaluated_depsgraph_get()
        tr, br, bl, tl = cam.data.view_frame(scene=scene)
        q, eye = cam.matrix_world.to_3x3(), cam.matrix_world.translation.copy()
        for u in np.linspace(-.05, 1.05, 110):
            for w in np.linspace(.55, .85, 40):
                d = (q @ (tl + (tr - tl) * u + (bl - tl) * w)).normalized()
                o = eye.copy()
                for _ in range(6):
                    ok, at, _n, _i, ob, _m = scene.ray_cast(dg, o, d)
                    if not ok or not ob.name.startswith('V140'):
                        break
                    o = at + d * .01
                if ok and ob.name.startswith('Garden.0') and ob.data.materials[0].get('family') == 'ground':
                    hits.append(at[:])
    h = np.array(hits)
    lo, hi = h.min(0) - (3, 1.5, 0), h.max(0) + (3, 1.5, 0)
    print('LAWN', len(h), lo.round(1), hi.round(1), flush=True)
    kinds = [(r, .8) for r in asset('grass_medium_01', '01_(small|mid|large)_._LOD1')] + [(r, .5) for r in asset('grass_medium_02', '02_[a-e]$')]
    flowers = asset('dandelion_01', 'LOD1')
    base, count = np.median(h[:, 2]), 0
    for x, y in rng.uniform(lo[:2], hi[:2], (int(min(26000, np.prod(hi[:2] - lo[:2]) * 26)), 2)):
        pick, rare, flower, big, turn = rng.random(5)                # 先抽好随机数，落空的点不影响后面
        ok, at, _n, _i, ob, _m = scene.ray_cast(dg, Vector((x, y, base + .6)), Vector((0, 0, -1)))
        if not ok or not ob.name.startswith('Garden.0') or ob.data.materials[0].get('family') != 'ground':
            continue
        row, size = kinds[int(pick * len(kinds))] if rare > .01 else (flowers[int(flower * len(flowers))], .8)
        plant(scene, row, at - Vector((0, 0, .015)), size * (.6 + .65 * big), turn * math.tau, 'V150 grass')
        count += 1
    print('GRASS', count, flush=True)


def shrubs13(scene, rng):
    """廊外几株叶片过大的灌木，换成小叶扫描灌木。"""
    low, n = asset('searsia_burchellii', 'LOD0'), 0
    for o in [o for o in scene.objects if o.name.startswith('V1331 shrub')]:
        box = np.array([o.matrix_world @ Vector(c) for c in o.bound_box])
        lo, hi = box.min(0), box.max(0)
        o.hide_render = o.hide_viewport = True
        row = low[n % len(low)]
        plant(scene, row, ((lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, lo[2]), float(min(hi[2] - lo[2], 2.4) / (row[2][2] - row[1][2])), rng.uniform(0, math.tau), 'V150 shrub')
        n += 1
    print('SHRUBS', n, flush=True)


def plaster13(mat, foot, top):
    """廊外灰墙，离镜头约五十米，一个像素近两厘米：只留成片深浅、墙帽下的雨痕和墙脚返潮，贴图用缩小版以免闪。"""
    s = Skin(mat)
    z = s.split(s.pos)[2]
    old = set(s.t.nodes)
    c = s.mix(.55, s.color, s.rel('grey_plaster_02', 2.6, 1.2), 'MULTIPLY')
    for x in set(s.t.nodes) - old:
        if x.type == 'TEX_IMAGE':
            x.image = coarse('V151 far plaster', 'grey_plaster_02', .04, 2.6)
    c = s.mix(1, c, s.mix(s.span(s.noise((.22, .22, .30), 4), .34, .66), (1.02, 1.01, 1.0), (1.42, 1.38, 1.30)), 'MULTIPLY')      # 历次粉刷新旧不一
    streak = s.math('MULTIPLY', s.span(s.noise((1.7, 1.7, .07), 4, .6), .52, .74), s.span(z, top - 3.4, top - .1, 0, 1))
    c = s.mix(s.math('MULTIPLY', streak, .42), c, (.060, .056, .048))
    damp = s.span(s.math('ADD', z, s.math('MULTIPLY', s.noise((.5, .5, .5), 4), -1.1)), foot - .6, foot + .7, 1, 0)
    s.color = s.mix(s.math('MULTIPLY', damp, .55), c, (.070, .070, .046))
    s.rough(.92)


def plinth13(mat):
    """柱础：青白石，面上有錾痕，常年蹭磨处发亮，贴地一圈积土。"""
    s = Skin(mat)
    z = s.split(s.pos)[2]
    s.edge(.012)
    c = s.mix(1, (.30, .295, .27), s.rel('coral_fort_wall_01', .35, .9), 'MULTIPLY')
    c = s.mix(s.span(s.noise((7, 7, 7), 6, .7), .46, .66, 0, .55), c, (.15, .14, .115))
    vein = s.span(s.math('ABSOLUTE', s.math('SUBTRACT', s.noise((5, 5, 2.4), 3), .5)), .0, .022, 1, 0)
    c = s.mix(s.math('MULTIPLY', vein, .4), c, (.45, .44, .41))
    soil = s.span(s.math('ADD', z, s.math('MULTIPLY', s.noise((11, 11, 11), 4), -.10)), -1.45, -1.33, 1, 0)
    s.color = s.mix(s.math('MULTIPLY', soil, .8), c, (.075, .062, .043))
    s.rough(s.span(s.noise((6, 6, 6), 4), .35, .65, .48, .85))
    s.bump(s.math('ADD', s.tex('coral_fort_wall_01', 'disp', .35), s.math('MULTIPLY', s.noise((150, 150, 14), 2), .30)), .006)


def handled13(mat, bench):
    """接在 lacquer 之后。朱漆压去橙味；柱脚磕碰露出灰色地仗，柱身有顺木纹的细裂；凳面久坐磨亮，露出木色。"""
    s = Skin(mat)
    x, y, z = s.split(s.pos)
    up = s.split(s.geo.outputs['Normal'])[2]
    r = s.bs.inputs['Roughness'].links[0].from_socket
    c = s.mix(1, s.color, s.mix(s.span(s.noise((1.1, 1.1, .5), 5), .35, .65), (.60, .66, .74), (.92, .98, 1.05)), 'MULTIPLY')
    if bench:
        seat = s.span(up, .7, .95)
        grain = s.noise((2.2, 46, 46), 5, .65)
        rub = s.math('MULTIPLY', seat, s.span(s.math('ADD', s.noise((1.3, 3.2, 1), 5), s.math('MULTIPLY', grain, .35)), .58, .78))
        c = s.mix(s.math('MULTIPLY', rub, .80), c, s.mix(s.span(grain, .35, .65), (.105, .062, .038), (.215, .145, .092)))
        gap = s.math('MULTIPLY', seat, s.span(s.math('ABSOLUTE', s.math('SUBTRACT', s.math('FRACT', s.math('DIVIDE', y, .115)), .5)), .47, .495))
        c = s.mix(s.math('MULTIPLY', gap, .85), c, (.018, .010, .007))
        r = s.mix(rub, r, s.span(grain, .3, .7, .24, .42))
        s.bump(s.math('SUBTRACT', s.math('MULTIPLY', grain, .35), gap), .003)
    else:
        low = s.span(z, -.55, -1.25)
        chip = s.math('MULTIPLY', low, s.span(s.noise((13, 13, 9), 6, .7), .60, .635))
        crack = s.math('MULTIPLY', s.span(s.math('ABSOLUTE', s.math('SUBTRACT', s.noise((24, 24, .55), 3), .5)), .0, .010, 1, 0), s.span(s.noise((1.6, 1.6, .8), 2), .48, .60))
        c = s.mix(s.math('MULTIPLY', low, .35), c, (.060, .034, .024))
        c = s.mix(s.math('MULTIPLY', crack, .75), c, (.020, .010, .008))
        c = s.mix(chip, c, (.235, .205, .165))
        r = s.mix(chip, r, (.9, .9, .9))
        s.bump(s.math('SUBTRACT', 0., s.math('MAXIMUM', chip, crack)), .004)
    s.color = c
    s.rough(r)


def silk13(mat):
    """灯笼：绢面透光、不反亮，日晒褪色，近骨处略深。"""
    s = Skin(mat)
    z = s.split(s.pos)[2]
    fade = s.span(s.noise((9, 9, 5), 5), .32, .68)
    c = s.mix(fade, (.135, .020, .014), (.215, .046, .030))
    c = s.mix(s.math('MULTIPLY', s.span(z, .56, .72), .35), c, (.25, .092, .062))
    s.color = c
    s.rough(.9)
    s.bs.inputs['Specular IOR Level'].default_value = .12
    s.bump(s.noise((38, 38, 9), 4), .004)
    thin, mx = s.node('BsdfTranslucent'), s.node('MixShader')
    s.put(thin.inputs[0], s.mix(1, c, (1.55, 1.3, 1.2), 'MULTIPLY'))
    mx.inputs[0].default_value = .42
    out = s.bs.outputs[0].links[0].to_socket
    s.put(mx.inputs[1], s.bs.outputs[0])
    s.put(mx.inputs[2], thin.outputs[0])
    s.put(out, mx.outputs[0])


def cloth13(mat):
    """袍服：按布料静止坐标取纹，走动时不游移。腰下顺垂的细褶、袖背的横褶、褪色和下摆浮土。"""
    s = Skin(mat)
    rest = s.node('Attribute', attribute_name='rest').outputs['Vector']
    z = s.split(rest)[2]
    skirt = s.span(z, 1.02, .86)
    c = s.mix(1, s.color, s.mix(s.span(s.noise((4, 4, 1.6), 5, at=rest), .33, .67), (.80, .82, .86), (1.55, 1.48, 1.38)), 'MULTIPLY')
    dust = s.math('MULTIPLY', s.span(z, .52, .12), s.span(s.noise((10, 10, 6), 5, at=rest), .30, .66, .25, 1))
    s.color = s.mix(s.math('MULTIPLY', dust, .42), c, (.170, .140, .100))
    s.rough(s.span(s.noise((7, 7, 3), 4, at=rest), .35, .65, .46, .68))
    s.bs.inputs['Sheen Weight'].default_value, s.bs.inputs['Sheen Roughness'].default_value = .38, .35
    s.bump(s.mix(skirt, s.noise((8, 8, 19), 3, .5, rest), s.noise((21, 21, 1.6), 3, .5, rest)), .020)


def leaves13(scene, rng):
    """廊下凳脚边几片落叶（艺术处理）。"""
    mat = bpy.data.materials.new('V151 leaf')
    mat.use_nodes = True
    s = Skin(mat)
    s.color = s.mix(s.span(s.noise((6, 6, 6), 3), .35, .65), (.16, .085, .030), (.30, .19, .065))
    s.rough(.75)
    v, f, k = [], [], 0
    for x in rng.uniform(-44, -15.5, 64):
        side = rng.choice((-1, 1))
        at = np.array((x, side * (.86 - abs(rng.normal(0, .13))), -1.352))
        long, wide, turn, curl = rng.uniform(.030, .052), rng.uniform(.012, .020), rng.uniform(0, math.tau), rng.uniform(.001, .006)
        u = np.linspace(-1, 1, 7)
        w = wide * np.sqrt(np.clip(1 - np.abs(u) ** 2.2, 0, 1)) + .0008
        rows = np.stack([np.stack((u * long, w * e, .003 + curl * (u ** 2 + .8 * e * e)), 1) for e in (-1, 0, 1)], 1).reshape(-1, 3)
        q = np.array(((math.cos(turn), -math.sin(turn), 0), (math.sin(turn), math.cos(turn), 0), (0, 0, 1)))
        v.append(rows @ q.T + at)
        f += [(k + i * 3 + j, k + i * 3 + 3 + j, k + i * 3 + 4 + j, k + i * 3 + 1 + j) for i in range(6) for j in (0, 1)]
        k += 21
    me = bpy.data.meshes.new('V151 leaves')
    me.from_pydata(np.concatenate(v).tolist(), [], f)
    me.materials.append(mat)
    me.shade_smooth()
    scene.collection.objects.link(bpy.data.objects.new('V151 leaves', me))


def dress(n, scene):
    """目检选定的物体才改；名称来自 scenes/8.blend 与 13.blend。"""
    mat = lambda k: scene.objects[f'Garden.{k:03}'].data.materials[0]
    if 'skin' not in OFF:
        if n in HAIYAN:
            for m in {m for o in scene.objects if o.type == 'MESH' for m in o.data.materials if m and m.get('family') == 'stone'}:
                stone(m, -15.6)
            glaze(mat(57), True, n == 10)
            glaze(mat(53), False, n == 10)
            pane(mat(51))
            clear_water(scene)
            lacquer(mat(52), 'z')
        else:
            for k, along in ((63, 'z'), (66, 'x')):
                lacquer(mat(k), along)
                handled13(mat(k), k == 66)
            for m in {mat(64), bpy.data.materials['Mineral blue']}:
                painted(m)
            for k in (65, 74):
                paving(mat(k))
            for k in (34, 77):
                plaster13(mat(k), -1.65, 2.0)
            for k in (35, 78):
                glaze(mat(k), False)
            plinth13(mat(61))
            ground(mat(3))
            silk13(bpy.data.materials['Silk lantern'])
            for k in ('V14 robe 0', 'V14 robe 1'):
                cloth13(bpy.data.materials[k])
    if 'plants' not in OFF:
        rng = np.random.default_rng(1510 if n in HAIYAN else 1500 + n)
        for m in list(bpy.data.materials):
            if 'lea' in m.name or 'twig' in m.name:
                leafy(m)
        if n in HAIYAN:
            rocks(scene, rng)
            trees10(scene, rng)
        else:
            shrubs13(scene, rng)
            lawn13(scene, rng)
            leaves13(scene, rng)
    if 'sky' not in OFF:
        heavens(scene, n)
    if n == 10:                                  # 全景没有第 11 镜的暖补光，阳光略调暖调强，方向不变
        sun = next(o for o in scene.objects if o.type == 'LIGHT' and o.data.type == 'SUN').data
        sun.energy, sun.color = sun.energy * 1.15, (1, .81, .59)
    if n == 13:                                  # 廊下日影拉开反差，方向不变
        next(o for o in scene.objects if o.type == 'LIGHT' and o.data.type == 'SUN').data.energy *= 1.75
        scene.cycles.sample_clamp_indirect = 4   # 近处虚焦的凳面上有零星火点


def main():
    old = previs.setup
    if 'water' not in OFF:
        def fountains(scene):                    # 第 10 镜原是最早的光滑水管，换成第 11 镜那套石像、兽首与水
            import v140_haiyan
            v140_haiyan.statues(scene)
            return v140_haiyan.water(scene, wide=True)
        previs.fountains = fountains

    def setup(n, scene):
        if n == 13 and 'walk' not in OFF:        # 两位行人改用真人慢走的动作捕捉，袍子随身体重新解算
            import v140_robe
            import v152_walk
            previs.v140_gait = v140_robe.gaits = v152_walk
            os.environ.setdefault('V140_ROBE', 'out/v152/robe')
        updates = old(n, scene)
        assert n in SKY, '只做第 10–13 镜'
        base = previs.still.SHOTS[n][0] if n not in previs.SAMPLE else None
        eye = (previs.place(base, previs.CASES[base, n]['eye']), previs.place(base, previs.CASES[base, n]['aim'])) if base else None
        previs.pose(n, scene, updates, 0 if n == 13 or sys.argv[5] == '--queue' else int(sys.argv[5]), eye)      # 先摆好机位；第 13 镜种草要看镜头，固定用首帧，分段渲才一致
        scene.render.resolution_x, scene.render.resolution_y = 1920, 1080
        bpy.context.view_layer.update()
        dress(n, scene)
        for o in scene.objects:
            if o.type == 'LIGHT':
                print('LIGHT', o.name, o.data.type, round(o.data.energy, 2), [round(c, 2) for c in o.data.color], [round(math.degrees(a)) for a in o.rotation_euler], o.hide_render, flush=True)
        print('VIEW', scene.view_settings.look, round(scene.view_settings.exposure, 2), flush=True)
        return [*updates, tick, *([(breeze if n in HAIYAN else breeze13)(scene)] if 'plants' not in OFF else [])]
    previs.setup = setup
    previs.main()


if __name__ == '__main__':
    main()
