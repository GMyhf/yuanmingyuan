"""V16.0 园中一日定为盛夏晴天：清晨、落日、入夜各镜减雾、换晴空、提阳光；首尾遗址仍是冬晨。
天空为实拍全景（Poly Haven，CC0），直射光仍由原太阳灯给。季节、天色、荷花均为艺术处理。"""
import json, math, os
import numpy as np

EARLY, DUSK = 'kloppenheim_06_puresky', 'qwantani_dusk_2_puresky'
# 太阳方位、高度，直射、天光照度，雾，曝光；more 为取云多转的角度
DAWN = dict(sun=(112, 22), power=7.5, color=(1, .84, .64), size=.010, air=0, mist=(.7, .004), ev=1.05)
SET = dict(sun=(290, 7), power=9, color=(1, .56, .27), size=.012, air=0, mist=(.9, .0012))
CASE = {4: dict(DAWN), 5: dict(DAWN, sun=(98, 17), power=5.6, color=(1, .90, .76), ev=.75),
        6: dict(sun=(84, 21), power=6.2, color=(1, .84, .64), size=.010, air=.0001, mist=(.8, .003), ev=.95),
        17: dict(SET, sun=(286, 9), air=.00010, ev=1.0), 18: dict(SET, sun=(268, 19), color=(1, .62, .34), power=6.5, ev=.85), 19: dict(SET, sun=(292, 7), air=.00012, power=7, ev=.95),
        20: dict(air=.0006, mist=(1.6, .004), ev=.75), 22: dict(air=.0005, mist=(1.8, .0025), power=.45, ev=1.35), 23: dict(air=.00055, mist=(5, .0028), power=.55, ev=1.9)}
SKY = {4: (EARLY, 1.0, 130), 5: (EARLY, 1.35, 0), 6: (EARLY, 1.05, 0), 17: (EARLY, .95, 8), 18: (EARLY, .95, 25), 19: (EARLY, .85, 0), 20: (DUSK, .62, 0)}
CASE[20]['sun'] = (300, -.5)
NIGHT = {22: (.075, .16, .40), 23: (.075, .16, .40)}
TRY = json.loads(os.environ.get('V160_SUMMER', '{}'))              # {"镜": {"case": {...}, "sky": [...]}}
for k, v in TRY.items():
    CASE[int(k)].update({a: tuple(b) if isinstance(b, list) else b for a, b in v.get('case', {}).items()})
    if 'sky' in v:
        SKY[int(k)] = tuple(v['sky'])


def patch(n):
    """改机位表里的光线与大气；机位不动。"""
    import v140_test as still
    from v140_cine import CASES
    if n in (4, 17):                             # 这两镜走 v140_motion 样片
        CASES[(16, 155) if n == 4 else (5, 100)].update(CASE[n])
    if n in still.SHOTS and n in CASE:
        still.SHOTS[n][1].update(CASE[n])
    still.SKY_COLOR.update(NIGHT)


def light(scene, n):
    import bpy
    if n in SKY:
        import v150_real
        name, fill, more = SKY[n]
        v150_real.SKY[n] = name, CASE[n]['sun'][0], fill, more
        v150_real.heavens(scene, n)
    if n < 20:                                   # 晴天色彩更饱和
        scene.view_settings.look = 'AgX - Punchy'
    for m in bpy.data.materials:                 # 逆光下船板漆面反天光会发白，收掉大半，露出桐油木色
        if n in (4, 5, 19) and m.name.startswith(('V140 boat planks', 'V140 boat wale')):
            bs = m.node_tree.nodes['Principled BSDF']
            bs.inputs['Coat Weight'].default_value, bs.inputs['Specular IOR Level'].default_value = (0, 0) if n == 4 else (.04, .22)
    if n == 6:                                   # 原来开场很暗、太阳慢慢出来；晴天一开始就亮
        sun = next(o for o in scene.objects if o.type == 'LIGHT' and o.data.type == 'SUN')
        full = CASE[6]['power']
        return [lambda t: setattr(sun.data, 'energy', full * (.86 + .14 * min(1, t / 3)))]
    return []


def lotus(scene, n):
    """第 6、19 镜近水荷丛：避开中间的水面和行船。"""
    import bpy
    import v160_lotus
    import v140_test as still
    from v140_cine import place
    water = -73.5 if n in (6, 19) else 0
    c = still.SHOTS[n][1]
    eye, aim = (np.array(place(4, c[k])) for k in ('eye', 'aim'))
    way = (aim - eye)[:2] / np.linalg.norm((aim - eye)[:2])
    side = np.array((way[1], -way[0]))           # 画面右
    half = 18 / c['lens']

    def want(rng):
        if n == 6:
            d = rng.uniform(4.5, 46) if rng.random() < .75 else rng.uniform(46, 85)
            s = rng.uniform(-1.15, 1.15)
            shore = .30 + .22 * math.sin(d * .16 + 1) - .10 * (d > 46)        # 两侧留丛，中间一条水路；左丛小、右丛大
            thick = (s - shore if s > 0 else -s - shore - .32) * 3.2 + .22 * math.sin(d * .7 + s * 5)
        else:
            d = rng.uniform(38, 74)              # 4.8 米高的长焦，画面下缘的水面已在 40 米外
            s = rng.uniform(-1.1, 1.1)
            right = (s - .40 - abs(d - 52) / 60) * 2.6       # 右侧一丛，船从它前面驶来；左远处贴岛再一丛
            left = (-.35 - s) * 2 if 64 < d else -1
            thick = max(right, left) + .25 * math.sin(d * .5 + s * 7)
        if thick < rng.uniform(0, .35):
            return None
        p = eye[:2] + way * d + side * s * half * d
        return p[0], p[1], min(1, thick)
    return v160_lotus.pond(bpy, scene, water, want, 1500 if n == 6 else 1300, 160 + n)


def bushes(scene, seed, near=230):
    """岸边灌木用的扫描件叶子有巴掌大，隔湖看像盆栽：每株换成一丛小比例的，叶子就细了。"""
    import bpy
    from mathutils import Vector
    rng, eye, n = np.random.default_rng(seed), scene.camera.matrix_world.translation, 0
    old = [o for o in scene.objects if o.type == 'MESH' and o.name.startswith('V1331 shrub') and not o.hide_render and (o.matrix_world.translation - eye).length < near]
    for o in old:
        at, turn, size = o.matrix_world.decompose()
        wide = max(o.dimensions.x, o.dimensions.y) * .30
        for i in range(8):
            a, r = rng.uniform(0, math.tau), wide * math.sqrt(rng.random())
            k = rng.uniform(.26, .40) * (1.15 - .4 * r / wide)
            q = bpy.data.objects.new('V160 bush', o.data)
            q.location = at + Vector((r * math.cos(a), r * math.sin(a), -.05))
            q.rotation_mode, q.rotation_euler, q.scale = 'XYZ', (rng.normal(0, .08), rng.normal(0, .08), rng.uniform(0, math.tau)), size * k
            q.rotation_euler = ((turn.to_euler().to_matrix() @ q.rotation_euler.to_matrix()).to_euler())
            scene.collection.objects.link(q)
            n += 1
        o.hide_render = o.hide_viewport = True
    print('BUSHES', len(old), n, flush=True)


def bank(scene, box, water, count, seed):
    """沿水线的草坡：原来是一道光滑的浅色斜面，像水泥护岸。"""
    import bpy
    from mathutils import Vector
    rng, tuft = np.random.default_rng(seed), [bpy.data.meshes['V160 tuft 0'], bpy.data.meshes['V160 tuft 1']]
    shown = [(o, o.hide_viewport) for o in scene.objects]
    for o in scene.objects:                      # 只对地面、水面求交
        o.hide_viewport = o.type != 'MESH' or not o.data.materials or not o.data.materials[0] or o.data.materials[0].get('family') not in ('ground', 'water')
    bpy.context.view_layer.update()
    dg, spots = bpy.context.evaluated_depsgraph_get(), []
    for x, y in rng.uniform((box[0], box[1]), (box[2], box[3]), (count, 2)):
        ok, hit, _, _, o, _ = scene.ray_cast(dg, Vector((x, y, water + 40)), Vector((0, 0, -1)))
        if ok and o.data.materials[0].get('family') == 'ground' and water - .02 < hit.z < water + 1.9 + rng.normal(0, .3):
            spots.append(hit.copy())
    for o, h in shown:
        o.hide_viewport = h
    for i, at in enumerate(spots):
        o = bpy.data.objects.new('V160 bank', tuft[i % 2])
        k = rng.uniform(.7, 1.3) * (1.35 if at.z < water + .35 else 1)
        o.location, o.scale, o.rotation_euler[2] = at - Vector((0, 0, .03)), (k * 1.3, k * 1.3, k * rng.uniform(.6, 1.2)), rng.uniform(0, math.tau)
        scene.collection.objects.link(o)
    print('BANK', len(spots), '/', count, flush=True)


def shore(scene, n):
    if n == 6:
        scene.objects['V14 reeds'].hide_render = True          # 枯黄芦苇不合夏天，前景已有荷丛
        bank(scene, (-70, 60, 75, 150), -73.5, 60000, 66)
    else:
        bank(scene, (-10, 95, 100, 175), -73.5, 50000, 69)
    bushes(scene, 600 + n)
