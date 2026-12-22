"""V14 动态预演：按分镜时长运动，第 7–9 镜用 PR #2 样片，其余在此渲染。每帧只由帧号决定，可拆给不同机器。
python v140_previs.py <输出目录> <宽> <采样> <分镜号> <帧号...|--queue>   --queue 时从标准输入逐个领帧
正片加环境变量 V140_BLUR=1：机位、船和人物按 180° 快门取运动模糊；第 11、12 镜的水滴按自身速度取拖影；布料、枝叶是逐帧网格，无拖影"""
import ast, json, math, os, re, sys, time
from pathlib import Path
import bpy
import numpy as np
from mathutils import Vector
sys.path.insert(0, str(Path(__file__).resolve().parent))
import v140_test as still
from v140_cine import CASES, place
from v140_motion import drift_noise, setup_water

FRAMES = {1: 144, 2: 96, 3: 168, 4: 168, 5: 96, 6: 144, 10: 144, 11: 120, 12: 96, 13: 168, 14: 96, 15: 144, 16: 120, 17: 168,
          18: 96, 19: 144, 20: 144, 21: 120, 22: 144, 23: 192, 24: 216}
FRONT = 240                                      # film9 正面镜头首帧；第 3 镜末尾 36 帧与它同机位叠化
# 机位、目标点在全程内的位移（本地坐标，米）
MOVE = {1: ((.30, 1.25, .05), (0, 0, .10)), 2: ((-1.0, .10, 0), (-.75, 0, .05)), 24: ((-.25, -.8, .06), (0, 0, .10)),
        5: ((-.16, .06, .02), (-.10, 0, 0)), 10: ((.3, .2, 1.15), (0, 0, .7)), 11: ((.9, -.5, 0), (.5, -.9, 0)), 12: ((-.15, .28, .05), (-.1, .22, 0)),
        14: ((.16, -.05, .02), (.04, .02, .05)), 19: ((0, 0, 0), (.6, 0, 0)),
        6: ((-2.4, .9, .06), (-.7, .2, 0)), 15: ((-.42, -.24, -.03), (-.10, 0, 0)), 16: ((.030, .012, .003), (-.022, -.026, 0)),
        18: ((.35, 0, .05), (-.25, 0, .12)), 20: ((-.5, .9, .04), (0, 0, 0)), 21: ((0, 0, 0), (0, 0, 0)),
        22: ((-.4, 0, .55), (.5, 0, .1)), 23: ((14, -15, 5), (3, -3, 0))}
# 廊下灯笼最近两对投光倍率：最近一对只亮灯罩，近柱不发红
LANTERN_NEAR, LANTERN_MID = (float(x) for x in os.environ.get('V140_LANTERN', '0,1').split(','))
DUSK = float(os.environ.get('V140_DUSK', '1.1'))      # 廊下开场多给的曝光（档），随点灯收回
SAMPLE = {4: 16, 13: 13, 17: 5}                  # 沿用 v140_motion 样片机位与光线的三镜


def smooth(a, b, x):
    x = min(1, max(0, (x - a) / (b - a)))
    return x * x * (3 - 2 * x)


def flicker(t, on, seed):
    """点灯：先窜亮、再稳住。"""
    if t < on:
        return 0
    return smooth(on, on + .55, t) * (1 + .10 * math.exp(-(t - on) * 1.5) * math.sin(t * 23 + seed)) * (1 + .02 * math.sin(t * 7.3 + seed))


def motes(scene):
    rng = np.random.default_rng(15)
    n = 420
    base = rng.uniform((-3.0, -2.3, .75), (1.6, 1.8, 2.7), (n, 3))
    speed, phase, size = rng.normal(0, .035, (n, 3)) + (.03, .01, .006), rng.uniform(0, 6.3, (n, 3)), rng.uniform(.0011, .0030, n)
    shape = np.array(((1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0), (0, 0, 1), (0, 0, -1)), 'f')
    side = ((0, 2, 4), (2, 1, 4), (1, 3, 4), (3, 0, 4), (2, 0, 5), (1, 2, 5), (3, 1, 5), (0, 3, 5))
    o = still.mesh(scene, 'V14 motes', np.zeros((n * 6, 3)), [tuple(6 * i + k for k in f) for i in range(n) for f in side], still.dark('mote', (.9, .82, .68)))
    o.visible_shadow = False

    def update(t):
        c = base + speed * t + .02 * np.sin(phase + t * .8)
        o.data.vertices.foreach_set('co', (c[:, None] + shape[None] * size[:, None, None]).astype('f').ravel())
        o.data.update()
    return update


def flock(scene, cam):
    for o in [o for o in scene.objects if o.name.startswith('V14 birds')]:
        bpy.data.objects.remove(o)
    rng = np.random.default_rng(18)
    q = cam.matrix_world.to_quaternion()
    eye = cam.matrix_world.translation.copy()
    x, y, away = q @ Vector((1, 0, 0)), q @ Vector((0, 1, 0)), q @ Vector((0, 0, -1))
    ahead = (x * .84 + away * .54).normalized()
    wing = ahead.cross(y).normalized()
    birds = [(np.array((-3.2 * abs(i - 4) + rng.normal(0, .7), 1.6 * (i - 4) + rng.normal(0, .6), rng.normal(0, .7))), rng.uniform(0, 6.3), rng.uniform(7.2, 9), rng.uniform(.9, 1.1)) for i in range(11)]
    faces = []
    for i in range(11):
        n = 12 * i
        faces += [(n, n + 1, n + 2), (n, n + 3, n + 1)]
        for w in (4, 8):
            faces += [(n + w, n + w + 1, n + w + 2), (n + w + 1, n + w + 3, n + w + 2)]
    o = still.mesh(scene, 'V14 flock', np.zeros((132, 3)), faces, still.dark('flock', (.02, .02, .022)))

    def fly(t):
        pts = []
        lead = eye + away * 175 + x * (-23 + 6.2 * t) + y * (6.8 + .25 * t)
        for (back, side, up), phase, rate, size in birds:
            c = lead + ahead * back + wing * side + y * (up + .1 * math.sin(t * 2 + phase))
            a, d = .15 + .55 * math.sin(t * rate + phase), .05 + .95 * math.sin(t * rate + phase - .7)
            pts += [c + ahead * .62 * size, c - ahead * .55 * size, c + wing * .1 * size, c - wing * .1 * size]
            for s in (1, -1):
                mid = wing * s * .5 * math.cos(a) + y * .5 * math.sin(a)
                tip = mid + wing * s * .55 * math.cos(d) + y * .55 * math.sin(d) - ahead * .15
                pts += [c + ahead * .2 * size, c - ahead * .2 * size, c + (mid + ahead * .22) * size, c + tip * size]
        o.data.vertices.foreach_set('co', np.array(pts, 'f').ravel())
        o.data.update()
    return fly


def poler(objects, far=False):
    """船夫撑篙。转存场景停在动作第 154 帧：先由现有网格迭代反推静止姿态，再逐帧摆放。远景小船另有一层刚体变换。"""
    import types
    sys.modules.setdefault('dashuifa_v6', types.SimpleNamespace(mesh=None))
    from v1331_grip import pole_transform
    turn, shift = np.eye(3), np.zeros(3)
    if far:                                      # 与 v140_test.extract_boat 的平移、转向一致
        a, h = -1.059999942779541, -math.atan2(10.4 - 6.8, -.9 + 6.3)
        root = np.array(((math.cos(a), -math.sin(a), 0), (math.sin(a), math.cos(a), 0), (0, 0, 1)))
        hull = np.array(((math.cos(h), -math.sin(h), 0), (math.sin(h), math.cos(h), 0), (0, 0, 1)))
        turn, shift = hull @ root, hull @ (np.array((-2.5199787616729736, 9.28930950164795, -.8360000252723694)) - (-3.6, 8.6, -1.1))

    def act(p, role, w, f):
        if role in ('pole', 'grip'):
            return pole_transform(p, f)
        beat, z = f / 24 * 2.32 - .62, p[:, 2]
        a = -.055 * math.sin(beat) * np.clip((z - .70) / .30, 0, 1)
        bend = np.clip((z - .20) / .65, 0, 1)
        bend = bend * bend * (3 - 2 * bend)
        q, y, h = p.copy(), p[:, 1], z - .8
        q[:, 0] += .016 * math.cos(beat) * bend
        q[:, 1] = y * np.cos(a) - h * np.sin(a) + .052 * math.sin(beat) * bend
        q[:, 2] = .8 + y * np.sin(a) + h * np.cos(a) - .029 * (.5 + .5 * math.sin(beat)) * bend
        return q if w is None else q * (1 - w[:, None]) + pole_transform(p, f) * w[:, None]
    parts, worst = [], 0
    for o in objects:
        now, w = np.empty((len(o.data.vertices), 3), 'f'), None
        o.data.vertices.foreach_get('co', now.ravel())
        now = (now - shift) @ turn
        if 'pole_weight' in o.data.attributes:
            w = np.empty(len(now), 'f')
            o.data.attributes['pole_weight'].data.foreach_get('value', w)
        role, p = o.get('actor_role', 'body'), now.copy()
        for _ in range(25):
            p += now - act(p, role, w, 154)
        worst = max(worst, float(abs(now - act(p, role, w, 154)).max()))
        parts.append((o, p, role, w))
        if role == 'pole':
            print('POLE_BOX', (p.min(0)).round(2), (p.max(0)).round(2), flush=True)
    print('POLER', len(parts), round(worst, 5), flush=True)
    assert parts and worst < .002

    def update(f):
        for o, p, role, w in parts:
            o.data.vertices.foreach_set('co', (act(p, role, w, f) @ turn.T + shift).astype('f').ravel())
            o.data.update()
    return update


def fountains(scene):
    """海晏堂水花：飞滴与落水飞沫用 haiyan_v1 的逐帧函数，散珠沿水弧流动。"""
    import haiyan_v1
    for name in ('ligaments', 'drops', 'splash', 'haze'):
        for o in [o for o in scene.objects if o.name.startswith('Zodiac ' + name)]:
            bpy.data.objects.remove(o)
    clock = scene.objects['Water clock']
    line = np.array([v.co[:] for v in clock.data.vertices]).reshape(12, 96, 8, 3).mean(2)
    spray = haiyan_v1.setup([(x, z, -y) for x, y, z in line[:, 0]], 17)
    foam, beads = (next((o for o in scene.objects if o.name.startswith(k)), None) for k in ('Breaking water', 'Mist beads'))
    octa = np.array(((1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0), (0, 0, 1), (0, 0, -1)), 'f')
    rng = np.random.default_rng(613)
    n = 12 * 340
    angle, phase, speed = rng.uniform(0, 2 * np.pi, n), rng.random(n), rng.uniform(.09, .59, n)
    height, size = rng.uniform(.035, .39, n) ** 1.3, rng.uniform(.003, .012, n)
    if foam:
        at = np.empty(n * 18, 'f')
        foam.data.vertices.foreach_get('co', at)
        ends = np.repeat(at.reshape(12, -1, 3).mean(1), 340, axis=0)
        ends[:, 2] = -15.29
    k, s0, m = rng.integers(0, 12, 8600), rng.uniform(0, 92, 8600), rng.normal(size=(8600, 3))
    small = rng.uniform(.001, .005, (8600, 1, 1))

    def update(t):
        f = 330 + t * 24
        spray(f)
        for o in scene.objects:
            if o.name.startswith('Zodiac haze'):
                o.hide_render = True
            elif o.name.startswith('Zodiac'):
                o.data.shade_smooth()
        if foam:
            u = (phase + f / (8 + height * 24)) % 1
            d = u * speed
            c = ends + np.stack((d * np.cos(angle), d * np.sin(angle), 4 * height * u * (1 - u) + .015), 1)
            foam.data.vertices.foreach_set('co', (c[:, None] + (size * np.sin(u * np.pi) ** .45)[:, None, None] * octa * (1, 1, 1.3)).astype('f').ravel())
            foam.data.update()
        if beads:
            q = 2 + (s0 + t * 150) % 92
            i = q.astype(int)
            c = line[k, i] + (line[k, i + 1] - line[k, i]) * (q - i)[:, None] + m * (.009 + .073 * (q / 96) ** 2)[:, None]
            beads.data.vertices.foreach_set('co', (c[:, None] + small * octa).astype('f').ravel())
            beads.data.update()
    return update


def swing(scene, cam):
    """镜头前的灯笼连同灯骨、穗子绕挂点轻摆。"""
    forward = cam.matrix_world.to_quaternion() @ Vector((0, 0, -1))
    rows = []
    for o in scene.objects:
        if o.type == 'MESH' and [m.name for m in o.data.materials if m] == ['Silk lantern']:
            c = sum((o.matrix_world @ Vector(q) for q in o.bound_box), Vector()) / 8
            d = (c - cam.location)
            if d.dot(forward) > 0:
                rows.append((d.length * (2 - d.normalized().dot(forward)), c, max((o.matrix_world @ Vector(q)).z for q in o.bound_box)))
    _, centre, top = min(rows, key=lambda x: x[0])
    pivot = np.array((centre.x, centre.y, top + .30))
    parts = []
    for o in scene.objects:
        if o.type not in ('MESH', 'CURVE') or o.name.startswith('V140'):
            continue
        if o.type == 'MESH':
            p = np.empty((len(o.data.vertices), 3), 'f')
            o.data.vertices.foreach_get('co', p.ravel())
            groups = [(o.data.vertices, 'co', p)]
        else:
            groups = []
            for sp in o.data.splines:
                pts = sp.points if len(sp.points) else sp.bezier_points
                if len(sp.points):
                    p = np.empty((len(pts), 4), 'f')
                    pts.foreach_get('co', p.ravel())
                    groups.append((pts, 'co', p))
        m = np.array(o.matrix_world)
        back = np.linalg.inv(m)
        for store, key, p in groups:
            w = p[:, :3] @ m[:3, :3].T + m[:3, 3]
            pick = (np.hypot(w[:, 0] - centre.x, w[:, 1] - centre.y) < .24) & (w[:, 2] < pivot[2]) & (w[:, 2] > centre.z - .75)
            if pick.any():
                parts.append((o, store, key, p, w, pick, back))
    print('SWING', len(parts), sorted({x[0].name for x in parts})[:12], flush=True)

    def update(t):
        for o, store, key, p, w, pick, back in parts:
            d = w[pick] - pivot
            low = np.clip((centre.z - .30 - w[pick][:, 2]) / .35, 0, 1)      # 穗子滞后一拍
            a = .040 * np.sin(t * 2.5) + .05 * low * np.sin(t * 2.5 - .9)
            e = .022 * np.sin(t * 1.9 + 1) + .03 * low * np.sin(t * 1.9)
            q = w[pick] + np.stack((-d[:, 2] * a, -d[:, 2] * e, np.zeros(len(d))), 1)
            out = p.copy()
            out[pick, :3] = q @ back[:3, :3].T + back[:3, 3]
            store.foreach_set(key, out.ravel())
            o.data.update() if o.type == 'MESH' else o.data.update_tag()
    return update


def walkers(scene, spots=(-22.6, -23.5), clock=156):
    """两位行人：袍服用 v140_robe 的布料缓存，步态沿用 v1333。clock 是本镜第 0 帧对应的步态帧。"""
    import v140_robe
    dress = v140_robe.dress(scene, os.environ.get('V140_ROBE', 'out/v140-robe/v3'))
    roots = sorted((o for o in scene.objects if o.get('actor_root')), key=lambda o: o.name)

    def step(t):
        for root, x in zip(roots, spots):
            root.rotation_euler.z = math.pi / 2
            root.location.x = x - t * .69 / (1.24 if root.scale.x < .99 else 1.32) * root.scale.x
        dress(clock + t * 24)
    return step


def setup(n, scene):
    """返回逐秒更新的函数表。"""
    cam = scene.camera
    updates = []
    if n in (4, 13, 17):
        import v140_motion as vm
        sun = next(o for o in scene.objects if o.type == 'LIGHT' and o.data.type == 'SUN')
        vm.setup(scene, cam, sun, SAMPLE[n])
        updates += vm.state['updates']
        if n == 13:
            roots = sorted((o for o in scene.objects if o.get('actor_root')), key=lambda o: o.name)
            updates.append(walkers(scene, [o.location.x + 2.5 * .69 / (1.24 if o.scale.x < .99 else 1.32) * o.scale.x for o in roots], 148))
        if n == 4:
            pole = poler([o for r in scene.objects if r.get('actor_root') for o in r.children if o.type == 'MESH'])
            foam = [(o, o.location.copy()) for o in scene.objects if o.name.startswith('Fuhai ')]
            moving = vm.state['boats'] + vm.state['roots'] + foam

            def row(t):
                pole(90 + t * 24)
                for o, base in moving:
                    o.location = base + Vector((vm.GLIDE * t, 0, .010 * math.sin(t * 1.9)))
            updates.append(row)
        return updates
    if n in (1, 2, 3, 24):
        mist = bpy.data.materials.get('V140 mist')
        return [drift_noise(mist.node_tree, k, (.55, .25, .03), .06) for k in mist.node_tree.nodes if k.type == 'TEX_NOISE']
    if n in (11, 12) and os.environ.get('V140_HAIYAN') != 'old':              # 近景换精模石像和带速度的水滴
        import v140_haiyan
        v140_haiyan.statues(scene)
        v140_haiyan.rim(scene, n)
        return [*(setup_water() if any(m.get('family') == 'water' for m in bpy.data.materials) else []), v140_haiyan.water(scene)]
    if n in (10, 11, 12):
        return [*setup_water(), fountains(scene)] if any(m.get('family') == 'water' for m in bpy.data.materials) else [fountains(scene)]
    if n == 14:
        return [swing(scene, cam)]
    if n == 5:
        updates += setup_water()
        pole = poler([o for r in scene.objects if r.get('actor_root') for o in r.children if o.type == 'MESH'])
        disc = scene.objects['V14 pole rings'].data
        p = np.array([v.co for v in disc.vertices], 'f')
        c = np.array((-2.36, 8.22))
        q, a = np.hypot(*(p[:, :2] - c).T), np.arctan2(*(p[:, :2] - c).T[::-1])
        fall = -1.088 - .03 * np.clip((q - 1.7) / .9, 0, 1) ** 2
        env = np.exp(-((q - .6) / .62) ** 2) * np.clip(q / .08, 0, 1)

        def ring(t):
            pole(118 + t * 24)
            z = p.copy()
            z[:, 2] = fall + env * (.0065 * np.sin(q * 38 - t * 9 + .5 * np.sin(2 * a + .8)) + .0025 * np.sin(q * 23 - t * 6 + 1.7 * np.sin(a)))
            disc.vertices.foreach_set('co', z.ravel())
            disc.update()
        updates.append(ring)
    if n in (6, 19, 20, 22):
        updates += setup_water()
        mist = bpy.data.materials.get('V140 mist')
        for k in [k for k in mist.node_tree.nodes if k.type == 'TEX_NOISE']:
            updates.append(drift_noise(mist.node_tree, k, (.45, .2, .02), .05))
    sun = next(o for o in scene.objects if o.type == 'LIGHT' and o.data.type == 'SUN')
    if n == 6:
        reeds = scene.objects['V14 reeds'].data
        p = np.array([v.co for v in reeds.vertices], 'f')
        h = np.clip(p[:, 2] - p[:, 2].min(), 0, 3)
        power = sun.data.energy

        def sway(t):
            q = p.copy()
            q[:, 0] += .028 * h ** 1.6 * np.sin(t * 1.5 + p[:, 0] * .9 + p[:, 1] * .7)
            q[:, 1] += .016 * h ** 1.6 * np.sin(t * 2.2 + p[:, 0] * 1.7)
            reeds.vertices.foreach_set('co', q.ravel())
            reeds.update()
            sun.data.energy = power * (.35 + 1.15 * smooth(1, 5.6, t))
        updates.append(sway)
    if n == 15:
        updates.append(motes(scene))
    if n == 18:
        updates.append(flock(scene, cam))
    if n == 20:
        balls = sorted((o for o in scene.objects if o.name.startswith('V14 pavilion lantern')), key=lambda o: o.name)
        lamps = [o for o in scene.objects if o.name.startswith('V140 lamp')]
        rows = []
        for i, o in enumerate(balls):
            o.data.materials[0] = m = o.data.materials[0].copy()
            lamp = min(lamps, key=lambda x: (x.location - o.location).length)
            rows.append((m.node_tree.nodes['Principled BSDF'].inputs['Emission Strength'], lamp.data, lamp.data.energy, (.9, 2.7)[i], i))

        def light(t):
            for socket, lamp, power, on, i in rows:
                k = flicker(t, on, i)
                socket.default_value, lamp.energy = 3.5 * k, power * k
        updates.append(light)
    if n == 21:
        rows, glow = [], {}
        for o in scene.objects:
            if 'pair' not in o.keys():
                continue
            if o.type == 'LIGHT' and o['pair'] > -18:
                o.data.energy *= LANTERN_NEAR
            if o['pair'] > -13:                  # 镜头边上的一对不点，否则近处柱栏过红
                o['off'] = True
            elif o.type == 'LIGHT' and o['pair'] > -25:
                o.data.energy *= LANTERN_MID
            on = .35 + .72 * [-36, -29, -23, -16, -9].index(min((-36, -29, -23, -16, -9), key=lambda x: abs(x - o['pair'])))
            if o.type == 'LIGHT':
                rows.append((o.data, 'energy', 0 if 'off' in o.keys() else o.data.energy, on, o.location.y))
            else:
                on = 99 if 'off' in o.keys() else on
                if on not in glow:
                    glow[on] = o.data.materials[0].copy()
                    rows.append((glow[on].node_tree.nodes['Principled BSDF'].inputs['Emission Strength'], 'default_value', 1.1, on, on))
                o.data.materials[0] = glow[on]

        rows = [(target, name, value, -9 if on < .4 else on, seed) for target, name, value, on, seed in rows]      # 最远一对开场已亮
        level = scene.view_settings.exposure

        def light(t):
            scene.view_settings.exposure = level + DUSK * (1 - smooth(.5, 2.9, t))
            for target, name, value, on, seed in rows:
                setattr(target, name, value * flicker(t, on, seed) + (.01 if name == 'default_value' else 0))
        updates += [light, walkers(scene)]
    if n in (19, 22):
        pole = poler([o for o in scene.objects if o.type == 'MESH' and o.name.startswith('V14 far') and o.get('actor_role')] + [o for o in scene.objects if o.name.startswith('V14 far Queue strand')], far=True)
        updates.append(lambda t: pole(100 + t * 24))
        course = scene.objects['V14 far boat'].rotation_euler.z
    if n == 19:
        root = scene.objects['V14 far boat']
        middle, way = root.location.copy(), Vector((math.cos(course), math.sin(course), 0))
        updates.append(lambda t: setattr(root, 'location', middle + way * .85 * (t - 3.4) + Vector((0, 0, .012 * math.sin(t * 1.7)))))
    if n == 22:
        parts = [(o, o.location.copy()) for o in scene.objects if o.name.startswith(('V14 far boat', 'V14 boat l', 'V14 boat post'))]
        heading = Vector((math.cos(.5 + math.pi), math.sin(.5 + math.pi), 0))

        def sail(t):
            for o, base in parts:
                o.location = base + heading * -.95 * t + Vector((0, 0, .012 * math.sin(t * 1.7)))
        updates.append(sail)
    if n == 23:
        rng = np.random.default_rng(231)
        rows = []
        balls = [o for o in scene.objects if o.name.startswith('V14 window glow')]
        lamps = [o for o in scene.objects if o.name.startswith('V14 window') and o.type == 'LIGHT']
        when = {o: rng.uniform(1.2, 11) for o in balls}
        for o in lamps:
            near = min(balls, key=lambda b: (b.location - o.location).length)
            rows.append((o, o.data.energy, when[near]))

        def fade(t):
            for o, off in when.items():
                o.hide_render = t > off + .3
            for o, power, off in rows:
                o.data.energy = power * (1 - smooth(off, off + .6, t))
        updates.append(fade)
    return updates


def pose(n, scene, updates, f, base):
    for update in updates:
        update(f / 24)
    aim_camera(n, scene, f, base)


def moving(n, scene):
    """整体平移的船和人物。"""
    if n == 4:
        import v140_motion as vm
        return [o for o, _ in vm.state['boats'] + vm.state['roots']] + [o for o in scene.objects if o.name.startswith('Fuhai ')]
    if n in (13, 21):
        return [o for o in scene.objects if o.get('actor_root')]
    if n in (19, 22):
        return [o for o in scene.objects if o.name.startswith(('V14 far boat', 'V14 boat l', 'V14 boat post')) and not o.parent]
    return []


def blurred(n, scene, updates, f, base):
    """当前场景帧前后各写一个关键帧，快门内才有位移；其余状态停在第 f 帧。"""
    c, cam, movers = scene.frame_current, scene.camera, moving(n, scene)
    for o in (cam, *movers):
        o.animation_data_clear()
    keys = []
    for g in (f - 1, f + 1, f):
        if movers and g != f:
            for update in updates:
                update(g / 24)
        if g == f:
            pose(n, scene, updates, f, base)
        else:
            aim_camera(n, scene, g, base)
        for o in (cam, *movers):
            turn = 'rotation_quaternion' if o.rotation_mode == 'QUATERNION' else 'rotation_euler'
            keys.append((o, turn, c + g - f, o.location.copy(), getattr(o, turn).copy()))
    for o, turn, at, where, way in keys:
        o.location = where
        setattr(o, turn, way)
        o.keyframe_insert('location', frame=at)
        o.keyframe_insert(turn, frame=at)
    bpy.context.view_layer.update()


def aim_camera(n, scene, f, base):
    t, u = f / 24, f / (FRAMES[n] - 1)
    cam = scene.camera
    if n in SAMPLE:                              # 样片原速续到分镜时长
        import v140_motion as vm
        shot = SAMPLE[n]
        e0, e1, a0, a1 = vm.MOVE[shot]
        k = f / (vm.LAST - vm.FIRST)
        eye, aim = place(shot, vm.lerp(e0, e1, k)), place(shot, vm.lerp(a0, a1, k))
        cam.location, cam.rotation_mode, cam.rotation_quaternion = eye, 'QUATERNION', (aim - eye).to_track_quat('-Z', 'Y')
        focus = {5: CASES[5, 100]['focus'], 13: (75.5 - t * .5227, 2.4, 476), 16: tuple(np.add(CASES[16, 155]['focus'], (vm.GLIDE * t, 0, 0)))}[shot]
        cam.data.dof.focus_distance = (place(shot, focus) - eye).dot((aim - eye).normalized())
        scene.cycles.seed = f
        bpy.context.view_layer.update()
        return
    eye0, aim0 = base
    e, a = (Vector(x) for x in MOVE.get(n, ((0, 0, 0),) * 2))
    v = (smooth(0, 1, u) * .35 if 0 <= u <= 1 else .35 * round(u)) + u * .65          # 首尾略缓，剪辑点仍在运动中
    if n == 3:                                   # 与 film9 正面镜头同一条轨迹
        eye, aim = Vector((0, 13.7 + (FRONT + f - (FRAMES[3] - 36) - 240) * .034, -5.75)), Vector((0, 51, -2.87))
    else:
        eye, aim = eye0 + e * v, aim0 + a * v
    if n == 6:
        eye.z += .025 * math.sin(t * 1.3)
        aim.z += .10 * math.sin(t * 1.1 + .6)
    if n == 22 or n == 6:
        aim.x += .02 * math.sin(t * .9)
    cam.location, cam.rotation_euler = eye, (aim - eye).to_track_quat('-Z', 'Y').to_euler()
    if n == 16:                                  # 焦点从远处诗行拉到笔尖
        k = smooth(1.0, 3.2, t)
        tip = Vector(scene['v14_tip'])
        far = Vector((.34, .42, tip.z))
        w = (aim - eye).normalized()
        cam.data.dof.focus_distance = (1 - k) * (far - eye).dot(w) + k * (tip - eye).dot(w)
    scene.cycles.seed = f
    bpy.context.view_layer.update()


def main():
    out, width, spp, n = Path(sys.argv[1]).absolute(), int(sys.argv[2]), int(sys.argv[3]), int(sys.argv[4])
    if n == 21:
        near = still.lanterns
        still.lanterns = lambda scene: near(scene, 0)
    base = None
    if n in SAMPLE:
        bpy.ops.wm.open_mainfile(filepath=str(still.SCENES.absolute() / f'{SAMPLE[n]}.blend'))
        scene = bpy.context.scene
    else:
        still.SHOTS[n][1]['ev'] += {21: .2, 22: -.35}.get(n, 0)      # 试镜意见：廊下提亮，船灯压暗
        scene = still.shoot(n)
        shot = still.SHOTS[n][0]
        base = place(shot, CASES[shot, n]['eye']), place(shot, CASES[shot, n]['aim'])
    updates = setup(n, scene)
    folder = out / f'{n:02}'
    folder.mkdir(parents=True, exist_ok=True)
    prefs = bpy.context.preferences.addons['cycles'].preferences
    kind = 'METAL' if sys.platform == 'darwin' else 'OPTIX'
    prefs.compute_device_type = kind
    prefs.refresh_devices()
    for d in prefs.devices:
        d.use = d.type == kind
    assert any(d.use for d in prefs.devices)
    scene.cycles.device, scene.cycles.samples, scene.cycles.use_denoising = 'GPU', spp, True
    blur = os.environ.get('V140_BLUR') == '1'
    scene.render.use_motion_blur, scene.render.use_persistent_data = blur, True
    scene.render.motion_blur_shutter, scene.render.motion_blur_position = .5, 'CENTER'
    bpy.context.preferences.edit.keyframe_new_interpolation_type = 'LINEAR'
    scene.render.resolution_x, scene.render.resolution_y, scene.render.resolution_percentage = width, width * 9 // 16, 100
    if os.environ.get('V140_CROP') == '1':       # 只渲 2.39:1 成片窗口，上下各留 3% 余量给光晕；图幅不变，窗外为黑
        code = Path(__file__).parent              # 合成脚本依赖 PIL，渲染环境没有，只读它的裁切表
        SHIFT = ast.literal_eval(re.search(r'^SHIFT = (\{.*\})', (code / 'v140_full_film.py').read_text(), re.M)[1])
        NOTES = json.loads((code / 'v140_test_notes.json').read_text())
        h = width * 9 // 16
        keep = round(width / 2.39 / 2) * 2
        top = int((h - keep) * SHIFT.get(n, NOTES.get(str(n), {}).get('shift', .5)))
        scene.render.use_border, scene.render.use_crop_to_border = True, False
        scene.render.border_min_x, scene.render.border_max_x = 0, 1
        scene.render.border_min_y, scene.render.border_max_y = max(0, 1 - (top + keep) / h - .03), min(1, 1 - top / h + .03)
    scene.render.image_settings.file_format, scene.render.image_settings.color_mode = 'PNG', 'RGB'
    print('READY', n, flush=True)
    for line in sys.stdin if sys.argv[5] == '--queue' else sys.argv[5:]:
        f, start = int(line), time.time()
        (blurred if blur else pose)(n, scene, updates, f, base)
        temp = folder / f'.{f:04}.png'
        scene.render.filepath = str(temp)
        bpy.ops.render.render(write_still=True)
        temp.replace(folder / f'{f:04}.png')
        print('FRAME_DONE', f, round(time.time() - start, 1), flush=True)


if __name__ == '__main__':
    main()
