"""V16.0 第 10–12 镜石像：袍褶、手重做。原袍褶由公式叠出来，像融化的蜡；手指是一节节圆棍。
袍：以原袍身为胎，外面蒙一层略大的布，领口、袖口、下缘固定，靠自重堆出褶子，再当作石雕。手：换成片中船夫、行人所用的写实手模。
坐像本无实物留存（原件早佚），姿势、衣式沿用 zodiac.js 的推定，衣褶为示意。
python v160_statue.py bake <zodiac.npz> <输出目录> <兽名>...   烘焙；渲染时由 v160_fix 调用 dress(scene)。"""
import math, sys
from pathlib import Path
import numpy as np

SIZE, GRID = 1.509, .0105                        # 原名义尺寸→米；布料网格
FOLDER = 'out/v160/asset/statue'
UP = np.array(((1, 0, 0), (0, 0, -1), (0, 1, 0)), float)          # 名义坐标 y 向上 → z 向上


# 两腕位置（名义坐标），抄自 zodiac.js 的 POSES；袖口在此处，须保住齐整的口沿
LEFT, RIGHT = (.12, .47, .235), (-.12, .47, .235)                # 搭膝的手
WRIST = {'rat': ((-.1, .43, .19), (.2, .17, .17)), 'ox': ((-.12, .29, .22), LEFT), 'tiger': ((-.05, .35, .22), (.05, .35, .22)), 'rabbit': ((-.07, .39, .21), (.06, .37, .22)),
         'dragon': (RIGHT, (.17, .22, .2)), 'snake': ((-.05, .33, .23), (.05, .33, .23)), 'horse': ((-.14, .24, .2), LEFT), 'goat': (RIGHT, (.2, .17, .17)),
         'monkey': ((-.13, .36, .2), (.17, .3, .2)), 'rooster': ((-.2, .17, .17), (.2, .17, .17)), 'dog': ((-.12, .22, .2), LEFT), 'pig': ((-.05, .36, .25), (.05, .36, .25))}


def islands(p, tri):
    q = np.unique(p.round(5), axis=0, return_inverse=True)[1].ravel()
    g, lab = q[tri], np.arange(q.max() + 1)
    while True:
        old, low = lab.copy(), lab[g].min(1)
        for i in range(3):
            np.minimum.at(lab, g[:, i], low)
        lab = lab[lab]
        if (lab == old).all():
            return lab[q]


def load(data, name):
    co, tri, m = data[name + '/co'], data[name + '/tri'], data[name + '/frame']
    p = np.linalg.solve(m[:, :3], (co - m[:, 3]).T).T
    return p, tri, islands(p, tri)


def smooth(v, e, n, k, amount=.5):
    d = np.bincount(e.ravel(), minlength=len(v))[:, None]
    for _ in range(n):
        s = np.stack([np.bincount(e[:, 0], v[e[:, 1], i], len(v)) + np.bincount(e[:, 1], v[e[:, 0], i], len(v)) for i in range(v.shape[1])], 1)
        v = v + (s / d - v) * amount * k
    return v


def bake(pack, out, kinds):
    import bpy
    from mathutils.kdtree import KDTree
    data, out = np.load(pack), Path(out)
    out.mkdir(parents=True, exist_ok=True)
    for name in sorted({k.split('/')[0] for k in data.files}):
        kind, part = data[name + '/kind']
        if part != 'body' or kind not in kinds:
            continue
        p, tri, lab = load(data, name)
        ids, count = np.unique(lab, return_counts=True)
        main = ids[count.argmax()]
        bpy.ops.wm.read_factory_settings(use_empty=True)
        scene = bpy.context.scene
        used = np.flatnonzero(lab == main)
        back = np.full(len(p), -1)
        back[used] = np.arange(len(used))
        me = bpy.data.meshes.new('robe')
        me.from_pydata((p[used] @ UP.T * SIZE).tolist(), [], back[tri[lab[tri[:, 0]] == main]].tolist())
        robe = bpy.data.objects.new('robe', me)
        scene.collection.objects.link(robe)
        bpy.context.view_layer.objects.active = robe
        robe.select_set(True)
        m = robe.modifiers.new('grid', 'REMESH')
        m.mode, m.voxel_size, m.use_smooth_shade = 'VOXEL', GRID, True
        bpy.ops.object.modifier_apply(modifier='grid')
        me = robe.data
        v = np.empty(len(me.vertices) * 3, 'f')
        me.vertices.foreach_get('co', v)
        v = v.reshape(-1, 3).astype(float)
        e = np.empty(len(me.edges) * 2, 'i')
        me.edges.foreach_get('vertices', e)
        e = e.reshape(-1, 2)
        extra = p[lab != main] @ UP.T * SIZE       # 手与持物
        away = np.full(len(v), 9.)
        if len(extra):
            tree = KDTree(len(extra[::7]))
            for i, q in enumerate(extra[::7]):
                tree.insert(q, i)
            tree.balance()
            away = np.array([tree.find(q)[2] for q in v])
        z = v[:, 2]
        hold = np.maximum.reduce((np.clip((z - .80) / .05, 0, 1), np.clip((.075 - z) / .035, 0, 1), np.clip(1.6 - away / .030, 0, 1),
                                  *(np.clip((.155 - np.linalg.norm(v - np.array(w) @ UP.T * SIZE, axis=1)) / .055, 0, 1) for w in WRIST[str(kind)])))
        base = smooth(v, e, 14, (1 - hold)[:, None])          # 抹去公式褶，只留大形
        me.vertices.foreach_set('co', base.astype('f').ravel())
        me.update()
        nor = np.empty(len(v) * 3, 'f')
        me.vertices.foreach_get('normal', nor)
        nor = nor.reshape(-1, 3)
        faces = [tuple(f.vertices) for f in me.polygons]
        body = bpy.data.objects.new('body', bpy.data.meshes.new('body'))
        body.data.from_pydata((base - nor * .016).tolist(), [], faces)
        scene.collection.objects.link(body)
        body.modifiers.new('hit', 'COLLISION')
        body.collision.thickness_outer, body.collision.cloth_friction = .004, 12
        g = robe.vertex_groups.new(name='pin')
        rng = np.random.default_rng(len(v))
        for i in np.flatnonzero(hold > .01):
            g.add([int(i)], float(hold[i]), 'REPLACE')
        # 大腿、肩、膝顶贴身，垂袖与两腿之间宽松：给布料不同的放量
        loose = np.clip(.55 + .45 * (nor[:, 2] < .35) + rng.normal(0, .02, len(v)), 0, 1)
        gs = robe.vertex_groups.new(name='loose')
        for i, w in enumerate(1 - loose):
            gs.add([i], float(w), 'REPLACE')
        c = robe.modifiers.new('cloth', 'CLOTH')
        s, k = c.settings, c.collision_settings
        s.quality, s.mass, s.air_damping, s.time_scale = 7, .5, 3, 1
        s.tension_stiffness = s.compression_stiffness = 18
        s.shear_stiffness, s.bending_stiffness, s.bending_damping = 6, 2.2, 1
        s.vertex_group_mass, s.pin_stiffness = 'pin', 1
        s.vertex_group_shrink, s.shrink_min, s.shrink_max = 'loose', -.17, -.02
        k.collision_quality, k.distance_min, k.use_self_collision = 3, .004, False
        c.point_cache.frame_start, c.point_cache.frame_end = 1, 44
        for f in range(1, 45):
            scene.frame_set(f)
        ev = robe.evaluated_get(bpy.context.evaluated_depsgraph_get()).data
        q = np.empty(len(v) * 3, 'f')
        ev.vertices.foreach_get('co', q)
        q = q.reshape(-1, 3).astype(float)
        assert np.isfinite(q).all()
        move = np.linalg.norm(q - base, axis=1)
        q = smooth(q, e, 3, (1 - .7 * hold)[:, None], .45)
        low = smooth(q, e, 14, 1.)
        # 起伏：凹处为正，用来积暗
        r = me.copy()
        r.vertices.foreach_set('co', q.astype('f').ravel())
        r.update()
        flat = np.empty(len(v) * 3, 'f')
        r.vertices.foreach_get('normal', flat)
        nor = flat.reshape(-1, 3)
        relief = ((low - q) * nor).sum(1)
        np.savez_compressed(out / f'{kind}.npz', co=(q / SIZE @ UP).astype('f4'), face=np.array(faces, 'i4'), relief=relief.astype('f4'))
        print('ROBE', kind, len(v), '褶深中位/最大 cm', (np.median(move) * 100).round(1), (move.max() * 100).round(1), '起伏', np.percentile(relief, (2, 50, 98)).round(4), flush=True)


# 每手：(指向, 掌心朝向, 肘, 握物轴或 None)；第一只为像主右手（x<0），抄自 zodiac.js
KNEE = lambda s, fist=None: ((-.6 * s, -.25, .75), (.2 * s, -.9, -.3), (.31 * s, .43, .1), fist) if fist else ((-.2 * s, -.85, .5), (.05 * s, .25, -1), (.31 * s, .43, .1), None)
REST = lambda s: ((.2 * s, -.5, .8), (0, -1, 0), (.25 * s, .34, 0), None)
HANDS = {'rat': (((.3, .6, .6), (.8, 0, .3), (-.25, .36, 0), (.01, .2, .05)), REST(1)), 'ox': (((.6, .2, .7), (.2, 0, -1), (-.26, .33, .04), (.21, .09, .06)), KNEE(1)),
         'dragon': (KNEE(-1), ((-.3, -.1, .9), (0, 1, .1), (.25, .33, .02), None)), 'horse': (((.2, .2, 1), (.3, 0, -1), (-.26, .32, .03), (.38, -.12, .18)), KNEE(1)),
         'goat': (KNEE(-1, (.05, .02, .25)), REST(1)), 'monkey': (((.6, 0, .4), (0, 0, -1), (-.26, .35, .02), (-.27, .95, -.17)), ((-.4, .3, .6), (-.6, 0, -.2), (.25, .33, .02), (0, .3, 1))),
         'rooster': (REST(-1), REST(1)), 'dog': (((.5, -.1, .8), (0, -1, 0), (-.25, .32, .03), None), KNEE(1))}


# 持物：相对握点的几段圆杆（折线, 起径, 末径），抄自 zodiac.js，卷轴收细到手能握住
_curve = lambda a, b, c, d: [tuple((1 - t) ** 3 * a[j] + 3 * t * (1 - t) ** 2 * b[j] + 3 * t * t * (1 - t) * c[j] + t ** 3 * d[j] for j in range(3)) for t in np.linspace(0, 1, 15)]
HELD = {'rat': [([(0, -.07, -.02), (.01, .13, .03)], .009, .008), ([(.01, .13, .03), (.0105, .145, .034), (.012, .175, .042)], .011, .002)],
        'ox': [(_curve((-.06, -.03, -.01), (.15, .06, .05), (.32, .2, .03), (.38, .34, -.05)), .011, .007)],
        'horse': [([(-.06, .02, -.03), (.03, -.01, .014)], .012, .012), ([(.045, -.014, .021), (.38, -.12, .18)], .017, .011)],
        'goat': [([(-.024, -.0095, -.12), (.026, .0104, .13)], .0175, .0175), ([(-.031, -.0125, -.155), (.033, .0132, .165)], .008, .008)],
        'monkey': [([(.07, -.33, .07), (0, 0, 0), (-.2, .62, -.1)], .012, .011)]}


def grip(kind, i, hand):
    """把手模（列：握轴朝虎口、朝腕、侧）放到第 i 只手的位置，返回名义坐标。"""
    unit = lambda x: np.asarray(x, float) / np.linalg.norm(x)
    hd, pn, elbow, bar = HANDS[kind][i]
    w, hd, pn = np.array(WRIST[kind][i]), unit(hd), unit(pn)
    thumb = np.cross(hd, pn) * (1 if i == 0 else -1)
    if bar is None:                              # 搭膝、托物：手心微拢，罩在膝头上
        axis, r = unit(thumb), unit(-hd * .94 - pn * .34)
    else:
        axis, r = unit(bar) * np.sign(unit(bar) @ thumb or 1), -hd
    axis = axis if i == 0 else -axis             # 左手模是右手沿握轴的镜像，轴须反过来，否则掌心翻到背面
    r = unit(r - axis * (axis @ r))
    k = 1.16 / SIZE
    at = w + hd * .022 - r * .085 * k + (hd * (.034 if pn[1] < -.9 else .008) if bar is None else hd * .006)
    v = at + k * (hand[:, :1] * axis + hand[:, 1:2] * r + hand[:, 2:] * np.cross(axis, r))
    # 腕：从手根收进袖里
    end, back = at + r * .088 * k, unit(np.array(elbow) - w)
    line = np.array([end - r * .012, end + r * .010, end + r * .02 + back * .012, w + back * .06, w + back * .10])
    return v, line, at


def plug(robe, w, elbow):
    """袖口里的石头：石雕袖筒不会掏空。沿袖筒取内壁，塞一块略鼓的实心，口沿内缩，留一圈浅影。"""
    back = np.asarray(elbow, float) - w
    back /= np.linalg.norm(back)
    a = np.cross(back, (0, 1, 0))
    a /= np.linalg.norm(a)
    b, K = np.cross(back, a), 40
    d = robe - w
    s, x, y = d @ back, d @ a, d @ b
    rad, ang = np.hypot(x, y), ((np.arctan2(y, x) / math.tau) % 1 * K).astype(int) % K
    rows = []
    for deep in (.030, .045, .065, .09):
        wall = np.full(K, np.nan)
        for j in range(K):
            near = rad[(abs(s - deep) < .012) & (abs((ang - j + K // 2) % K - K // 2) <= 1) & (rad < .115)]
            if len(near) > 2:
                wall[j] = np.percentile(near, 12)
        rows.append(wall)
    wall = np.array(rows)
    if np.isnan(wall).mean() > .45:
        return None
    for q in wall:
        ok = ~np.isnan(q)
        q[~ok] = np.interp(np.flatnonzero(~ok), np.flatnonzero(ok), q[ok], period=K) if ok.any() else .05
        q[:] = np.convolve(np.r_[q[-2:], q, q[:2]], np.ones(5) / 5, 'valid') + .006      # 略嵌进袖壁
    t = np.arange(K) * math.tau / K
    ring = lambda q, deep: w + back * deep + (q * np.cos(t))[:, None] * a + (q * np.sin(t))[:, None] * b
    rings = [ring(wall[0] * f, .030 - .016 * math.sqrt(1 - f * f)) for f in (.02, .25, .5, .7, .85, .95)] + [ring(q, z) for q, z in zip(wall, (.030, .045, .065, .09))] + [ring(wall[-1] * .02, .09)]
    n = len(rings)
    return np.concatenate(rings), np.array([(i * K + j, i * K + (j + 1) % K, (i + 1) * K + (j + 1) % K, (i + 1) * K + j) for i in range(n - 1) for j in range(K)])


def thigh(side):
    """搭膝手袖下的大腿面：布在这里断开成坑，垫一块略低于布面的石面。"""
    u, v = np.meshgrid(np.linspace(0, math.tau, 48, endpoint=False), np.linspace(.03, math.pi - .03, 25))
    p = lambda x: np.sign(x) * abs(x) ** .72
    co = np.stack((.225 * side + .145 * p(np.sin(v)) * p(np.cos(u)), .083 + .054 * p(np.cos(v)), .115 + .135 * p(np.sin(v)) * p(np.sin(u))), -1).reshape(-1, 3)
    return co, np.array([(i * 48 + j, i * 48 + (j + 1) % 48, (i + 1) * 48 + (j + 1) % 48, (i + 1) * 48 + j) for i in range(24) for j in range(48)])


def dress(scene, pack='out/v141/zodiac.npz', want=None):
    """渲染时调用：已由 v140_haiyan.statues 换好的石像，再换袍与手；兽首不动。"""
    import bpy
    import v140_rower as rower
    from v140_haiyan import solid
    data = np.load(pack)
    with bpy.data.libraries.load(rower.ASSET) as (src, dst):
        dst.objects = [n for n in src.objects if 'rower hand' in n]
    model = {}
    for o in dst.objects:
        q = np.empty(len(o.data.vertices) * 3, 'f')
        o.data.vertices.foreach_get('co', q)
        model[int(o.name[-1])] = q.reshape(-1, 3).astype(float), [tuple(f.vertices) for f in o.data.polygons]
    for name in sorted({k.split('/')[0] for k in data.files}):
        kind, part = (str(x) for x in data[name + '/kind'])
        path = Path(FOLDER) / f'{kind}.npz'
        if part != 'body' or not path.exists() or want and kind not in want:
            continue
        old, m, new = scene.objects['V14 ' + name], data[name + '/frame'], np.load(path)
        mat = old.data.materials[0]
        world = lambda p: p @ m[:, :3].T + m[:, 3]
        tint = np.empty(len(old.data.vertices) * 4, 'f')
        old.data.color_attributes['Tint'].data.foreach_get('color', tint)
        tint = np.median(tint.reshape(-1, 4), 0)

        def finish(o, shade):
            n = len(o.data.vertices)
            o.data.color_attributes.new('Tint', 'FLOAT_COLOR', 'POINT').data.foreach_set('color', np.tile(tint, n).astype('f'))
            o.data.attributes.new('Relief', 'FLOAT', 'POINT').data.foreach_set('value', np.broadcast_to(np.asarray(shade, 'f'), n).astype('f').copy())
            return o
        dip = new['relief'] / .0055
        robe = finish(solid(scene, f'V160 robe {kind}', world(new['co'].astype(float)), new['face'], mat), 1.14 - .58 * np.clip(dip, 0, 1) + .16 * np.clip(-dip, 0, 1))
        robe.modifiers.new('fine', 'SUBSURF').render_levels = 1
        p, tri, lab = load(data, name)
        ids, count = np.unique(lab, return_counts=True)
        keep = [i for i, c in zip(ids, count) if c < count.max() and not (kind in HANDS and 4800 < c < 6800)]
        if keep and kind not in HELD:                               # 剑尖、笔杆、折扇等持物照旧
            f = tri[np.isin(lab[tri[:, 0]], keep)]
            used = np.unique(f)
            back = np.zeros(len(p), int)
            back[used] = np.arange(len(used))
            finish(solid(scene, f'V160 prop {kind}', world(p[used]), back[f], mat), 1.1)
        for i in (0, 1) if kind in HANDS else ():
            stone = plug(new['co'].astype(float), np.array(WRIST[kind][i]), HANDS[kind][i][2])
            if stone:
                finish(solid(scene, f'V160 cuff {kind} {i}', world(stone[0]), stone[1], mat), .92)
            if abs(WRIST[kind][i][0]) == .2 and HANDS[kind][i][3] is None:
                co, f = thigh(2 * i - 1)
                finish(solid(scene, f'V160 thigh {kind} {i}', world(co), f, mat), .95)
            q, f = model[1 - i]                  # 手模 0 为左手，1 为右手
            v, line, at = grip(kind, i, q)
            o = finish(solid(scene, f'V160 hand {kind} {i}', world(v), np.array([x if len(x) == 4 else (*x, x[-1]) for x in f]) if len({len(x) for x in f}) > 1 else np.array(f), mat), 1.08)
            o.data.validate()
            o.modifiers.new('fine', 'SUBSURF').render_levels = 2
            t, u = np.linspace(0, len(line) - 1, 24), np.arange(len(line))
            core = np.stack([np.interp(t, u, line[:, j]) for j in range(3)], 1)
            for _ in range(6):
                core[1:-1] = (core[:-2] + 2 * core[1:-1] + core[2:]) / 4
            a, b = rower.tube(core, .0225, 20)
            for j, (path_, r0, r1) in enumerate(HELD.get(kind, ()) if i == 0 else ()):
                rod = at + np.array(path_)
                n = max(len(rod), 9)
                rod = np.stack([np.interp(np.linspace(0, 1, n), np.linspace(0, 1, len(rod)), rod[:, c]) for c in range(3)], 1)
                pv, pf = rower.tube(rod, np.linspace(r0, r1, n)[:, None, None], 20)
                first, last = pv[:20], pv[-20:]              # 封两端：各加一圈收到中心
                pv = np.vstack((rod[0] + (first - rod[0]) * .02, pv, rod[-1] + (last - rod[-1]) * .02))
                pf = np.array([(q * 20 + g, q * 20 + (g + 1) % 20, (q + 1) * 20 + (g + 1) % 20, (q + 1) * 20 + g) for q in range(n + 1) for g in range(20)])
                x = finish(solid(scene, f'V160 held {kind} {j}', world(pv), pf, mat), 1.05)
                x.data.validate()
            finish(solid(scene, f'V160 wrist {kind} {i}', world(a), np.array(b), mat), 1.0)
        old.hide_render = old.hide_viewport = True
    print('STATUE_DRESS', [o.name for o in scene.objects if o.name.startswith('V160 robe')], flush=True)


if __name__ == '__main__':
    bake(sys.argv[2], sys.argv[3], sys.argv[4:])
