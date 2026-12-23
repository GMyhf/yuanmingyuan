"""V14.1 第 17、18、20 镜：方壶胜境三亭的脊兽、宝顶，第 18 镜归鸟。
脊兽：两层檐每条戗脊由檐角起为仙人、五只走兽、垂兽，等距相连；走兽次序依《大清会典》。五只为折中推演，**待核**：
四十景图此亭约画三只，柱高二尺一兽约得七只。宝顶依四十景图改圆珠，比例为示意。
两侧亭随中亭取五只，尺寸按宝顶比例缩小。只换三亭琉璃网格里的独立小件，屋面、瓦当、套兽不动。素材由 tools/v141_beasts.mjs 导出。"""
import math
from pathlib import Path
import numpy as np

SET = 'out/v141/beast/set'
ORDER = ['long', 'feng', 'shi', 'tianma', 'haima']
# 亭心（场景 5 坐标）、宝顶座底、比例、琉璃 / 鎏金 / 木构物体
PAVILIONS = [((-12.695, 121.6), -123.88, 1, 'Garden.072', 'Garden.062', 'Garden.065'),       # 中亭
             ((37.304, 133.6), -125.555, .85, 'Garden.070', 'Garden.062', 'Garden.065'),     # 东侧亭，第 17、20 镜右
             ((-62.69, 133.6), -125.395, .85, 'Garden.019', 'Garden.011', 'Garden.014')]     # 西侧亭，远处
STEP, FIRST = .34, .15                            # 走兽间距；仙人离脊端
TALL = {'xianren': .31, 'chuishou': .43}          # 其余走兽 .27 米
RATIO = .64                                       # 兽前脊高与兽后之比，与 roof.js 相同


def loose(v, f):
    """按位置焊接后求连通块编号。"""
    q, inv = np.unique(np.round(v, 4), axis=0, return_inverse=True)
    inv = inv.ravel()
    g = inv[f]
    e = np.concatenate([g[:, :2], g[:, 1:]])
    l = np.arange(len(q))
    while True:
        old = l.copy()
        m = np.minimum(l[e[:, 0]], l[e[:, 1]])
        np.minimum.at(l, e[:, 0], m)
        np.minimum.at(l, e[:, 1], m)
        l = l[l]
        if (l == old).all():
            return np.unique(l, return_inverse=True)[1].ravel()[inv]


def ridge(p, sx, sy, k0=1):
    """旧戗脊 → (新脊顶点, 面, 脊面高度函数, 脊端距离)。p 为相对亭心的顶点，按 10 点一圈排列。"""
    d, o, z = (p[:, 0] * sx + p[:, 1] * sy) / 2 ** .5, (p[:, 0] * sy - p[:, 1] * sx) / 2 ** .5 * (sx * sy), p[:, 2]
    k = len(p) // 10
    d, o, z = (a[:k * 10].reshape(k, 10) for a in (d, o, z))
    keep = [i for i in range(k) if i == 0 or np.ptp(d[i]) + np.ptp(z[i]) > .02 and abs(d[i].mean() - d[i - 1].mean()) > 1e-3]
    d, o, z = d[keep], o[keep], z[keep]
    if d[0].mean() < d[-1].mean():
        d, o, z = d[::-1], o[::-1], z[::-1]
    base = d[:, :2].mean(1)
    nose = int(np.argmax(-np.diff(base) > .17))   # 圆鼻一圈或三圈；其后一圈下沿抬高过，不参与拟合
    core = slice(nose + 1, None)
    top, low, at = z[:, 5:7].mean(1), z[:, :2].mean(1), d[:, 5:7].mean(1)
    H = np.median((top - low)[core][(top - low)[core] > (top - low)[core].max() * .93])
    s = np.clip((top - low) / H, RATIO, 1)
    best = min(np.linspace(.3, 1, 141), key=lambda h: np.abs(np.diff((top - s * H * h)[core], 3)).sum())
    way = (top - s * H * best)                    # 屋面角线
    way[nose] = top[nose] - RATIO * H * best
    tip, end = at[nose], at[-1]
    chui = tip - k0 * (FIRST + .02 + STEP * (len(ORDER) + 1) + .12)
    # 完整截面：以角线为原点的 (横向, 高)
    j = len(at) - 3
    prof = np.c_[o[j] - o[j].mean(), z[j] - way[j]]
    prof[:, 1] = np.interp(z[j], [low[j], top[j]], [-(1 - best) * H, best * H])
    x, order = at[nose:], np.argsort(at[nose:])
    line = lambda q: np.interp(q, x[order], way[nose:][order])
    fine = np.concatenate([np.linspace(tip, chui + .10, 40), np.linspace(chui + .02, chui - .06, 5), np.linspace(chui - .2, end, 50)])
    # 折线角线再抹平一次，近看不见分段
    smooth = np.convolve(np.pad(line(fine), 3, mode='reflect', reflect_type='odd'), np.ones(7) / 7, 'valid')
    size = np.interp(fine, [chui - .06, chui + .02], [1, RATIO])
    rings = [np.c_[d[i], o[i], z[i]] for i in range(nose)]
    for q, h, a in zip(fine, smooth, size):
        ring = np.c_[np.full(10, q), prof[:, 0] * a + o[nose].mean(), h + prof[:, 1] * a]
        ring[:2, 2] -= .22 * np.interp(q, [chui - .4, chui], [1, 0])     # 兽后脊底埋进瓦面，免得脊下漏天光
        rings.append(ring)
    rings[nose][:2, 2] = z[nose][:2]                 # 檐角第一圈仍抬到屋面
    n = len(rings)
    P = np.concatenate(rings)
    u = 10 * np.arange(n - 1)[:, None] + np.arange(10)
    w = 10 * np.arange(n - 1)[:, None] + (np.arange(10) + 1) % 10
    F = np.stack([u, w, w + 10, u + 10], -1).reshape(-1, 4).tolist() + [list(range(9, -1, -1)), list(range(10 * n - 10, 10 * n))]
    crest = lambda q: np.interp(q, fine[::-1], smooth[::-1]) + best * H * np.interp(q, [chui - .06, chui + .02], [1, RATIO])
    return P, F, crest, tip, chui


def block(h):
    """走兽座：略倒角的筒瓦座。"""
    a, b, lo, hi, c = .17 * h, .30 * h, -.10 * h, .13 * h, .035 * h
    P, F = [], []
    for z, k in ((lo, 0), (hi - c, 0), (hi, c)):
        P += [(x * (a - k), y * (b - k), z) for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    for r in (0, 4):
        F += [(r + i, r + (i + 1) % 4, r + 4 + (i + 1) % 4, r + 4 + i) for i in range(4)]
    return np.array(P), F + [(8, 9, 10, 11)]


def bead():
    """宝顶纵断面：须弥座、束腰、仰覆莲盘、细颈、圆珠。(半径, 高)"""
    r = .37
    base = [(.50, -.30), (.50, .02), (.49, .05), (.43, .07), (.40, .10), (.355, .15), (.345, .21), (.36, .26), (.41, .30), (.455, .325),
            (.465, .35), (.455, .375), (.39, .40), (.28, .43), (.20, .47), (.17, .52), (.175, .56), (.225, .59), (.235, .61), (.225, .63), (.17, .655)]
    a = np.linspace(-math.asin(math.sqrt(1 - (.17 / r) ** 2)), math.pi / 2, 40)
    top = base[-1][1] - r * math.sin(a[0])
    return base + [(max(r * math.cos(q), 1e-4), top + r * math.sin(q)) for q in a[1:]]


def build(bpy, scene, name, V, F, mat, tint):
    me = bpy.data.meshes.new(name)
    me.from_pydata(np.asarray(V).tolist(), [], [list(map(int, f)) for f in F])
    me.validate()
    a = me.attributes.new('Tint', 'FLOAT_COLOR', 'POINT')
    a.data.foreach_set('color', np.tile(np.asarray(tint, 'f'), len(me.vertices)))
    me.attributes.active_color_name = 'Tint'
    me.materials.append(mat)
    import bmesh
    b = bmesh.new()
    b.from_mesh(me)
    bmesh.ops.recalc_face_normals(b, faces=b.faces)
    b.to_mesh(me)
    b.free()
    me.polygons.foreach_set('use_smooth', np.ones(len(me.polygons), bool))
    me.set_sharp_from_angle(angle=math.radians(38))
    o = bpy.data.objects.new(name, me)
    scene.collection.objects.link(o)
    return o


def cut(o, gone):
    import bmesh
    b = bmesh.new()
    b.from_mesh(o.data)
    b.verts.ensure_lookup_table()
    bmesh.ops.delete(b, geom=[b.verts[i] for i in np.flatnonzero(gone)], context='VERTS')
    b.to_mesh(o.data)
    b.free()


def parts(o, centre, floor):
    """→ 全部顶点（相对亭心）、亭子范围内的连通块清单。"""
    me = o.data
    v = np.empty(len(me.vertices) * 3, 'f')
    me.vertices.foreach_get('co', v)
    M = np.array(o.matrix_world)
    v = v.reshape(-1, 3) @ M[:3, :3].T + M[:3, 3] - [*centre, 0]
    me.calc_loop_triangles()
    f = np.empty(len(me.loop_triangles) * 3, 'i')
    me.loop_triangles.foreach_get('vertices', f)
    near = (np.abs(v[:, :2]).max(1) < 8) & (v[:, 2] > floor)
    f = f.reshape(-1, 3)
    f = f[near[f].all(1)]
    ids = np.flatnonzero(near)
    back = np.full(len(v), -1)
    back[ids] = np.arange(len(ids))
    L = loose(v[ids], back[f])
    order = np.argsort(L, kind='stable')
    return v, [ids[c] for c in np.split(order, np.flatnonzero(np.diff(L[order])) + 1)]


def dress(bpy, scene):
    meshes = {k: (np.fromfile(f'{SET}-{k}-v.f32', 'f4').reshape(-1, 3), np.fromfile(f'{SET}-{k}-f.u32', 'u4').reshape(-1, 3)) for k in ('xianren', *ORDER, 'chuishou')}
    for spec in PAVILIONS:
        pavilion(bpy, scene, meshes, *spec)


def pavilion(bpy, scene, meshes, centre, crown, k0, glaze, gold, wood):
    glaze, gold, wood = (scene.objects[n] for n in (glaze, gold, wood))
    assert glaze.data.materials[0].get('family') == 'glaze'
    v, comps = parts(glaze, centre, crown - 7.2)
    small, old = [], []
    for c in comps:
        p = v[c]
        m, s = p.mean(0), np.ptp(p, axis=0)
        off = abs(abs(m[0]) - abs(m[1]))
        if len(c) in (230, 220, 200, 160) and off < .1 and s[:2].min() > 2 and s.max() < 5:
            old.append((c, int(np.sign(m[0])), int(np.sign(m[1]))))
        elif off < .16 and s.max() < .32:
            small.append((c, m))
    assert len(old) == 8, [len(c) for c, *_ in old]
    n = len(glaze.data.vertices)
    T = np.empty(n * 4, 'f')
    glaze.data.attributes['Tint'].data.foreach_get('color', T)
    tint = T.reshape(-1, 4)[old[0][0]].mean(0)
    gone = np.zeros(n, bool)
    V, F, count, hips = [], [], 0, []

    def add(p, f):
        nonlocal count
        V.append(p)
        F.extend((np.asarray(q) + count).tolist() for q in f)
        count += len(p)

    for c, sx, sy in old:
        gone[c] = True
        P, faces, crest, tip, chui = ridge(v[c], sx, sy, k0)
        hips.append((sx, sy, crest, tip, chui, P[:, 0].min()))
        for q, m in small:                       # 旧仙人、走兽、垂兽：脊上方、脊端以内的小件
            d = (m[0] * sx + m[1] * sy) / 2 ** .5
            if m[0] * sx > 0 and m[1] * sy > 0 and P[:, 0].min() + .4 < d < tip - .22 and -.12 < m[2] - crest(d) < .5:
                gone[q] = True
        out, side = np.array([sx, sy, 0]) / 2 ** .5, np.array([sy, -sx, 0]) / 2 ** .5 * (sx * sy)
        world = lambda q: q[:, :1] * out + q[:, 1:2] * side + q[:, 2:] * [0, 0, 1] + [*centre, 0]
        add(world(P), faces)
        mid = P[60:70, 1].mean()
        spots = [('xianren', tip - k0 * FIRST)] + [(k, tip - k0 * (FIRST + .02 + STEP * (i + 1))) for i, k in enumerate(ORDER)] + [('chuishou', chui)]
        for k, d in spots:
            h = TALL.get(k, .27) * k0
            q, f = meshes[k]
            base = crest(d) - .012
            tilt = math.atan2(crest(d + .1) - crest(d - .1), .2)
            ca, sa = math.cos(tilt), math.sin(tilt)

            def put(a):                          # 随脊坡略倾，立在脊筒上
                x, y, z = a[:, 0], a[:, 1], a[:, 2]
                return np.c_[d + y * ca - z * sa * .5, mid + x, base + z + y * sa]
            if k != 'chuishou':
                b, bf = block(h)
                add(world(put(b)), bf)
                q = q * .92 + [0, .1, 0]
            add(world(put(np.c_[q[:, 0], q[:, 2], q[:, 1]] * h)), f)
    cut(glaze, gone)
    build(bpy, scene, 'V14 ridge beasts', np.concatenate(V), F, glaze.data.materials[0], tint)

    # 仔角梁偏在脊线一侧、与脊筒同高，会从瓦面露出青绿一条：靠内几段压到瓦面下；
    # 靠外几段檐下看得见，几何不动，只改成脊的琉璃色，最外的梁头仍为彩画
    w, comps = parts(wood, centre, crown - 7.2)
    sunk, paint = 0, wood.data.attributes['Tint'].data
    for c in comps:
        m = w[c].mean(0)
        if len(c) > 24 or not .25 < abs(abs(m[0]) - abs(m[1])) < .55:
            continue
        for sx, sy, crest, tip, chui, end in hips:
            d = (w[c][:, 0] * sx + w[c][:, 1] * sy) / 2 ** .5
            if m[0] * sx > 0 and m[1] * sy > 0 and end < d.mean() < tip + .1 and (-.33 if d.mean() > chui else -.50) < m[2] - crest(d.mean()) < .1:
                for i in c:
                    if d.mean() < tip - 1.6 * k0:
                        wood.data.vertices[int(i)].co.y -= .38       # 网格本地 +Y 为上
                    elif d.mean() < tip + .02:
                        paint[int(i)].color = tint
                sunk += 1

    g, comps = parts(gold, centre, crown - 2)
    top = [c for c in comps if np.abs(g[c][:, :2]).max() < 1 and g[c][:, 2].max() > crown]
    lost = np.zeros(len(g), bool)
    lost[np.concatenate(top)] = True
    cut(gold, lost)
    prof, S = bead(), 128
    a = np.linspace(0, 2 * math.pi, S, endpoint=False)
    P = np.concatenate([np.c_[k0 * r * np.cos(a) + centre[0], k0 * r * np.sin(a) + centre[1], np.full(S, k0 * z + crown)] for r, z in prof])
    u = S * np.arange(len(prof) - 1)[:, None] + np.arange(S)
    q = S * np.arange(len(prof) - 1)[:, None] + (np.arange(S) + 1) % S
    build(bpy, scene, 'V14 finial', P, np.stack([u, q, q + S, u + S], -1).reshape(-1, 4), gold.data.materials[0], (.8, .52, .18, 1))
    print('PAVILION', glaze.name, centre, '拆', int(gone.sum()), '新', count, '檐角', round(tip, 2), '垂兽', round(chui, 2), '压木', sunk, '宝顶', len(top), flush=True)


# ---- 归鸟：流线躯干、扇形尾、有弧度和翼指的双翼；坐标为 (前, 侧, 上)，体长约 1
RIB, SEG = 11, 10
CHORD = np.array([0, .3, .65, 1])


def shape(a, d):
    """a、d：内、外翼上扬角。"""
    s = np.linspace(-1, 1, RIB)
    r = .105 * np.sqrt(np.clip(1 - np.abs(s) ** 2.4, 0, 1)) * np.interp(s, [-1, -.4, .2, .62, .8, 1], [.55, .85, 1, .62, .72, .35])
    x = np.interp(s, [-1, 1], [-.46, .56])
    q = np.linspace(0, 2 * math.pi, SEG, endpoint=False)
    body = np.stack([np.repeat(x, SEG), np.outer(r, np.cos(q)).ravel(), np.outer(r, np.sin(q)).ravel() + np.repeat(.03 * np.maximum(s, 0) ** 2, SEG)], 1)
    beak = np.array([[.54, .018, .03], [.54, -.018, .03], [.54, 0, .05], [.66, 0, .022]])
    fan = np.linspace(-.42, .42, 7)
    tail = np.concatenate([[[-.34, y * .10, .01] for y in fan], [[-.40 - .34 * math.cos(y), .36 * math.sin(y) * 1.15, 0] for y in fan]])
    out = [body, beak, tail]
    k = np.linspace(0, 1, 9)
    lift = np.where(k < .45, a, a + (d - a) * np.clip((k - .45) / .25, 0, 1))
    y = np.concatenate([[0], np.cumsum(np.cos((lift[1:] + lift[:-1]) / 2) * np.diff(k))]) * .98
    z = np.concatenate([[0], np.cumsum(np.sin((lift[1:] + lift[:-1]) / 2) * np.diff(k))]) * .98
    lead = np.interp(k, [0, .2, .45, .7, 1], [.20, .25, .29, .20, -.02])
    wide = np.interp(k, [0, .2, .45, .7, .88, 1], [.36, .37, .34, .29, .23, .15])
    for side in (1, -1):
        rows = [np.c_[lead[i] - wide[i] * CHORD, np.full(4, side * (.05 + y[i])), .05 + z[i] + .10 * wide[i] * np.sin(math.pi * CHORD) + 0 * CHORD] for i in range(9)]
        out.append(np.concatenate(rows))
        span = np.array([0, side * math.cos(d), math.sin(d)])
        for j in range(5):                       # 初级飞羽翼指
            g = -.10 + .32 * j
            way = span * math.cos(g) + np.array([-1, 0, 0]) * math.sin(g)
            root = np.array([lead[-1] - wide[-1] * (j + .3) / 5, side * (.05 + y[-1]), .05 + z[-1]]) - way * .04
            across = np.array([-math.cos(g), 0, 0]) - span * math.sin(g)
            n = .25 - .028 * j
            out.append(np.array([root - across * .018, root + across * .018, root + way * n * .7 + across * .017, root + way * n, root + way * n * .7 - across * .015]))
    return np.concatenate(out)


def skin():
    F = [(r * SEG + i, r * SEG + (i + 1) % SEG, (r + 1) * SEG + (i + 1) % SEG, (r + 1) * SEG + i) for r in range(RIB - 1) for i in range(SEG)]
    n = RIB * SEG
    F += [(n, n + 2, n + 3), (n + 2, n + 1, n + 3), (n + 1, n, n + 3)]
    n += 4
    F += [(n + i, n + i + 1, n + 8 + i, n + 7 + i) for i in range(6)]
    n += 14
    for _ in range(2):
        F += [(n + 4 * r + i, n + 4 * r + i + 1, n + 4 * r + 5 + i, n + 4 * r + 4 + i) for r in range(8) for i in range(3)]
        n += 36
        for _ in range(5):
            F.append((n, n + 1, n + 2, n + 3, n + 4))
            n += 5
    return F, n


def flock(bpy, scene, cam, dark):
    """与原镜头同一条航线和队形，只换鸟的造型和振翅。"""
    from mathutils import Vector
    for o in [o for o in scene.objects if o.name.startswith('V14 birds')]:
        bpy.data.objects.remove(o)
    rng = np.random.default_rng(18)
    q, eye = cam.matrix_world.to_quaternion(), np.array(cam.matrix_world.translation)
    x, y, away = (np.array(q @ Vector(a)) for a in ((1, 0, 0), (0, 1, 0), (0, 0, -1)))
    ahead = x * .84 + away * .54
    ahead /= np.linalg.norm(ahead)
    wing = np.cross(ahead, y)
    wing /= np.linalg.norm(wing)
    birds = [(np.array((-3.2 * abs(i - 4) + rng.normal(0, .7), 1.6 * (i - 4) + rng.normal(0, .6), rng.normal(0, .7))), rng.uniform(0, 6.3), rng.uniform(7.2, 9), rng.uniform(.9, 1.1)) for i in range(11)]
    F, n = skin()
    me = bpy.data.meshes.new('V14 flock')
    me.from_pydata(np.zeros((n * 11, 3)).tolist(), [], [[a + n * i for a in f] for i in range(11) for f in F])
    me.polygons.foreach_set('use_smooth', np.ones(len(me.polygons), bool))
    me.materials.append(dark)
    speed = me.attributes.new('velocity', 'FLOAT_VECTOR', 'POINT')
    o = bpy.data.objects.new('V14 flock', me)
    scene.collection.objects.link(o)
    R = np.stack([ahead, wing, y])

    def at(t):
        lead, pts = eye + away * 175 + x * (-23 + 6.2 * t) + y * (6.8 + .25 * t), []
        for (back, side, up), phase, rate, size in birds:
            b = t * rate + phase
            c = lead + ahead * back + wing * side + y * (up + .1 * math.sin(t * 2 + phase) - .05 * math.sin(b))
            pts.append(c + shape(.18 + .50 * math.sin(b), .02 + .72 * math.sin(b - .8)) * size @ R)
        return np.concatenate(pts)

    def fly(t):
        me.vertices.foreach_set('co', at(t).astype('f').ravel())
        speed.data.foreach_set('vector', ((at(t + .01) - at(t - .01)) / .02).astype('f').ravel())
        me.update()
    return fly
