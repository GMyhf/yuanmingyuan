"""V17.9：第 15 镜窗外的湖有倒影和波纹、案头毛笔换笔头；第 20、21 镜灯下红漆不再像霓虹，两人灯亮前看得见；第 12 镜池面去掉补光灯的倒影；第 19 镜落日投在水面的柱影化开；第 22 镜远岸补树、尾流打散；第 23 镜远处枯枝长回叶子、墙顶不再发白；第 1、2、3、24 镜石面不再有竖条。
套在 v178_fix 外，用法相同；V179_OFF=lake,brush,lamp,dusk,glare,glitter,horizon,glint,grove,streak 可逐项关闭。灯色、灯光强弱均为艺术处理。"""
import math, os, sys
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).resolve().parent))

OFF = os.environ.get('V179_OFF', '').split(',')


def fade(mat, sat, value):
    """底色末端收饱和度、明度。"""
    t = mat.node_tree
    bs = next((k for k in t.nodes if k.type == 'BSDF_PRINCIPLED'), None)
    if not bs:
        return
    into = bs.inputs['Base Color']
    h = t.nodes.new('ShaderNodeHueSaturation')
    h.inputs['Saturation'].default_value, h.inputs['Value'].default_value = sat, value
    if into.is_linked:
        t.links.new(into.links[0].from_socket, h.inputs['Color'])
    else:
        h.inputs['Color'].default_value = into.default_value
    t.links.new(h.outputs[0], into)


# ---- 第 15 镜
def lake(scene):
    """窗外的湖原是一块自己发光的薄荷绿平板，照不出对岸。改成深色湖水：水面按菲涅耳映出树和天，风吹过的地方起细波，静处留倒影。"""
    import bpy
    from v150_real import Skin, tick
    s = Skin(bpy.data.materials['Lake'])
    t = s.clock()
    s.bs.inputs['Emission Strength'].default_value = 0
    for k in list(s.bs.inputs['Normal'].links):
        s.t.links.remove(k)
    gust = s.span(s.noise((.10, .26, 1), 3), .42, .62, .22, 1)             # 顺岸拉长的风纹
    s.bump(s.math('MULTIPLY', s.swirl((2.6, 1.7, 1), t, .55, 3, 0), gust), .030)
    s.bump(s.math('MULTIPLY', s.swirl((9., 7., 1), t, .9, 2, 0), gust), .006)
    normal = s.bs.inputs['Normal'].links[0].from_socket
    fres, gloss, deep, mix = (s.node(k) for k in ('Fresnel', 'BsdfGlossy', 'BsdfDiffuse', 'MixShader'))
    fres.inputs['IOR'].default_value, gloss.inputs['Roughness'].default_value = 1.333, .05
    gloss.inputs['Color'].default_value = (.60, .63, .62, 1)              # 镜头直见的天压暗过，水里的天也跟着压
    deep.inputs['Color'].default_value = (.020, .044, .034, 1)
    for n in (fres, gloss, deep):
        s.put(n.inputs['Normal'], normal)
    for i, x in enumerate((fres.outputs[0], deep.outputs[0], gloss.outputs[0])):
        s.put(mix.inputs[i], x)
    s.put(next(n for n in s.t.nodes if n.type == 'OUTPUT_MATERIAL').inputs['Surface'], mix.outputs[0])
    print('LAKE', flush=True)
    return tick


def shore(scene):
    """对岸一排树全是同样的小圆球，逆光下叶面反光成一粒粒白点。叶子去掉高光；水边错落插进几棵柳，树冠有高有低。"""
    import bpy, v160_willow
    for m in bpy.data.materials:
        if m.name.startswith('Shore leaves') and m.node_tree:
            bs = m.node_tree.nodes['Principled BSDF']
            bs.inputs['Specular IOR Level'].default_value, bs.inputs['Emission Strength'].default_value, bs.inputs['Roughness'].default_value = .08, .04, .9
            bs.inputs['Base Color'].default_value = (*(1.35 * c for c in bs.inputs['Base Color'].default_value[:3]), 1)
    a = np.array([o.matrix_world.translation[:] for o in scene.objects if o.name.startswith('Alder')])
    rng, pool, n = np.random.default_rng(1790), v160_willow.kinds(bpy, 4, tint=(.034, .056, .020)), 0        # 逆光，叶色压深才不发白
    for y in np.arange(-5.5, 20, 2.3):
        row = a[abs(a[:, 1] - y) < 1.1]
        if not len(row) or rng.random() < .38:
            continue
        x = np.quantile(row[:, 0], .97) + rng.uniform(-.9, .7)
        me, tall = pool[int(rng.integers(4))]
        k = rng.uniform(1.7, 3.3) / tall
        o = bpy.data.objects.new('V179 willow', me)
        o.location, o.scale, o.rotation_euler[2] = (x, y + rng.uniform(-.7, .7), .16), (k * rng.uniform(.8, 1.05), k * rng.uniform(.8, 1.05), k), rng.uniform(0, math.tau)
        scene.collection.objects.link(o)
        n += 1
    print('SHORE', n, flush=True)


def brush(scene):
    """笔筒里的毛笔原来是一根杆顶着尖角圆锥，像箭。笔头改成有肚、收锋的毛锥，根部加一圈笔斗，锋尖略弯、各支不同。"""
    import bpy
    rng = np.random.default_rng(1791)
    tuft = ((.30, .20, .12), (.055, .035, .022), (.42, .36, .27), (.10, .055, .028), (.36, .29, .20), (.045, .032, .024), (.22, .13, .07))
    horn = bpy.data.materials.new('V179 horn')
    horn.use_nodes = True
    b = horn.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value, b.inputs['Roughness'].default_value = (.022, .015, .011, 1), .32
    rows = sorted((o for o in scene.objects if o.name.startswith('Review tapered brush hair')), key=lambda o: o.name)
    for i, o in enumerate(rows):
        v = np.array([q.co[:] for q in o.data.vertices])
        lo, hi = v[:, 2].min(), v[:, 2].max()
        wide = [np.hypot(*(v[abs(v[:, 2] - z) < .004, :2] - v[:, :2].mean(0)).T).max() for z in (lo, hi)]
        up = 1 if wide[0] >= wide[1] else -1     # 笔锋朝哪头
        base, reach = (lo if up > 0 else hi), (hi - lo) * rng.uniform(1.05, 1.35)
        side = rng.uniform(0, math.tau)
        verts, faces, slot = [], [], []
        SEG = 28

        def ring(r, z, off=0.):
            for a in np.arange(SEG) * math.tau / SEG:
                rough = 1 + .05 * math.sin(a * 9 + i) + .03 * math.sin(a * 17)
                verts.append((r * rough * math.cos(a) + off * math.cos(side), r * rough * math.sin(a) + off * math.sin(side), base + up * z))

        def lathe(profile, k):
            first = len(verts)
            for j, p in enumerate(profile):
                ring(*p)
                if j:
                    for q in range(SEG):
                        c, d = first + (j - 1) * SEG + q, first + (j - 1) * SEG + (q + 1) % SEG
                        faces.append((c, d, d + SEG, c + SEG))
                        slot.append(k)
        lathe([(.0061, -.010), (.0068, -.008), (.0070, .004), (.0062, .006), (.0050, .0062)], 1)
        u = np.linspace(0, 1, 22)
        body = .0050 + .0016 * np.sin(np.clip(u / .55, 0, 1) * math.pi * .72)
        r = body * np.clip(1 - np.clip((u - .30) / .70, 0, 1) ** 1.55, .03, 1)
        lathe([(float(a), .0055 + reach * float(b), .0045 * float(b) ** 3) for a, b in zip(r, u)], 0)
        me = bpy.data.meshes.new('V179 brush tip')
        me.from_pydata(verts, [], faces)
        m = bpy.data.materials.new('V179 hair')
        m.use_nodes = True
        t = m.node_tree
        bs = t.nodes['Principled BSDF']
        co, sep, ramp, wave = (t.nodes.new('ShaderNode' + k) for k in ('TexCoord', 'SeparateXYZ', 'ValToRGB', 'TexNoise'))
        c = np.array(tuft[i % len(tuft)])
        e = ramp.color_ramp.elements
        e[0].position, e[0].color = .35, (*c, 1)
        e[1].position, e[1].color = .85, (*(c * .30), 1)                  # 锋尖留着没洗净的墨色
        t.links.new(co.outputs['Generated'], sep.inputs[0])
        if up > 0:
            t.links.new(sep.outputs[2], ramp.inputs[0])
        else:
            flip = t.nodes.new('ShaderNodeMath')
            flip.operation, flip.inputs[0].default_value = 'SUBTRACT', 1
            t.links.new(sep.outputs[2], flip.inputs[1])
            t.links.new(flip.outputs[0], ramp.inputs[0])
        t.links.new(ramp.outputs[0], bs.inputs['Base Color'])
        bs.inputs['Roughness'].default_value, bs.inputs['Specular IOR Level'].default_value = .72, .25
        me.materials.append(m)
        me.materials.append(horn)
        me.polygons.foreach_set('material_index', np.array(slot, 'i4'))
        me.shade_smooth()
        o.data = me
    print('BRUSH', len(rows), flush=True)


# ---- 第 20 镜
def pavilion(scene):
    """亭灯原是一个平白的椭圆：正中亮、边缘收暗转橙。亭柱、额枋的朱漆收一点饱和，灯下才有明暗。"""
    import bpy
    for m in bpy.data.materials:
        if m.users and m.node_tree and m.get('family') == 'wood':
            fade(m, .74, .86)
    n = 0
    for o in scene.objects:
        if not o.name.startswith('V14 pavilion lantern'):
            continue
        t = o.data.materials[0].node_tree
        bs = t.nodes['Principled BSDF']
        face, ramp = t.nodes.new('ShaderNodeLayerWeight'), t.nodes.new('ShaderNodeValToRGB')
        face.inputs[0].default_value = .5
        e = ramp.color_ramp.elements
        e[0].position, e[0].color = .05, (.21, .098, .028, 1)
        e[1].position, e[1].color = .92, (.034, .0075, .0012, 1)
        mid = e.new(.55)
        mid.color = (.12, .042, .009, 1)
        t.links.new(face.outputs['Facing'], ramp.inputs[0])
        t.links.new(ramp.outputs[0], bs.inputs['Emission Color'])
        n += 1
    print('PAVILION', n, flush=True)


# ---- 第 21 镜
def corridor(scene):
    """灯色少一分黄、近柱朱漆收饱和；两人灯亮前全黑，补一点廊外的暮色，只照人；灯照在人背上的减到六成，蓝袍才不被暖光洗成灰白。"""
    import bpy
    from v140_previs import smooth
    from v177_fix import only
    for o in scene.objects:
        if o.type == 'LIGHT' and o.name.startswith('V14 lantern'):
            o.data.color = (1, .58, .28)
        elif o.type == 'LIGHT' and o.name.startswith('V177 back'):
            o.data.color = (1, .60, .32)
    red = {m for o in scene.objects if o.type == 'MESH' for m in o.data.materials if m and m.node_tree and (m.name.split('.')[0] == 'Vermilion' or m.get('family') == 'wood')}
    for m in red:
        fade(m, .74, .82)
    people = [q for o in scene.objects if o.get('actor_root') for q in o.children_recursive if q.type in ('MESH', 'CURVE', 'CURVES')]
    data = bpy.data.lights.new('V179 dusk', 'AREA')
    data.shape, data.size, data.color = 'DISK', 3.2, (.60, .68, 1)
    o = bpy.data.objects.new('V179 dusk', data)
    from mathutils import Vector
    here = Vector(DUSK['at'])
    o.location, o.rotation_mode = here, 'QUATERNION'
    o.rotation_quaternion = (Vector(DUSK['to']) - here).to_track_quat('-Z', 'Y')
    o.visible_glossy = o.visible_camera = o.visible_volume_scatter = False
    scene.collection.objects.link(o)
    only(o, people)
    print('CORRIDOR', [m.name for m in red], len(people), flush=True)

    def light(t):
        data.energy = DUSK['power'] * (1 - .15 * smooth(1.2, 3.2, t))
    return light


DUSK = dict(at=(-14., 4.2, 2.2), to=(-20.5, 0, .4), power=float(os.environ.get('V179_DUSK', 38)))


# ---- 第 12 镜
def glare(scene):
    """池面漂着的“碎纸”是镜头外那块补光板的倒影：它只该照亮水花，不该映在水里。"""
    for o in scene.objects:
        if o.type == 'LIGHT' and o.name.startswith('V14 rim'):
            o.visible_glossy = False
            print('GLARE', o.name, flush=True)


# ---- 第 19 镜
def glitter(scene):
    """岛下水面几块方方的亮斑像亮着灯的窗，静止不动：那是落日穿过亭柱投到水面的反光，柱影边缘太利。水面单独用一盏同方向、日轮放大、减弱的太阳，柱影化开成一片暖光；再加一层横着的细浪。"""
    import bpy
    from v150_real import Skin, tick
    from v177_fix import only
    pools = [o for o in scene.objects if o.type == 'MESH' and not o.hide_render and any(m and m.get('family') == 'water' for m in o.data.materials)]
    for m in {m for o in pools for m in o.data.materials if m and m.node_tree and m.get('family') == 'water'}:
        s = Skin(m)
        t = s.clock()
        gust = s.span(s.noise((.035, .10, 1), 3), .38, .62, .25, 1)
        s.bump(s.math('MULTIPLY', s.swirl((1.5, .42, 1), t, .34, 3, 0), gust), GLITTER[0])
        s.bump(s.math('MULTIPLY', s.swirl((5.2, 1.7, 1), t, .5, 2, 0), gust), GLITTER[1])
        print('GLITTER', m.name, flush=True)
    sun = next(o for o in scene.objects if o.type == 'LIGHT' and o.data.type == 'SUN')
    soft = sun.copy()
    soft.data, soft.name = sun.data.copy(), 'V179 water sun'
    soft.data.energy, soft.data.angle = sun.data.energy * GLITTER[2], GLITTER[3]
    scene.collection.objects.link(soft)
    only(soft, pools)
    only(sun, pools, exclude=True)
    return tick


GLITTER = tuple(float(x) for x in os.environ.get('V179_GLITTER', '.030,.006,.11,.16').split(','))


# ---- 第 1、2、3、24 镜
def streak(scene):
    """石台、池壁上一道道竖条像木板：石料贴图按物体自己的朝向选投影面，坐标却取世界坐标，横放、斜放的石件就选错了面，纹理被拉成竖条。
    把朝向并进网格，两边对上。水痕噪声竖着拉长七倍，用在一米来高的石台上也像木纹，平砌的条石和池壁改成斑驳，雕件只收短。"""
    import bpy
    from mathutils import Matrix
    n = turned = 0
    for m in bpy.data.materials:
        if not m.name.startswith('Ruin limestone') or not m.node_tree:
            continue
        block = m.name[15:16] != '0'
        for q in m.node_tree.nodes:
            if q.type == 'VECT_MATH' and any(abs(i.default_value[2] - .145) < 1e-4 for i in q.inputs if i.type == 'VECTOR'):
                i = next(i for i in q.inputs if i.type == 'VECTOR' and abs(i.default_value[2] - .145) < 1e-4)
                i.default_value = (.62, .62, .50) if block else (.85, .85, .24)
                n += 1
    bpy.context.view_layer.update()
    for o in list(scene.objects):
        if o.type != 'MESH' or o.hide_render or not any(m and m.name.startswith('Ruin limestone') for m in o.data.materials):
            continue
        w = o.matrix_world.copy()
        if max(abs(w[i][j]) for i in range(3) for j in range(3) if i != j) < 1e-3 * max(o.scale):
            continue
        o.data = o.data.copy()
        o.data.transform(w)
        o.parent, o.matrix_world = None, Matrix()
        turned += 1
    print('STREAK', n, '转正', turned, flush=True)
    assert n


# ---- 第 22 镜
def horizon(scene):
    """右半边远岸只有一条光秃的直线：沿岸补疏密相间的柳和矮丛；左边缘露出的一小片亮滩收掉。"""
    import bpy, v160_willow
    from mathutils import Vector
    bpy.context.view_layer.update()
    r, c = scene.render, scene.camera
    hi = round((1 - r.border_max_y) * 1080 + .03 * 1080) if r.use_border else 207
    fr, eye = [c.matrix_world @ v for v in c.data.view_frame(scene=scene)], c.matrix_world.translation.copy()
    dg, rng = bpy.context.evaluated_depsgraph_get(), np.random.default_rng(1792)

    def shoot(x, y):
        """成片坐标（1920×804）处的地面：(位置, 物体)。"""
        way = (fr[3].lerp(fr[0], x / 1920).lerp(fr[2].lerp(fr[1], x / 1920), (y + hi) / 1080) - eye).normalized()
        at = eye.copy()
        for _ in range(6):
            ok, hit, _, _, o, _ = scene.ray_cast(dg, at, way)
            if not ok:
                return None
            f = o.data.materials[0].get('family') if o.type == 'MESH' and o.data.materials and o.data.materials[0] else None
            if f == 'ground':
                return hit, o
            if f == 'water':
                return None
            at = hit + way * .05
    shoal = shoot(8, 288)
    if shoal and (shoal[0] - eye).length < 200:
        import v141_fanghu
        o, w = shoal[1], np.array(shoal[1].matrix_world)
        v = np.empty(len(o.data.vertices) * 3, 'f')
        o.data.vertices.foreach_get('co', v)
        v = v.reshape(-1, 3) @ w[:3, :3].T + w[:3, 3]
        gone = np.hypot(*(v[:, :2] - np.array(shoal[0])[:2]).T) < 45
        print('SHOAL', o.name, int(gone.sum()), '/', len(v), flush=True)
        o.data = o.data.copy()
        v141_fanghu.cut(o, gone)
    pool, n = v160_willow.kinds(bpy, 4), 0
    for left, right, tallest in ((948, 1075, 9), (1330, 1590, 13), (1745, 1995, 10)):       # 三片林子，疏密、高矮、远近都错开，中间留水天相接的空当
        x = float(left)
        while x < right:
            x += rng.uniform(6, 30)
            hit = next((h for y in range(214, 246, 3) if (h := shoot(x, y)) and (h[0] - eye).length > 180), None)
            if not hit:
                continue
            hump = math.sin(math.pi * np.clip((x - left) / (right - left), .06, .94)) ** .6
            me, tall = pool[int(rng.integers(4))]
            high = tallest * hump * float(np.clip(math.exp(rng.normal(-.15, .34)), .45, 1.35))
            if high < 4.4:                       # 再小就成了豆粒
                continue
            k = high / tall
            o = bpy.data.objects.new('V179 willow', me)
            back = (hit[0] - eye).normalized() * rng.uniform(0, 45)
            o.location, o.scale, o.rotation_euler[2] = hit[0] + Vector((back.x, back.y, -.15)), (k * rng.uniform(.85, 1.2), k * rng.uniform(.85, 1.2), k), rng.uniform(0, math.tau)
            scene.collection.objects.link(o)
            n += 1
    print('HORIZON', n, flush=True)


def glint(scene):
    """尾流打弯后，船尾有一道细浪正好把月光直射进镜头，成了一粒跟着船走的白点。月亮不照水面；水的明暗本来就来自天光的倒影。"""
    from v177_fix import only
    pools = [o for o in scene.objects if o.type == 'MESH' and not o.hide_render and any(m and m.get('family') == 'water' for m in o.data.materials)]
    moon = next(o for o in scene.objects if o.type == 'LIGHT' and o.data.type == 'SUN')
    only(moon, pools, exclude=True)
    print('GLINT', moon.name, len(pools), 'V172 wake' in {o.name for o in pools}, flush=True)


# ---- 第 23 镜
def grove(scene):
    """远处三万多棵阔叶树用的是简化件，叶子只剩六分之一，盛夏的园子看着满是枯枝；换回同一棵树的中景件。殿后那道墙的黄瓦压顶映着天光像灯管，压暗。"""
    full = next(o.data for o in scene.objects if o.type == 'MESH' and o.name == 'V1331 broad_mid')
    n = 0
    for o in scene.objects:
        if o.type == 'MESH' and o.name.startswith('V1331 broad_far'):
            assert abs(o.data.vertices[0].co.length) < 20
            o.data = full
            n += 1
    cap = scene.objects['Garden.568']
    a = cap.data.color_attributes['Tint']
    a.data.foreach_set('color', np.tile(np.array((.085, .075, .045, 1), 'f'), len(a.data)))
    for m in cap.data.materials:
        bs = m.node_tree.nodes['Principled BSDF']
        for k in list(bs.inputs['Roughness'].links):
            m.node_tree.links.remove(k)
        bs.inputs['Roughness'].default_value, bs.inputs['Specular IOR Level'].default_value = .85, .15
        for k in list(bs.inputs['Coat Weight'].links):
            m.node_tree.links.remove(k)
        bs.inputs['Coat Weight'].default_value = 0
    print('GROVE', n, flush=True)


ACTS = {1: (('streak', streak),), 2: (('streak', streak),), 3: (('streak', streak),), 24: (('streak', streak),), 12: (('glare', glare),), 19: (('glitter', glitter),), 22: (('horizon', horizon), ('glint', glint)), 23: (('grove', grove),),
        15: (('lake', lake), ('lake', shore), ('brush', brush)), 20: (('lamp', pavilion),), 21: (('dusk', corridor),)}


def main():
    n = int(sys.argv[4])
    import v140_previs as previs, v178_fix
    if n == 20 and 'lamp' not in OFF:
        import v176_fix
        v176_fix.LAMP.update(color=(1, .46, .18), power=v176_fix.LAMP['power'] * float(os.environ.get('V179_LAMP', .24)))
    if n == 22 and 'horizon' not in OFF:
        import v172_fix
        v172_fix.BENT.add(22)
    if n == 21 and 'dusk' not in OFF:
        import v177_fix
        v177_fix.BACK *= .6
    run = previs.main

    def go():                                    # v178_fix 会先把自己的一层套进来，这里再套在最外面
        old = previs.setup

        def setup(k, scene):
            updates = old(k, scene)
            more = [act(scene) for key, act in ACTS.get(k, ()) if key not in OFF]
            return [*updates, *(u for u in more if u)]
        previs.setup = setup
        run()
    previs.main = go
    v178_fix.main()


if __name__ == '__main__':
    main()
