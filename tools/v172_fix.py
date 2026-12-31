"""V17.2：海晏堂（第 10–12 镜）的喷水换成大水法的做法；第 22 镜夜船不再像横着走；第 4、5 镜加尾流和桨花，第 5 镜的船真的往前走。套在 v171_fix 外，用法相同；V172_OFF=water,boat 可逐项关闭。
水：沿用原来 12 道抛物线（出口、落点不动），水束、散丝和水珠的算式、材质取自 tools/film9/hydraulic.py（@xuantong375149，PR #2）。散开程度、水珠大小为艺术处理。
船：航向原本就沿船头，但镜头升高抵消了船驶远时在画面里的上移，水面又没有船痕，看着像平移。改成近侧面、镜头几乎不升，加船痕和桨圈。"""
import math, os, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import numpy as np

OFF = os.environ.get('V172_OFF', '').split(',')
G, TAU, BEAT = 9.8, math.tau, 24 / 43            # 大水法以 43 帧为一轮
HEAD = 1.12                                      # 第 22 镜船头朝向（弧度），视线约 -.13，正侧面为 1.44
RISE = (-.4, 0, .2), (.5, 0, -.06)               # 第 22 镜运镜：机位、视点各移多少米
# 每镜：散丝数、水束粗细、散开、水珠粗细、水珠拖影、每道飞滴数、每道溅珠数、主流和散丝最多断掉几成、溅起高低、细弯的幅度、顺水流的拖影
LOOK = {10: (6, 1.15, 1., 1.0, .7, 2600, 1500, .55, .92, 1., 1., .1),
        11: (9, 1.05, 1., .62, .8, 3600, 1500, .45, .88, 1., .75, .25),
        12: (22, 1.15, .46, .30, .9, 11000, 6000, .35, .97, .72, .16, .75)}      # 近景俯看落水：水丝顺流拉直、断成短段，不能弯弯曲曲像树根


def torrent(scene, plain, n):
    from v140_haiyan import solid, ball, LEVEL
    sys.path.append(str(Path(__file__).resolve().parent / 'film9'))
    import hydraulic
    arms, fat, wide, bead, smear, FREE, SPLASH, core, wisp, leap, curl, pull = LOOK[n]
    old = {k: scene.objects['V14 ' + k] for k in ('jets', 'spray', 'splash')}
    plain(0)
    J, R, S = 12, 420, 14
    co = np.empty(J * R * S * 3, 'f')
    old['jets'].data.vertices.foreach_get('co', co)
    line, x = co.reshape(J, R, S, 3).mean(2), np.linspace(0, 1, R)
    fitted = np.stack([np.polynomial.polynomial.polyfit(x, line[i], 2) for i in range(J)])
    p0, a1, a2 = fitted[:, 0], fitted[:, 1], fitted[:, 2]
    ti = np.sqrt(-2 * a2[:, 2] / G)
    v0, foot = a1 / ti[:, None], fitted.sum(1)
    for o in old.values():
        o.hide_render = True
    print('TORRENT', n, '飞行', ti.round(2), '水平距', np.linalg.norm((foot - p0)[:, :2], axis=1).round(1), flush=True)
    _, stream, _, mist = hydraulic.shaders()
    rng = np.random.default_rng(5020)

    # 水束：主流 + 散丝
    N, sides = 460, 9
    ids = np.r_[np.arange(J), np.tile(np.arange(J), arms)]
    m = len(ids)
    arm = np.r_[np.zeros(J), np.ones(arms * J)][:, None]
    r0 = rng.uniform(.0163, .0214, J)[ids, None] * fat
    r0[J:] *= rng.uniform(.211, .413, (arms * J, 1))
    phase, free = rng.uniform(0, TAU, (m, 1)), rng.uniform(.62, 1.3, (m, 1))
    t = np.linspace(0, 1, N)[None]
    life = ti[ids, None]
    dt = t * life
    origin = p0[ids, None] + v0[ids, None] * dt[..., None] - dt[..., None] ** 2 * np.array((0, 0, G / 2))
    flow = v0[ids, None] - np.array((0, 0, G)) * dt[..., None]
    speed = np.linalg.norm(flow, axis=2)
    flow /= speed[..., None]
    a = np.cross(flow, (0, 0, 1.))
    a /= np.linalg.norm(a, axis=2, keepdims=True)
    b = np.cross(flow, a)
    u = np.arange(sides) * TAU / sides
    circle = a[:, :, None] * np.cos(u)[None, None, :, None] + b[:, :, None] * np.sin(u)[None, None, :, None]
    section = np.sqrt(speed[:, :1] / speed)
    long = life / .5                             # 大水法一道水飞半秒；这里更久，沿程花纹按时间加密

    def shape(T):
        beta = T * BEAT * TAU
        turns = 6.4 * life
        wave = turns * TAU * t - 11 * beta + phase
        slow = turns * .411 * TAU * t - 5 * beta + 2.4 * phase
        ripple = 19 * long * TAU * t - 10 * beta + phase
        noise = 42 * long * TAU * t - 13 * beta + 2 * phase
        flutter = 1 + .242 * np.sin(wave) + .203 * np.sin(2 * wave + slow) + .245 * t * np.sin(ripple) + .172 * np.sin(noise)
        thick = np.maximum(.003, 1 - .62 * t ** 1.5) * r0 * section * np.maximum(.015, flutter)
        gone = np.clip(2.21 * t - .329 + .5 * arm, 0, 1) * np.clip(2.41 * np.cos(5.59 * long * TAU * t + phase - 8 * beta) + .977 * np.sin(ripple) + .82 * np.cos(noise) + .69, 0, .999)
        thick = thick * (1 - gone * (core + (wisp - core) * arm))
        off = t ** 1.08 * (.058 + .109 * arm) * free * wide
        side = off * (.975 * np.sin(slow) + curl * (.43 * np.sin(wave) + .271 * np.sin(ripple) + .153 * np.sin(noise)))
        rise = off * (.81 * np.cos((1 + min(1, curl)) * slow + phase) + curl * (.39 * np.cos(wave) + .173 * np.cos(ripple) + .121 * np.cos(noise)))
        c = origin + a * side[..., None] + b * rise[..., None]
        c[..., 2] += .053 * np.sin(phase - beta) * 4 * t * (1 - t)
        rough = 1 + .251 * np.sin(wave[..., None] + 3 * u) + .156 * np.cos(slow[..., None] + 2 * u)
        return (c[:, :, None] + circle * (rough * thick[..., None])[..., None]).reshape(-1, 3)
    k, q = np.meshgrid(np.arange(N - 1), np.arange(sides), indexing='ij')
    quad = np.stack((k * sides + q, k * sides + (q + 1) % sides, (k + 1) * sides + (q + 1) % sides, (k + 1) * sides + q), -1).reshape(-1, 4)
    jet = solid(scene, 'V172 torrent', shape(0), (quad[None] + (np.arange(m) * N * sides)[:, None, None]).reshape(-1, 4), stream)
    jet.data.attributes.new('velocity', 'FLOAT_VECTOR', 'POINT')

    drag = np.repeat((flow * speed[..., None]).reshape(-1, 3) * pull, sides, 0)

    def pour(T):
        d = 1 / 96                               # 拖影主要取花纹本身的位移：全按水速拖会把散丝抹成光滑的软管
        jet.data.vertices.foreach_set('co', shape(T).astype('f').ravel())
        jet.data.attributes['velocity'].data.foreach_set('vector', ((shape(T + d) - shape(T - d)) / (2 * d) + drag).astype('f').ravel())
        jet.data.update()

    # 水珠：沿途脱离的飞滴、落水后的反弹。每个周期换一组随机数
    pearl, tri = ball()
    table, normal = rng.random((65536, 6)), rng.normal(size=(65536, 3))

    def cloud(name, count):
        o = solid(scene, 'V172 ' + name, np.zeros((count * 12, 3)), (tri[None] + (np.arange(count) * 12)[:, None, None]).reshape(-1, 3), mist)
        o.data.attributes.new('velocity', 'FLOAT_VECTOR', 'POINT')
        return o, rng.random(count)

    def scatter(o, c, v, r):
        z = v / np.maximum(np.linalg.norm(v, axis=1, keepdims=True), 1e-6)
        ball_ = pearl[None] + z[:, None] * (z @ pearl.T)[..., None] * .40
        o.data.vertices.foreach_set('co', (c[:, None] + ball_ * r[:, None, None]).astype('f').ravel())
        o.data.attributes['velocity'].data.foreach_set('vector', np.repeat(v * smear, 12, 0).astype('f').ravel())
        o.data.update()

    def draw(count, start, period, T):
        q = start + T / period
        turn = np.floor(q)
        row = (np.arange(count) * 7 + (turn * 7919).astype(int)) % 65536
        return (q - turn) * period, table[row], normal[row]
    who, hit = np.repeat(np.arange(J), FREE), np.repeat(np.arange(J), SPLASH)
    (spray, s1), (burst, s2) = cloud('spray', len(who)), cloud('splash', len(hit))
    size = lambda h: (.00151 + .01237 * h ** 1.741) * bead
    fade = lambda age, left: np.clip(np.minimum(age, left) * 24 - .5, 0, 1)

    def fly(T):
        age, h, g = draw(len(who), s1, ti[who], T)
        v = v0[who] + g * .16 * (.347 + 1.254 * h[:, :1])
        v[:, 2] += h[:, 1] ** 4 * (-.49 + .63 * h[:, 2])
        c = p0[who] + v * age[:, None] - np.array((0, 0, G / 2)) * age[:, None] ** 2
        scatter(spray, c, v - np.array((0, 0, G)) * age[:, None], size(h[:, 3]) * (1.17 - .44 * h[:, 1]) * fade(age, ti[who] - age) * (c[:, 2] > LEVEL))

    def bounce(T):
        age, h, g = draw(len(hit), s2, .72, T)
        up = (.5 + 2.3 * h[:, 0] ** 1.6) * leap
        v = np.stack((g[:, 0] * .55, g[:, 1] * .55, up), 1) + v0[hit] * (.16, .16, 0) * h[:, 1:2]
        c = foot[hit] * (1, 1, 0) + np.stack((g[:, 2] * .06, (h[:, 2] - .5) * .2, np.full(len(hit), LEVEL)), 1)
        c = c + v * age[:, None] - np.array((0, 0, G / 2)) * age[:, None] ** 2
        scatter(burst, c, v - np.array((0, 0, G)) * age[:, None], size(h[:, 3]) * (.535 + .826 * h[:, 4]) * (c[:, 2] > LEVEL + .001) * np.clip(age * 24, 0, 1))
    return lambda time: (plain(time), pour(time + 4), fly(time + 4), bounce(time + 4))


# ---- 第 4、5、22 镜：船在水上走
CRUISE = {4: (.24, .5), 5: (.30, .3), 22: (None, .5)}      # 航速（米/秒；空的取 v171_fix.PACE）、推桨动作比画面早多少秒（v140_previs.aboard）
DRIP = True                                      # 收桨时滴水；桨叶不离水的镜头应关掉（v174_fix）
BENT = {19}                                      # 这些镜的尾流打弯、打断
FOLLOW = .70                                     # 第 5 镜镜头跟船的比例：跟得慢一点，船在画面里往前走，水和背景往后退


def wake(scene, n):
    """船头船尾各一道人字浪，船后一条散开的碎纹；每桨入水处留一圈细浪，浪圈留在原处，船离开它往前走。
    第 4、5 镜看得近，另加桨叶入水、出水带起的水花、叶尖滴水和一小片浮沫。大小、多少为艺术处理。"""
    import bpy
    from mathutils import Vector
    from v140_haiyan import solid
    import v152_rower as rower
    import v171_fix
    v, lead = CRUISE[n]
    v = v or v171_fix.PACE[n]
    root = scene.objects['V14 far boat' if n in (19, 22) else 'V14 rower boat']
    bpy.context.view_layer.update()
    way = np.array(root.matrix_world.col[0][:2])
    way /= np.linalg.norm(way)
    side = np.array((-way[1], way[0]))
    first, base = np.array(root.matrix_world.translation[:2]), rower.use()
    if n == 5:                                   # 近景的水面是桨下那片带细浪的圆盘，直接在它上面加浪
        o = scene.objects['V14 pole rings']
        level = -1.088
    else:
        at = Vector((*(first + side * 4), 6))
        hidden = [o for o in scene.objects if o.type == 'MESH' and (not o.data.materials or not o.data.materials[0] or o.data.materials[0].get('family') != 'water') and not o.hide_viewport]
        for o in hidden:
            o.hide_viewport = True
        bpy.context.view_layer.update()
        ok, spot, _, _, pool, _ = scene.ray_cast(bpy.context.evaluated_depsgraph_get(), at, Vector((0, 0, -1)))
        for o in hidden:
            o.hide_viewport = False
        assert ok, '没找到湖面'
        level = spot.z
        I, J = (520, 330) if n == 22 else (900, 560)
        X, Y = np.meshgrid(np.linspace(-13, 5.5, I), np.linspace(-5.5, 5.5, J), indexing='ij')
        i, j = np.meshgrid(np.arange(I - 1), np.arange(J - 1), indexing='ij')
        quad = np.stack((i * J + j, (i + 1) * J + j, (i + 1) * J + j + 1, i * J + j + 1), -1).reshape(-1, 4)
        X, Y = X.ravel(), Y.ravel()
        o = solid(scene, 'V172 wake', np.zeros((len(X), 3)), quad, pool.data.materials[0])
        if 'Tint' in pool.data.color_attributes:
            c = np.empty(len(pool.data.color_attributes['Tint'].data) * 4, 'f')
            pool.data.color_attributes['Tint'].data.foreach_get('color', c)
            o.data.color_attributes.new('Tint', 'FLOAT_COLOR', 'POINT').data.foreach_set('color', np.tile(np.median(c.reshape(-1, 4), 0), len(X)).astype('f'))
        rim = np.minimum(np.minimum(X + 13, 5.5 - X), 5.5 - np.abs(Y))
        keep, sink = np.clip(rim / 1.5, 0, 1), (.012 * np.clip(1 - rim / .3, 0, 1) if n == 22 else .003 * np.clip(1 - rim / 1.2, 0, 1))      # 近看时边缘要沉得缓，陡了会露出一条直线

    def dip(s):
        """画面第 s 秒叶心在船坐标里的（向前，向左）。"""
        top, axis, *_ = rower.oar((s + lead) * 24)
        return np.array(blade(base, top + axis * 2.05))

    def cut(s):
        """桨与水面相交处；桨离水时取叶尖。水花从这里溅起，不在水下的叶心上方。"""
        top, axis, *_ = rower.oar((s + lead) * 24)
        hull = lambda k: (top + axis * k) @ base.turn('z', base.YAW - math.pi / 2).T + base.SEAT
        a, b = hull(0.), hull(2.3)
        k = np.clip((level - float(root.matrix_world.translation[2]) - a[2]) / (b[2] - a[2]), 0, 1)
        return (a + (b - a) * k)[:2]
    centre = {5: 2., 19: 3.4}.get(n, 0.)         # 第 5、19 镜船的摆位是第 2、3.4 秒的，前后各走一段
    spot_of = lambda s, q: first + way * (v * (s - centre) + q[0]) + side * q[1]
    beats = [(b - lead, push, back) for b, push, back, *_ in rower.strokes() if -5 < b - lead < 9]
    puffs = [(s + .12, spot_of(s + .12, dip(s + .12))) for s, *_ in beats if -3.4 < s < 8]
    print('WAKE', n, '航速', v, '水面', round(level, 3), '桨圈', len(puffs), [round(s, 1) for s, _ in puffs], flush=True)

    def broken(P):
        if n not in BENT:
            return 1.
        q = np.sin(P[:, 0] * 2.9 + 1.8 * np.sin(P[:, 1] * 3.7)) + np.sin(P[:, 0] * 1.3 - P[:, 1] * 5.1 + 2 * np.sin(P[:, 0] * .8))
        return np.clip(.55 + .45 * q, .08, 1.3)

    def waves(P, here, t):
        d_ = P - here
        X, Y = d_ @ way, d_ @ side
        z = np.zeros(len(P))
        for nose, half, high in ((3.2, .10, .010), (-3.0, .34, .007)):
            d = np.clip(nose - X, 0, None)
            y = np.abs(Y) - half - .34 * d
            if n in BENT:                        # 逆光低机位正对船侧，整齐的浪峰看着像梳齿：让它弯、让它断
                y = y + .05 * np.sin(P[:, 0] * 2.3 + 2 * np.sin(P[:, 1] * 1.7)) * np.clip(d, 0, 1)
                y = y + .03 * np.sin(P[:, 0] * 5.9 - P[:, 1] * 3.1)
            z += high * broken(P) * np.exp(-(y / (.10 + .075 * d)) ** 2) * np.exp(-d / (4. if n == 19 else 6.5)) * np.clip(d / .5, 0, 1) * (1 + np.sin(TAU * y / (.20 + .02 * d)))
        trail = np.clip((-3.0 - X) / .6, 0, 1) * np.exp(np.clip(X + 3, None, 0) / 5.) * np.exp(-(Y / (.42 + .05 * np.clip(-3 - X, 0, None))) ** 2)
        z += .0035 * trail * (1.4 + np.sin(P[:, 0] * 23 + 3 * np.sin(P[:, 1] * 5) - 2.1 * t) * np.sin(P[:, 1] * 19 + 2 * np.sin(P[:, 0] * 4) + 1.7 * t))
        z *= calm
        for s, p in puffs:
            age = t - s
            if 0 < age < 6:
                q = np.linalg.norm(P - p, axis=1)
                z += .008 * calm ** .5 * np.exp(-age / 1.7) * np.exp(-((q - .12 - .34 * age) / (.10 + .07 * age)) ** 2) * min(1, age / .15) * (1 + np.sin(TAU * (q - .34 * age) / .17))
        return z
    calm = {4: .66, 5: .75, 19: .5, 22: 1.}[n]           # 第 4 镜离得近、水面亮，浪高同样看着就像机动船
    drops = splash(scene, beats, cut, spot_of, way, side, v, level, 2.4 if n in (4, 19) else 1.) if n in (4, 5, 19) else lambda t: None

    def update(t):
        if n == 5:
            q = np.empty(len(o.data.vertices) * 3, 'f')
            o.data.vertices.foreach_get('co', q)
            q = q.reshape(-1, 3).astype(float)
            here = np.array(root.location[:2])
            far = np.hypot(q[:, 0] + 2.36, q[:, 1] - 8.22)
            q[:, 2] += waves(q[:, :2], here, t) * np.clip((2.4 - far) / .6, 0, 1)
            co = q
        else:                                    # 船这时已按航速和桨的起伏摆好
            here = np.array(root.location[:2])
            P = here + X[:, None] * way + Y[:, None] * side
            co = np.column_stack((P, level + .0015 + waves(P, here, t) * keep - sink))
        o.data.vertices.foreach_set('co', co.astype('f').ravel())
        o.data.update()
        drops(t)
    return update


def splash(scene, beats, cut, spot_of, way, side, v, level, big):
    from v140_haiyan import solid, ball
    sys.path.append(str(Path(__file__).resolve().parent / 'film9'))
    import hydraulic
    mist = hydraulic.shaders()[3]
    rng = np.random.default_rng(1724)
    pearl, tri = ball()
    rows = []                                    # 出生时刻、位置、速度、半径、是否浮沫
    for s, push, back in beats:
        for kind, count in (('catch', 230), ('pull', 120), ('leave', 170), ('drip', 46 if DRIP else 0), ('foam', 420)):
            for h in rng.random((count, 7)):
                e = dict(catch=s + .02 + .16 * h[0], pull=s + .2 + (push - .2) * h[0], leave=s + push - .04 + .20 * h[0], drip=s + push + .15 + .7 * back * h[0] ** 1.4, foam=s + .1 + push * h[0])[kind]
                if not -3 < e < 8.5:
                    continue
                q, out, z = cut(e), h[1] * TAU, level + .004
                p = spot_of(e, q) + rng.normal(0, .06 if kind == 'foam' else .035, 2)
                spread = np.array((math.cos(out), math.sin(out)))
                if kind == 'foam':
                    rows.append((e, *p, z, *(spread * .05 * h[2]), 0, .0003 + .0009 * h[3] ** 3, 1))
                    continue
                if kind == 'drip':               # 收桨时叶尖离水十来厘米，水顺着往下滴
                    lift = .03 + .10 * math.sin(math.pi * min(1, (e - s - push) / back))
                    rows.append((e, *p, level + lift, *(way * v), -.05, .0011 + .0016 * h[3], 0))
                    continue
                up = dict(catch=(.45, 1.25), pull=(.25, .55), leave=(.35, 1.0))[kind]
                flat = spread * (.10 + .50 * h[2]) - way * dict(catch=.10, pull=.25, leave=.45)[kind]
                rows.append((e, *p, z, *flat, up[0] + up[1] * h[4] ** 1.8, .0006 + .0027 * h[3] ** 3, 0))
    R = np.array(rows, float)
    o = solid(scene, 'V172 oar splash', np.zeros((len(R) * 12, 3)), (tri[None] + (np.arange(len(R)) * 12)[:, None, None]).reshape(-1, 3), mist)
    o.data.attributes.new('velocity', 'FLOAT_VECTOR', 'POINT')
    e, p, u, r, foam = R[:, 0], R[:, 1:4], R[:, 4:7], R[:, 7] * big, R[:, 8] > 0

    def update(t):
        age = np.clip(t - e, 0, None)
        c = p + u * age[:, None]
        c[:, 2] -= np.where(foam, 0, G / 2 * age ** 2)
        w = u - np.outer(np.where(foam, 0, G * age), (0, 0, 1))
        live = (t > e) & np.where(foam, age < 1.8, c[:, 2] > level)
        size = r * live * np.where(foam, np.clip(age / .1, 0, 1) * np.clip((1.8 - age) / .9, 0, 1), 1)
        o.data.vertices.foreach_set('co', (c[:, None] + pearl[None] * size[:, None, None]).astype('f').ravel())
        o.data.attributes['velocity'].data.foreach_set('vector', np.repeat(w * .8, 12, 0).astype('f').ravel())
        o.data.update()
    return update


def underway(scene):
    """第 5 镜原来船和镜头都钉着不动，只有桨在划。船按航速往前走，随每桨一冲一缓；镜头跟拍，稍慢一点。"""
    import v140_motion as vm, v140_previs as previs, v152_rower as rower
    from mathutils import Vector
    v, lead = CRUISE[5]
    parts = [(o, o.location.copy()) for o in [*(o for o, _ in vm.state['boats']), *(o for o in scene.objects if o.name.startswith('Fuhai '))]]
    way = Vector((math.cos(math.atan2(3.6, 5.4)), math.sin(math.atan2(3.6, 5.4)), 0))
    follow = previs.aim_camera

    def aim(n, scene, f, base):
        follow(n, scene, f, base)
        import bpy
        scene.camera.location += way * FOLLOW * v * (f / 24 - 2)
        bpy.context.view_layer.update()
    previs.aim_camera, previs.moving = aim, lambda n, scene: [o for o, _ in parts]

    def update(t):
        ahead, bob = rower.surge(t + lead)
        for o, at in parts:
            o.location = at + way * (v * (t - 2) + ahead) + Vector((0, 0, bob))
    return update


def blade(base, tip):
    """人坐标里的叶尖 → 船坐标的（向前，向左）。"""
    p = tip @ base.turn('z', base.YAW - math.pi / 2).T + base.SEAT
    return float(p[0]), float(p[1])


def main():
    n = int(sys.argv[4])
    import v171_fix
    if n in LOOK and 'water' not in OFF:
        v171_fix.OFF.append('water')
        os.environ['V170_OFF'] = ','.join([os.environ.get('V170_OFF', ''), 'water'])
        import v170_look
        v170_look.OFF.append('water')
        import v140_haiyan
        plain = v140_haiyan.water
        v140_haiyan.water = lambda scene, *k, **kw: torrent(scene, plain(scene, *k, **kw), n)
    if n in CRUISE and 'boat' not in OFF:
        import v140_test as still, v140_previs as previs, v170_look as look
        if n == 22:
            still.HEAD22, previs.MOVE[22] = HEAD, RISE
        dress = look.dress
        look.dress = lambda k, scene: [*(dress(k, scene) or []), *([underway(scene)] if k == 5 else []), wake(scene, k)]
    v171_fix.main()


if __name__ == '__main__':
    main()
