"""V17.1：修 V17.0 发布说明列出的不足。第 4 镜对岸坡面长草，第 5 镜的桨压旧并湿水，第 7–9 镜大水法减雾改晴，第 11 镜水丝放慢断续、补鸡首颈羽的破洞；第 19、22 镜船速按划桨的劲放慢，第 19 镜荷丛让出水道。
用法同 v170_look：python v171_fix.py <输出目录> <宽> <采样> <镜> <帧号...|--queue>；V171_OFF=shore,oar,haze,water,bib,pace,lane 可逐项关闭
第 7–9 镜帧号沿用 film9 时间线（108–335）。草种、油色、天色均为艺术处理，**待核**。"""
import math, os, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import numpy as np

OFF = os.environ.get('V171_OFF', '').split(',')
HAZE = tuple(float(x) for x in os.environ.get('V171_HAZE', '.30,.74,.94,1.24,.25').split(','))      # 雾留几成；镜头所见天色的红、绿、蓝；曝光加几档
PACE = {19: .34, 22: .36}                    # m/s。推桨时叶心相对船后移平均 .58、最快 1.26，约 2.8 秒一桨：原来 .85、.95 时桨叶七八成时间被船拖着往前，等于没划；现在每桨前进约一米


# ---- 第 4 镜
def shore(scene):
    """对岸是光坡：低角度的晨光在坡面上打出一层白，又没有一根草。去掉那层反光，坡上铺高低草丛，水边一带长芦苇似的高草。"""
    import bpy
    from mathutils import Vector
    import v150_real as real
    from v150_real import Skin
    for m in {o.data.materials[0] for o in scene.objects if o.type == 'MESH' and o.data.materials and o.data.materials[0] and o.data.materials[0].get('family') == 'ground'}:
        s = Skin(m)
        s.bs.inputs['Specular IOR Level'].default_value = 0
        s.color = s.mix(1, s.color, s.mix(s.span(s.noise((.05, .05, .05), 5, .6), .38, .62), (.52, .60, .46), (.92, .94, .70)), 'MULTIPLY')
    rim = scene.objects['Garden.005']            # 岸脚一圈薄片，底色发蓝，远看是一道蓝边：改成湿泥
    mud = Skin(rim.data.materials[0])
    print('RIM', rim.data.materials[0].name, rim.data.materials[0].get('family'), flush=True)
    mud.color = mud.mix(mud.span(mud.noise((.6, .6, .6), 5, .6), .36, .64), (.030, .028, .018), (.060, .058, .034))
    mud.rough(.8)
    rng = np.random.default_rng(1741)
    grass = [r for r in real.asset('grass_medium_01', '01_(mid|large)_._LOD1')]
    bush = real.asset('searsia_burchellii', 'LOD0')
    hide = [o for o in scene.objects if o.name.startswith(('V160 willow', 'V170', 'V140')) and not o.hide_viewport]
    for o in hide:
        o.hide_viewport = True
    bpy.context.view_layer.update()
    dg, n, k = bpy.context.evaluated_depsgraph_get(), 0, 0
    for x, y, pick, big, turn, tone in rng.uniform((235, -70, 0, 0, 0, 0), (345, 150, 1, 1, 1, 1), (26000, 6)):
        ok, at, _n, _i, o, _m = scene.ray_cast(dg, Vector((x, y, 60)), Vector((0, 0, -1)))
        if not ok or o != rim and o.data.materials[0].get('family') != 'ground' or at.z < -1.25:
            continue
        bank = at.z < .3                         # 水面在 -1.1
        patch = math.sin(x * .13 + 2 * math.sin(y * .07)) + math.sin(y * .19 + 1.3)      # 成片疏密
        if not bank and tone > .50 + .22 * patch:
            continue
        if pick < (.06 if bank else .022):
            row = bush[int(turn * 997) % len(bush)]
            real.plant(scene, row, at - Vector((0, 0, .1)), (.8 + 1.5 * big) / float(row[2][2] - row[1][2]), turn * math.tau, 'V171 bush')
            k += 1
        else:
            row = grass[int(pick * 9973) % len(grass)]
            tall = (.9 + .9 * big) if bank else (.45 + .55 * big)
            real.plant(scene, row, at - Vector((0, 0, .05)), tall / float(row[2][2] - row[1][2]), turn * math.tau, 'V171 grass')
            n += 1
    for o in hide:
        o.hide_viewport = False
    print('SHORE', '草', n, '灌木', k, flush=True)


# ---- 第 5 镜
def oar(scene):
    """桨和船身同一套桐油旧木：再压深一档，入水的一截湿而亮，握柄处磨亮。"""
    from v150_real import Skin
    for m in {m for o in scene.objects if o.name.startswith('V160 oar') for m in o.data.materials if m}:
        s = Skin(m)
        rest = s.node('Attribute', attribute_name='rest').outputs['Vector']
        x, y, z = s.split(rest)
        grain = s.noise((1.3, 34, 34), 5, .65, at=rest)
        c = s.mix(1, s.color, (.42, .33, .26), 'MULTIPLY')
        c = s.mix(s.span(grain, .40, .66, 0, .55), c, (.040, .024, .014))
        c = s.mix(s.span(s.noise((2.2, 9, 9), 5, .6, at=rest), .54, .72, 0, .30), c, (.150, .098, .058))
        line = s.math('ADD', x, s.math('MULTIPLY', s.math('SUBTRACT', s.noise((9, 9, 9), 4, .6, at=rest), .5), .16))
        wet = s.span(line, 1.62, 1.74)           # 叶端常在水里，色深而亮
        s.color = s.mix(s.math('MULTIPLY', wet, .55), c, (.022, .015, .010))
        s.rough(s.math('SUBTRACT', s.span(grain, .3, .7, .46, .62), s.math('MULTIPLY', wet, .24)))
        print('OAR', m.name, flush=True)


# ---- 第 11 镜
def bib(scene):
    """鸡首铜像颈羽的正面有个豁口，里面的石胎顶出来。把豁口后面那一小片石面往颈轴方向收，藏到铜件里；铜件不动。"""
    import bpy
    from mathutils import Vector
    from v140_haiyan import NECK, PACK
    data = np.load(PACK)
    name = next(k[:-5] for k in data.files if k.endswith('/kind') and list(map(str, data[k])) == ['rooster', 'head'])
    m = data[name + '/frame']
    copper = scene.objects['V14 ' + name]
    axis = m[:, :3] @ NECK + m[:, 3]
    front = m[:, :3] @ np.array((0, 0, 1.))
    front /= np.linalg.norm(front)
    side = np.cross(front, (0, 0, 1.))
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    stone = [o for o in scene.objects if o.type == 'MESH' and o.name.endswith('rooster') and o.name.startswith('V160 ')]
    bare = []                                    # 从正前方逐点看：石面在铜件前头、上下左右又都是铜件的，就是豁口
    U, Z = np.linspace(-.22, .22, 89), np.linspace(-.30, .25, 111)
    grid = np.zeros((len(Z), len(U)), 'i1')
    spot = {}
    for i, z in enumerate(Z):
        for j, u in enumerate(U):
            start = Vector(axis + front * .9 + side * u + np.array((0, 0, z)))
            best = None
            for o in (copper, *stone):
                w = o.matrix_world.inverted()
                ok, at, _n, _i = o.ray_cast(w @ start, w.to_3x3() @ Vector(-front), distance=1.2, depsgraph=dg)
                if ok:
                    d = (o.matrix_world @ at - start).length
                    if best is None or d < best[0]:
                        best = d, o, o.matrix_world @ at
            if best:
                grid[i, j] = 1 if best[1] is copper else 2
                spot[i, j] = best[2]
    for i, j in zip(*np.nonzero(grid == 2)):
        if (grid[i, :j] == 1).any() and (grid[i, j + 1:] == 1).any() and (grid[:i, j] == 1).any() and (grid[i + 1:, j] == 1).any():
            bare.append(spot[i, j][:])
    print('BIB', name, len(bare), [o.name for o in stone], '\n'.join('BIBROW ' + ''.join('.#o'[x] for x in r) for r in grid[::-4, ::2]) if os.environ.get('V171_SHOW') else '', flush=True)
    if not bare:
        return
    q = np.array(bare)
    c = q.mean(0)
    reach = np.abs((q - c) @ side).max(), np.abs(q[:, 2] - c[2]).max()
    for o in stone:
        v = np.empty(len(o.data.vertices) * 3, 'f')
        o.data.vertices.foreach_get('co', v)
        w = v.reshape(-1, 3).astype(float)       # 这些网格的顶点本来就是世界坐标
        d = w - c
        far = np.hypot(d @ side / (reach[0] + .012), d[:, 2] / (reach[1] + .012))      # 1 为豁口边缘
        near = np.clip((1.7 - far) / .7, 0, 1) * (np.abs(d @ front) < .10)
        w -= front * (.045 * near * near * (3 - 2 * near))[:, None]
        o.data.vertices.foreach_set('co', w.astype('f').ravel())
        o.data.update()
        print('BIB', o.name, int((near > 0).sum()), '点内收，豁口半宽、半高', np.round(reach, 3), flush=True)


def calm(scene, plain):
    """水丝原来断续得太快，两帧之间已走过大半个周期，看着逐帧乱跳。节奏放慢一半，拖影补足到整个 180 度快门，太细的丝不要。"""
    import v170_look as look
    return look.braid(scene, plain, beats=(15, 31, 47), ripple=(27, 45, 33, 39), drag=2., thin=.0022, streaks=(17, 29), even=9, flutter=.4, hold=(1.5, 1.35))


# ---- 第 19 镜
def lane(scene):
    """右侧荷丛横在船头前面，看着要撞进去。船这边到镜头全让成清水，荷丛退到航线那侧三米开外，丛边留参差。"""
    import bpy
    bpy.context.view_layer.update()
    m = scene.objects['V14 far boat'].matrix_world
    at, way = np.array(m.translation)[:2], np.array(m.to_3x3().col[0])[:2]
    way /= np.linalg.norm(way)
    side = np.array((-way[1], way[0]))
    eye = np.array(scene.camera.matrix_world.translation)[:2]
    side *= -np.sign((eye - at) @ side)          # 指向远离镜头的一侧
    n = 0
    for o in scene.objects:
        if o.name.startswith('V160 lotus') and not o.hide_render:
            d = np.array(o.location)[:2] - at
            x, y = d @ way, d @ side
            if y < 3.2 + .7 * math.sin(x * .9 + 1) + .4 * math.sin(x * 2.3):
                o.hide_render = True
                n += 1
    print('LANE', '让开', n, '船头方向', way.round(2), '镜头离航线', round(float((eye - at) @ side), 1), flush=True)


# ---- 第 7–9 镜
def fine_day(scene):
    """大水法减雾改晴：和前后几镜同一天。日光方向、石作、水都不动。"""
    import bpy
    thick, r, g, b, ev = HAZE
    for x in bpy.data.materials['空气 · 水汽'].node_tree.nodes:
        if x.type == 'VOLUME_SCATTER':
            x.inputs['Density'].default_value *= thick
    t = scene.world.node_tree
    c = t.nodes['Mix (Legacy).001'].inputs['Color2']
    c.default_value = (*(a * k for a, k in zip(c.default_value[:3], (r, g, b))), 1)
    t.nodes['Math'].inputs[1].default_value = 1  # 镜头所见只用那张蓝天白云，不再掺日出的灰黄
    scene.view_settings.exposure += ev
    print('CLEAR', HAZE, flush=True)


def main():
    n = int(sys.argv[4])
    if n in (7, 8, 9):
        import v141_dashuifa as film9
        plain = film9.install

        def install(bpy, scene, shot=9):
            update = plain(bpy, scene, shot)
            if 'haze' not in OFF:
                fine_day(scene)
            return update
        film9.install = install
        return film9.main()
    import v170_look as look
    if 'pace' not in OFF:
        import v140_previs
        v140_previs.PACE.update(PACE)
    dress = look.dress

    def more(k, scene):
        r = dress(k, scene)
        for shot, key, act in ((4, 'shore', shore), (5, 'oar', oar), (11, 'bib', bib), (19, 'lane', lane)):
            if k == shot and key not in OFF:
                act(scene)
        return r
    look.dress = more
    if n == 11 and 'water' not in OFF:
        os.environ['V170_OFF'] = ','.join([*look.OFF, 'water'])
        look.OFF.append('water')
        import v140_haiyan
        plain = v140_haiyan.water
        v140_haiyan.water = lambda scene, *k, **kw: calm(scene, plain(scene, *k, **kw))
    look.main()


if __name__ == '__main__':
    main()
