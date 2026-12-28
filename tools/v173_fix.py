"""V17.3：第 15 镜书屋案头那卷换成第 16 镜特写里的同一件《兰亭序》（原来还是旧的自拟诗）；第 19 镜的船补尾流和桨花。套在 v172_fix 外，用法相同；V173_OFF=scroll,boat 可逐项关闭。
手卷的绫边、卷轴、镇尺照 film16_17/ink/desk.py 与 lanting.py 的毫米尺寸，正文 28 行全部展开（特写只见开头几行，两镜不冲突）。
整件放大 1.5 倍：这间书屋的书、砚、笔筒都比实物大约五成，按实长放会显得太小。展卷方式、镇尺和陈设为示意，不是历史陈列。
图像由使用者自备，不随源码分发，来源见 lanting.py。备料（要 NumPy、Pillow）：python tools/v173_fix.py scroll LantingXu.jpg 神龍蘭亭序全.JPG   写到 out/v173/scroll.png"""
import math, os, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import numpy as np

OFF = os.environ.get('V173_OFF', '').split(',')
SCALE = float(os.environ.get('V173_SCALE', 1.5))   # 手卷大小，1 为原件实长
SPOT, TURN = (.035, .02), .02                    # 手卷中心在案上的位置（米）、斜放的角度（弧度）
EYE = dict(eye=(2.12, -1.78, 1.74), aim=(-1.40, .60, 1.10), focus=(.1, -.05, .98))      # 机位抬高、靠近一点，看得见纸面；原来几乎贴着桌面平视
TOP = .9655                                      # 案面高
L, R, D, U = -600, 300, -109, 169                # 纸面，毫米；坐标与 lanting.py 同，“永和九年”一行在 60
SHADE = float(os.environ.get('V173_SHADE', .5))
INK = float(os.environ.get('V173_INK', 2.2))         # 墨、印比照原图提浓的指数，1 为原样
SHEET = Path('out/v173/scroll.png')


def prepare(main, full, fine=3):
    """正文图右接全卷图里的前隔水，调色同 lanting.py；fine 为每毫米像素，全景里再细只会闪。"""
    from PIL import Image, ImageFilter
    Image.MAX_IMAGE_PIXELS = None
    high, first, at, join = 245., 4005, 60., 24181
    a, b = Image.open(main).convert('RGB'), Image.open(full).convert('RGB')
    k = a.height / high
    b = b.crop((join, 0, min(b.width, join + int(330 * k * b.height / a.height)), b.height))
    b = b.resize((round(b.width * a.height / b.height), a.height), Image.Resampling.LANCZOS)
    a, b = ((np.asarray(x, 'f') / 255) ** 2.2 for x in (a, b))
    gain = .47 / np.median(a[:, 600:3900], (0, 1)).mean()
    left = first - round((at - L) * k)
    assert left >= 0
    strip = np.concatenate((a * gain * np.array((1.06, 1., .90)), b * gain * .82), 1)[:, left:left + round((R - L) * k)]
    core = Image.fromarray((np.clip(strip, 0, 1) ** (1 / 2.2) * 255 + .5).astype('u1')).resize(((R - L) * fine, round(high * fine)), Image.Resampling.LANCZOS)
    x, soft = (np.asarray(q, 'f') / 255 + 1e-3 for q in (core, core.filter(ImageFilter.MedianFilter(31)).filter(ImageFilter.GaussianBlur(12))))
    core = Image.fromarray((np.clip(soft * np.minimum(x / soft, 1.05) ** INK, 0, 1) * 255 + .5).astype('u1'))      # 远看时细笔画和纸混成一片，墨和朱印按底色的比值提浓
    page = Image.new('RGB', ((R - L) * fine, (U - D) * fine), tuple(round(255 * c ** (1 / 2.2)) for c in (.66, .585, .455)))
    page.paste(core, (0, (page.height - core.height) // 2))
    SHEET.parent.mkdir(parents=True, exist_ok=True)
    page.save(SHEET)
    print(SHEET, page.size)


def scroll(scene):
    import bpy
    import v170_look as look
    for k in ('Plane', 'Cube.457', 'Cube.458', *(f'Cylinder.{i:03}' for i in range(4, 8))):      # 旧诗纸、黄绢垫、两头卷轴
        scene.objects[k].hide_render = scene.objects[k].hide_viewport = True

    def skin(name, color, rough, sheen=0., bump=None):
        m = bpy.data.materials.new('V173 ' + name)
        m.use_nodes = True
        t, bs = m.node_tree, m.node_tree.nodes['Principled BSDF']
        bs.inputs['Base Color'].default_value, bs.inputs['Roughness'].default_value, bs.inputs['Sheen Weight'].default_value = (*color, 1), rough, sheen
        if bump:                                 # 粗细两层起伏；织纹本身不足一个像素，不做
            n, b = t.nodes.new('ShaderNodeTexNoise'), t.nodes.new('ShaderNodeBump')
            n.inputs['Scale'].default_value, b.inputs['Distance'].default_value = bump
            t.links.new(n.outputs[0], b.inputs['Height'])
            t.links.new(b.outputs[0], bs.inputs['Normal'])
        return m
    xuan = skin('lanting', (1, 1, 1), .85, 0, (60, .0006))
    im = xuan.node_tree.nodes.new('ShaderNodeTexImage')
    im.image, im.interpolation, im.extension = bpy.data.images.load(str(SHEET.absolute())), 'Cubic', 'EXTEND'
    xuan.node_tree.nodes['Principled BSDF'].inputs['Specular IOR Level'].default_value = .08      # 日光斜扫，反光会在字上蒙一层白
    dim = xuan.node_tree.nodes.new('ShaderNodeMix')      # 案面正对窗里的日光，纸色照原图会晒白，墨和印都淡；压暗，与特写里的纸同深浅
    dim.data_type, dim.blend_type, dim.inputs[0].default_value = 'RGBA', 'MULTIPLY', 1
    dim.inputs[7].default_value = (*(SHADE * c for c in (1., .95, .86)), 1)
    xuan.node_tree.links.new(im.outputs[0], dim.inputs[6])
    xuan.node_tree.links.new(dim.outputs[2], xuan.node_tree.nodes['Principled BSDF'].inputs['Base Color'])
    roll, end = skin('roll', (.60, .48, .31), .74, 0, (90, .0008)), skin('layers', (.45, .34, .19), .8)
    silk, steel, wood = skin('mat', (.20, .095, .034), .75, .3, (220, .0006)), skin('teal silk', (.045, .088, .083), .62, .3), skin('rod', (.050, .014, .006), .32)
    jade = skin('jade', (.085, .145, .125), .24)
    jade.node_tree.nodes['Principled BSDF'].inputs['Subsurface Weight'].default_value = .2
    jade.node_tree.nodes['Principled BSDF'].inputs['Subsurface Scale'].default_value = .004

    c, s, k = math.cos(TURN), math.sin(TURN), SCALE / 1000
    put = lambda v: np.column_stack(((v[:, 0] * c - v[:, 1] * s) * k + SPOT[0], (v[:, 0] * s + v[:, 1] * c) * k + SPOT[1], v[:, 2] * k + TOP))
    made = []

    def mesh(name, v, f, m, uv=None, smooth=False, round_=0.):
        d = bpy.data.meshes.new('V173 ' + name)
        d.from_pydata(put(np.asarray(v, float) - ((L + R) / 2, 30, 0)).tolist(), [], [tuple(int(i) for i in q) for q in f])
        d.materials.append(m)
        if uv is not None:
            d.uv_layers.new(name='UVMap').data.foreach_set('uv', np.asarray(uv)[[i for q in f for i in q]].ravel())
        d.polygons.foreach_set('use_smooth', [smooth] * len(d.polygons))
        o = bpy.data.objects.new('V173 ' + name, d)
        scene.collection.objects.link(o)
        if round_:
            b = o.modifiers.new('round', 'BEVEL')
            b.width, b.segments = round_ * k, 3
        made.append(o)

    def box(name, at, size, m, round_, turn=0.):
        q = np.array([(x, y, z) for x in (-.5, .5) for y in (-.5, .5) for z in (-.5, .5)]) * size
        q = np.column_stack((q[:, 0] * math.cos(turn) - q[:, 1] * math.sin(turn), q[:, 0] * math.sin(turn) + q[:, 1] * math.cos(turn), q[:, 2])) + at
        mesh(name, q, [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)], m, round_=round_)

    def turned(name, x, y, z, rows, m):
        n = 64
        a = np.arange(n) * math.tau / n
        v = np.concatenate([np.column_stack((x + r * np.cos(a), np.full(n, y + d), z + r * np.sin(a))) for d, r in rows])
        f = [(i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j) for i in range(len(rows) - 1) for j in range(n)]
        mesh(name, v, [*f, tuple(range(n)), tuple(range(len(v) - 1, len(v) - n - 1, -1))], m, smooth=True, round_=0)

    middle, wide = (L + R) / 2, R - L
    box('mat', (middle, 30, 1.), (wide + 60, 325, 2.), silk, .6)
    X, Y = np.meshgrid(np.linspace(L, R, 180), np.linspace(D, U, 60), indexing='ij')
    x, y = X.ravel(), Y.ravel()
    lift = 1.1 * np.exp(-((x - 60) / 26) ** 2) * np.clip((y - 30) / 139, -1, 1) ** 2 + .7 * np.sin(x * .031 + 1) * np.sin(y * .022) + .7      # 展平后留一点起伏
    i, j = (q.ravel() for q in np.meshgrid(np.arange(179), np.arange(59), indexing='ij'))
    quad = np.stack((i * 60 + j, (i + 1) * 60 + j, (i + 1) * 60 + j + 1, i * 60 + j + 1), 1)
    mesh('paper', np.column_stack((x, y, 2.6 + lift)), quad, xuan, np.column_stack(((x - L) / (R - L), (y - D) / (U - D))), True)
    for w in (-1, 1):
        box('edge', (middle, 30 + w * 149.6, 2.8), (wide + 9, 15, .6), steel, .2)
    for w, rad in ((-1, 21.), (1, 19.8)):      # 左边卷着后面的题跋，右边卷着引首
        at = middle + w * (wide / 2 - 7), 30., rad + 3.2
        turned('rod', *at, [(-174, 6), (-172, 9.7), (-168, 10.4), (168, 10.4), (172, 9.7), (174, 6)], wood)
        turned('roll', *at, [(-154.2, rad - .5), (-153.8, rad), (153.8, rad), (154.2, rad - .5)], roll)
        for e in (-1, 1):
            turned('collar', at[0], 30 + e * 146.5, at[2], [(-7.6, rad + .25), (7.6, rad + .25)], steel)
            turned('layers', at[0], 30 + e * 154.4, at[2], [(-.3, rad - .8), (.3, rad - .8)], end)
    box('weight', (113, 34, 9.8), (19, 168, 11), jade, 2.6, -.10)
    box('weight ridge', (113, 34, 15.5), (11, 158, 1.4), jade, .7, -.10)
    print('SCROLL', '兰亭', '比例', SCALE, len(made), flush=True)


def main():
    if sys.argv[1] == 'scroll':
        return prepare(*sys.argv[2:4])
    n = int(sys.argv[4])
    import v170_look as look, v172_fix
    if n == 15 and 'scroll' not in OFF:
        dress = look.dress

        def more(k, scene):
            r = dress(k, scene)
            scroll(scene)
            return r
        look.dress = more
    if n == 15 and 'eye' not in OFF:
        import v140_test as still
        still.SHOTS[15][1].update({k: still.b(*v) for k, v in EYE.items()})
    if n == 19 and 'boat' not in OFF:
        v172_fix.CRUISE[19] = None, .5
    v172_fix.main()


if __name__ == '__main__':
    main()
