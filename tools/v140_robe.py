"""V14 行人袍服：连续袍身加布料解算，替换旧的硬筒袍子；鞋裤换成布靴。头沿用 v1333，步态见 v140_gait。
python v140_robe.py <缓存目录> <0 高个 | 1 矮个> <起始帧> <帧数>      帧号按步态时钟（24 fps）"""
import math, sys, types
from pathlib import Path
import bpy
import numpy as np
sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.modules.setdefault('dashuifa_v6', types.SimpleNamespace(mesh=None))
import v140_gait as gaits

# 高度、半宽、半厚、前后中心
BODY = np.array(((.15, .270, .222, 0), (.36, .252, .204, 0), (.65, .220, .170, .002), (.90, .180, .137, .010), (1.0, .166, .124, .012), (1.12, .177, .130, .018),
                 (1.25, .186, .126, .028), (1.315, .158, .104, .038), (1.36, .108, .080, .045), (1.395, .064, .062, .051), (1.44, .056, .057, .054)))
HEM, WAIST = .165, 1.003


def arm(side):
    return [np.array(p) for p in ((side * .148, .030, 1.292), (side * .232, -.004, 1.085), (side * .150, .150, 1.040), (side * .035, .228, 1.045))]


def body_sdf(p, grow=0, ripple=0):
    w, d, y = (np.interp(p[..., 2], BODY[:, 0], BODY[:, i]) for i in (1, 2, 3))
    a = np.arctan2((p[..., 1] - y) / d, p[..., 0] / w)
    loose = np.clip((.95 - p[..., 2]) / .7, 0, 1)
    fold = ripple * loose * (np.sin(11 * a + .8) + .6 * np.sin(17 * a + 2.1) + .4 * np.sin(5 * a))
    r = np.hypot(p[..., 0] / (w + grow + fold), (p[..., 1] - y) / (d + grow + fold))
    return (r - 1) * np.minimum(w, d)


def capsule(p, a, b, ra, rb):
    v = b - a
    t = np.clip(((p - a) @ v) / (v @ v), 0, 1)
    return np.linalg.norm(p - a - t[..., None] * v, axis=-1) - (ra + (rb - ra) * t)


def smin(a, b, k):
    h = np.clip(.5 + .5 * (b - a) / k, 0, 1)
    return b + (a - b) * h - k * h * (1 - h)


def surface(step, grow, ripple, radii):
    lo = np.array((-.36, -.32, .10))
    n = np.ceil((np.array((.36, .36, 1.47)) - lo) / step).astype(int)
    p = np.stack(np.meshgrid(*(lo[i] + step * np.arange(n[i]) for i in range(3)), indexing='ij'), -1).astype('f')
    f = body_sdf(p, grow, ripple)
    for side in (-1, 1):
        a = arm(side)
        limb = np.minimum.reduce([capsule(p, a[i], a[i + 1], radii[i], radii[i + 1]) for i in range(3)])
        f = smin(f, limb, .034)
    v, q, used = net(f, lo, step)
    return v, q, used[:, 2] * step + lo[2]


def net(f, lo, step):
    # 表面网格提取（surface nets）：每个跨面的格子一个顶点，每条跨面的边一个四边形
    inside = f < 0
    corner = [(i, j, k) for i in (0, 1) for j in (0, 1) for k in (0, 1)]
    cell = tuple(m - 1 for m in f.shape)

    def at(grid, c):
        return grid[c[0]:c[0] + cell[0], c[1]:c[1] + cell[1], c[2]:c[2] + cell[2]]
    total, weight = np.zeros((*cell, 3), 'f'), np.zeros(cell, 'f')
    for i, a in enumerate(corner):
        for b in corner[i + 1:]:
            if sum(abs(x - y) for x, y in zip(a, b)) != 1:
                continue
            fa, fb = at(f, a), at(f, b)
            cross = at(inside, a) != at(inside, b)
            t = np.where(cross, fa / np.where(cross, fa - fb, 1), 0)[..., None]
            total += cross[..., None] * (np.array(a, 'f') + t * (np.array(b, 'f') - np.array(a, 'f')))
            weight += cross
    index = -np.ones(cell, int)
    used = np.argwhere(weight > 0)
    index[tuple(used.T)] = np.arange(len(used))
    v = lo + step * (used + total[tuple(used.T)] / weight[tuple(used.T)][:, None])
    quads = []
    for axis in range(3):
        n1 = np.roll(np.eye(3, dtype=int)[0], (axis + 1) % 3)
        n2 = np.roll(np.eye(3, dtype=int)[0], (axis + 2) % 3)
        nxt = np.roll(inside, -1, axis)
        e = np.argwhere((inside != nxt)[1:-1, 1:-1, 1:-1]) + 1
        quads.append(np.stack([index[tuple((e - d).T)] for d in (n1 * 0, n1, n1 + n2, n2)], 1))
    q = np.concatenate(quads)
    assert (q >= 0).all()
    return v.astype('f'), q, used


# 鞋底轮廓：到踝的前后距离、内侧半宽、外侧半宽（内侧较直、外侧略鼓）
LAST = np.array(((-.082, .004, .004), (-.076, .020, .020), (-.062, .029, .029), (-.035, .032, .033), (0, .030, .034), (.040, .034, .038), (.082, .043, .043),
                 (.115, .042, .040), (.142, .035, .031), (.160, .023, .019), (.170, .009, .008), (.172, .002, .002)))
SPLAY = .19                                      # 脚尖外撇约 11 度


def boot(side):
    """布靴：鞋面连靴筒一件、白色厚底一件，返回 (点, 面) 两组，原点在踝正下方地面。样式为示意，待核。"""
    lo, step = np.array((-.075, -.115, .010)), .0036
    n = np.ceil((np.array((.075, .185, .315)) - lo) / step).astype(int)
    x, y, z = np.meshgrid(*(lo[i] + step * np.arange(n[i]) for i in range(3)), indexing='ij')
    inner, outer = (np.interp(y, LAST[:, 0], LAST[:, i]) for i in (1, 2))
    w = np.where(x * side < 0, inner, outer)
    top = np.interp(y, (-.082, -.074, -.06, -.03, .02, .055, .09, .13, .172), (.052, .072, .094, .108, .110, .090, .067, .050, .034))
    base = .016
    h = np.maximum(z - base, 0) / (top - base)
    foot = ((abs(x) / np.maximum(w, .003)) ** 2.4 + h ** 2.6) ** (1 / 2.5) - 1
    foot = np.maximum(foot * np.minimum(w, .035), np.maximum(-.082 - y, y - .172))
    foot = np.maximum(foot, base - z)
    # 靴筒：踝处收细，小腿肚靠后鼓起，前后略扁
    zs = (.05, .085, .115, .16, .22, .29, .36, .40)
    rx, ry, cy = np.interp(z, zs, (.033, .036, .037, .040, .044, .047, .048, .048)), np.interp(z, zs, (.049, .049, .047, .047, .050, .052, .052, .052)), np.interp(z, zs, (-.026, -.025, -.019, -.012, -.010, -.010, -.008, -.006))
    a = np.arctan2(y - cy, x)
    fold = .0016 * np.exp(-((z - .125) / .035) ** 2) * np.sin((z + .012 * np.sin(a * 2 + side)) * 260) + .0012 * np.sin(5 * a + z * 24)
    shaft = (np.hypot(x / rx, (y - cy) / ry) - 1) * np.minimum(rx, ry) - fold
    shaft = np.maximum(shaft, np.maximum(.06 - z, z - .30))
    v, q, _ = net(smin(foot, shaft, .024).astype('f'), lo, step)
    # 厚底：上下两圈略外扩，侧面直
    ys = np.interp(np.linspace(0, 1, 60), np.linspace(0, 1, len(LAST)), LAST[:, 0])
    left, right = (np.interp(ys, LAST[:, 0], LAST[:, i]) + .0035 for i in ((1, 2) if side > 0 else (2, 1)))
    yy = ys + .0035 * np.interp(ys, (-.082, 0, .172), (-1, 0, 1))
    t = np.linspace(0, 1, 9)
    rows = []
    for height, shrink in ((0, .0016), (.0022, 0), (.0205, 0), (.0225, .0014)):
        rows.append(np.stack((-(left - shrink)[:, None] * (1 - t) + (right - shrink)[:, None] * t, np.broadcast_to(yy[:, None], (60, 9)), np.full((60, 9), height)), -1))
    sv = np.concatenate([r.reshape(-1, 3) for r in rows])
    k, sq = lambda r, i, j: r * 540 + i * 9 + j, []
    for r in (0, 3):
        sq += [(k(r, i, j), k(r, i, j + 1), k(r, i + 1, j + 1), k(r, i + 1, j)) for i in range(59) for j in range(8)]
    for r in range(3):
        for j in (0, 8):
            sq += [(k(r, i, j), k(r, i + 1, j), k(r + 1, i + 1, j), k(r + 1, i, j)) for i in range(59)]
        for i in (0, 59):
            sq += [(k(r, i, j), k(r, i, j + 1), k(r + 1, i, j + 1), k(r + 1, i, j)) for j in range(8)]
    c, s = math.cos(-side * SPLAY), math.sin(-side * SPLAY)
    turn = np.array(((c, -s, 0), (s, c, 0), (0, 0, 1)))
    return (v @ turn.T, q), (sv @ turn.T, sq)


def make(scene, name, v, faces):
    m = bpy.data.meshes.new(name)
    m.from_pydata(np.asarray(v).tolist(), [], [[int(i) for i in q] for q in faces])
    import bmesh
    b = bmesh.new()
    b.from_mesh(m)
    bmesh.ops.recalc_face_normals(b, faces=b.faces)
    b.to_mesh(m)
    b.free()
    m.shade_smooth()
    o = bpy.data.objects.new(name, m)
    scene.collection.objects.link(o)
    return o


def leg_mesh():
    """腿脚碰撞体：与布靴、小腿相当的低模，过大会把后摆挂起，返回静止点与面。"""
    parts = []
    k = 14
    for side in (-1, 1):
        x, y = side * .075, 0                      # 实际前后位置由 ankle 决定，这里先放在踝点
        zs = np.array((.075, .16, .30, .45, .60, .74, .86))
        rad = np.array((.052, .063, .076, .088, .098, .106, .108))
        a = np.arange(k) * math.tau / k
        parts.append((side, np.array([(x + r * math.cos(t), y - .010 + r * math.sin(t), z) for z, r in zip(zs, rad) for t in a], 'f'), len(zs), 'leg'))
        ys = np.linspace(-.080, .170, 7)
        parts.append((side, np.array([(x + .044 * math.sqrt(max(.10, 1 - ((yy - .045) / .132) ** 2)) * math.cos(t), y + yy, .046 + .042 * math.sin(t)) for yy in ys for t in a], 'f'), 7, 'foot'))
    return parts, k


def posed_legs(parts, frame, second):
    out = []
    for side, p, _, role in parts:
        ankle = np.array((side * .075, 0, .055))
        out.append((gaits.foot if role == 'foot' else gaits.leg)(p, side, ankle, frame, second))
    return np.concatenate(out)


def bake(out, second, start, count, pre=44):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.fps = 24
    v, faces, row = surface(.0115, .010, .010, (.070, .078, .080, .074))
    mid = v[faces].mean(1)
    keep = (row[faces].min(1) >= HEM) & (mid[:, 2] < 1.418)      # 按整行网格切断，下摆平齐
    faces = faces[keep]
    used = np.unique(faces)
    remap = np.zeros(len(v), int)
    remap[used] = np.arange(len(used))
    v, faces = v[used], remap[faces]
    robe = make(scene, 'robe', v, faces)
    x, y, z = v.T
    shoulder = np.clip((z - 1.27) / .09, 0, 1) * np.clip((.21 - abs(x)) / .05, 0, 1)
    waist = np.clip(1.4 - abs(z - WAIST) / .020, 0, 1) * (body_sdf(v, .010) < .022)
    hand = np.clip((y - .15) / .05, 0, 1) * (z > .93)
    pin = np.maximum.reduce((shoulder, waist, hand))
    group = robe.vertex_groups.new(name='pin')
    for i in np.flatnonzero(pin > .01):
        group.add([int(i)], float(pin[i]), 'REPLACE')
    cloth = robe.modifiers.new('cloth', 'CLOTH')
    s, c = cloth.settings, cloth.collision_settings
    s.quality, s.mass, s.air_damping = 9, .28, 1.4
    s.tension_stiffness = s.compression_stiffness = 22
    s.shear_stiffness, s.bending_stiffness, s.bending_damping = 7, .55, .6
    s.tension_damping = s.compression_damping = s.shear_damping = 8
    s.vertex_group_mass = 'pin'
    s.pin_stiffness = 1
    c.collision_quality, c.distance_min, c.use_self_collision = 4, .005, False
    first = start - pre
    cloth.point_cache.frame_start, cloth.point_cache.frame_end = 1, pre + count
    bv, bf, _ = surface(.022, -.014, 0, (.048, .050, .046, .040))
    body = make(scene, 'body', bv, bf)
    parts, k = leg_mesh()
    lf, base = [], 0
    for _, p, rings, _ in parts:
        lf += [(base + i * k + j, base + i * k + (j + 1) % k, base + (i + 1) * k + (j + 1) % k, base + (i + 1) * k + j) for i in range(rings - 1) for j in range(k)]
        lf += [tuple(base + j for j in range(k))[::-1], tuple(base + (rings - 1) * k + j for j in range(k))]
        base += len(p)
    legs = make(scene, 'legs', posed_legs(parts, first, second), lf)
    legs.shape_key_add(name='Basis')
    for i in range(pre + count):
        key = legs.shape_key_add(name=f'{i}')
        grow = min(1, i / 12)
        still, moving = posed_legs(parts, first, second), posed_legs(parts, first + i, second)
        key.data.foreach_set('co', (still + (moving - still) * grow).astype('f').ravel())
    keys = legs.data.shape_keys
    keys.use_relative = False
    keys.eval_time = keys.key_blocks[1].frame
    keys.keyframe_insert('eval_time', frame=1)
    keys.eval_time = keys.key_blocks[-1].frame
    keys.keyframe_insert('eval_time', frame=pre + count)
    action = keys.animation_data.action
    curves = action.fcurves if hasattr(action, 'fcurves') else action.layers[0].strips[0].channelbag(keys.animation_data.action_slot).fcurves
    for point in curves[0].keyframe_points:
        point.interpolation = 'LINEAR'
    for o in (body, legs):
        o.modifiers.new('hit', 'COLLISION')
        o.collision.thickness_outer, o.collision.cloth_friction, o.collision.damping = .006, 4, .4
    cache = np.empty((count, len(v), 3), 'f')
    for f in range(1, pre + count + 1):
        scene.frame_set(f)
        if f > pre:
            e = robe.evaluated_get(bpy.context.evaluated_depsgraph_get()).data
            e.vertices.foreach_get('co', cache[f - pre - 1].ravel())
    move = np.linalg.norm(np.diff(cache, axis=0), axis=2)
    assert np.isfinite(cache).all() and abs(cache).max() < 2.2
    out.mkdir(parents=True, exist_ok=True)
    np.savez(out / f'robe-{int(second)}.npz', points=cache, faces=faces, rest=v, start=start)
    print('ROBE_DONE', int(second), len(v), 'hem', cache[..., 2].min().round(3), 'step max', move.max().round(3), 'mean', move.mean().round(4), flush=True)


def fabric(color, seed):
    m = bpy.data.materials.new(f'V14 robe {seed}')
    m.use_nodes = True
    t = m.node_tree
    bs = t.nodes['Principled BSDF']
    bs.inputs['Roughness'].default_value = .78
    bs.inputs['Sheen Weight'].default_value, bs.inputs['Sheen Roughness'].default_value = .16, .45
    bs.inputs['Specular IOR Level'].default_value = .28
    at = t.nodes.new('ShaderNodeAttribute')
    at.attribute_name = 'rest'
    tone = t.nodes.new('ShaderNodeTexNoise')
    tone.inputs['Scale'].default_value, tone.inputs['Detail'].default_value = 5, 7
    ramp = t.nodes.new('ShaderNodeValToRGB')
    for e, k in zip(ramp.color_ramp.elements, (.62, 1.3)):
        e.color = (*(np.array(color) * k), 1)
    ramp.color_ramp.elements[0].position, ramp.color_ramp.elements[1].position = .3, .72
    weave = t.nodes.new('ShaderNodeTexNoise')
    weave.inputs['Scale'].default_value, weave.inputs['Detail'].default_value = 330, 2
    bump = t.nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value, bump.inputs['Distance'].default_value = .35, .0012
    for a, b in ((at.outputs['Vector'], tone.inputs['Vector']), (at.outputs['Vector'], weave.inputs['Vector']), (tone.outputs[0], ramp.inputs[0]),
                 (ramp.outputs[0], bs.inputs['Base Color']), (weave.outputs[0], bump.inputs['Height']), (bump.outputs[0], bs.inputs['Normal'])):
        t.links.new(a, b)
    return m


OLD = ('continuous garment', 'cuff facing', 'draped sash', 'fitted hem', 'fitted sash', 'sash knot', 'collar seam', 'cloth fastening', 'resting', 'hair bun', 'side hair roll', 'hair pin', 'loose trousers', 'layered sole', 'cloth shoe')


def dress(scene, cache):
    """换装并返回按步态帧号更新的函数。根节点朝向和前进由调用方负责。"""
    actors = []
    for root in sorted((o for o in scene.objects if o.get('actor_root')), key=lambda o: o.name):
        second = root.scale.x < .99
        dark = next(o for o in root.children if 'shoe' in o.name).data.materials[0]
        data = np.load(Path(cache) / f'robe-{int(second)}.npz')
        parts = []
        for o in list(root.children):
            if o.type != 'MESH':
                o.hide_render = True              # 旧的人物补光会让背影发亮
                continue
            if any(k in o.name for k in OLD):
                bpy.data.objects.remove(o)
                continue
            p = np.empty(len(o.data.vertices) * 3, 'f')
            o.data.attributes['actor_rest'].data.foreach_get('vector', p)
            parts.append((o, p.reshape(-1, 3), o.get('actor_role', 'body')))
        robe = make(scene, f'V14 robe {int(second)}', data['rest'], data['faces'])
        at = robe.data.attributes.new('rest', 'FLOAT_VECTOR', 'POINT')
        at.data.foreach_set('vector', data['rest'].ravel())
        robe.data.materials.append(fabric(((.030, .042, .058), (.092, .058, .040))[second], int(second)))
        robe.modifiers.new('fine', 'SUBSURF').render_levels = 1
        a = np.arange(96) * math.tau / 96

        def ring(name, zs, extra):
            w, d, y = (np.interp(zs, BODY[:, 0], BODY[:, i]) for i in (1, 2, 3))
            pts = np.stack(((w + extra)[:, None] * np.cos(a), y[:, None] + (d + extra)[:, None] * np.sin(a), np.broadcast_to(zs[:, None], (len(zs), 96))), -1).reshape(-1, 3)
            o = make(scene, name, pts, [(i * 96 + j, i * 96 + (j + 1) % 96, (i + 1) * 96 + (j + 1) % 96, (i + 1) * 96 + j) for i in range(len(zs) - 1) for j in range(96)])
            o.data.materials.append(dark)
            o.parent = root
            parts.append((o, pts.astype('f'), 'body'))
        for side in (-1, 1):
            for (v, q), name, cloth in zip(boot(side), ('boot', 'sole'), (fabric((.020, .021, .025), 11), fabric((.40, .37, .31), 12))):
                v = v + np.array((side * .075, 0, 0))
                o = make(scene, f'V14 {name}', v, q)
                o.data.attributes.new('rest', 'FLOAT_VECTOR', 'POINT').data.foreach_set('vector', v.astype('f').ravel())
                o.data.materials.append(cloth)
                if name == 'sole':
                    o.data.shade_flat()
                o['side'], o['ankle'], o.parent = side, (side * .075, 0, .055), root
                parts.append((o, v.astype('f'), 'boot'))
        ring('V14 sash', np.linspace(WAIST - .019, WAIST + .019, 9), .0125 + .002 * np.sin(np.linspace(0, math.pi, 9)))
        ring('V14 collar', np.linspace(1.398, 1.438, 5), np.full(5, .007))
        # 瓜皮帽与发辫：清代男子常见样式，作示意，具体身份与冠服待核
        u, h = np.meshgrid(a, np.linspace(0, 1, 26))
        seam = 1 - .020 * np.exp(-((((u / math.tau * 6) % 1) - .5) / .06) ** 2) * np.clip(h * 5 - 1, 0, 1)
        rim = np.where(h < .22, .985, .96) * np.cos(np.clip((h - .16) / .84, 0, 1) * math.pi / 2) ** .72 * seam
        cap = np.stack((.103 * rim * np.cos(u), .068 + .113 * rim * np.sin(u), 1.592 + .105 * h + .012 * np.sin(u)), -1).reshape(-1, 3)
        o = make(scene, 'V14 cap', cap, [(i * 96 + j, i * 96 + (j + 1) % 96, (i + 1) * 96 + (j + 1) % 96, (i + 1) * 96 + j) for i in range(25) for j in range(96)])
        o.data.materials.append(fabric((.012, .012, .014), 7))
        at = o.data.attributes.new('rest', 'FLOAT_VECTOR', 'POINT')
        at.data.foreach_set('vector', cap.astype('f').ravel())
        o.parent = root
        parts.append((o, cap.astype('f'), 'body'))
        hair = next(o for o, _, _ in parts if 'scalp' in o.name).data.materials[0]
        braid = make(scene, 'V14 braid', np.zeros((3 * 90 * 8, 3)), [(b * 720 + i * 8 + j, b * 720 + i * 8 + (j + 1) % 8, b * 720 + (i + 1) * 8 + (j + 1) % 8, b * 720 + (i + 1) * 8 + j)
                                                                   for b in range(3) for i in range(89) for j in range(8)])
        braid.data.materials.append(hair)
        braid.parent = root
        robe.parent = root
        actors.append((root, second, parts, robe, data['points'], int(data['start']), braid, data['rest']))

    def update(frame):
        for root, second, parts, robe, points, start, braid, rest in actors:
            i = frame - start
            assert 0 <= i <= len(points) - 1, (frame, start, len(points))
            i0 = min(int(i), len(points) - 2)
            cloth = points[i0] + (points[i0 + 1] - points[i0]) * (i - i0)
            # 三股辫贴着后背垂下，末梢随步子摆
            u = np.linspace(0, 1, 90)
            z = 1.545 - .66 * u
            x = u ** 1.5 * (gaits.braid(frame, second) if hasattr(gaits, 'braid') else .020 * math.sin(math.tau * gaits.cycle(frame, second) - 1.1))
            spine = cloth[(cloth[:, 1] < .02) & (abs(cloth[:, 0]) < .06) & (cloth[:, 2] > .8)]
            d2 = (z[:, None] - spine[None, :, 2]) ** 2 + (x[:, None] - spine[None, :, 0]) ** 2
            w = np.exp(-d2 / (2 * .02 ** 2)) + 1e-12
            y = np.minimum((w * spine[:, 1]).sum(1) / w.sum(1) - .022, np.interp(z, (1.40, 1.46, 1.55), (1, -.012, -.030)))
            y = np.where(z > 1.40, np.interp(z, (1.40, 1.46, 1.55), (y[np.argmin(abs(z - 1.39))], -.022, -.030)), y)
            y = np.convolve(np.pad(y, 5, 'edge'), np.ones(11) / 11, 'valid') - np.where(abs(z - WAIST) < .05, .006, 0)
            thick = np.interp(u, (0, .1, .8, .93, 1), (.012, .0125, .0085, .006, .002))
            b = np.arange(3)[:, None] * math.tau / 3 + u * 58
            core = np.stack((x + thick * np.sin(b), y + thick * .55 * np.sin(2 * b), np.broadcast_to(z, b.shape)), -1)
            turn = np.arange(8) * math.tau / 8
            tube = core[:, :, None] + (thick[None, :, None] * .72)[..., None] * np.stack((np.cos(turn), np.sin(turn), np.zeros(8)), -1)
            braid.data.vertices.foreach_set('co', gaits.body(tube.reshape(-1, 3), frame, second).astype('f').ravel())
            braid.data.update()
            robe.data.vertices.foreach_set('co', (gaits.cloth(cloth, rest, frame, second) if hasattr(gaits, 'cloth') else gaits.body(cloth, frame, second)).astype('f').ravel())
            robe.data.update()
            for o, p, role in parts:
                if role == 'boot':
                    q = gaits.boot(p, int(o['side']), np.array(o['ankle']), frame, second)
                else:
                    q = gaits.body(p, frame, second)
                o.data.vertices.foreach_set('co', q.astype('f').ravel())
                o.data.update()
    return update


if __name__ == '__main__':
    bake(Path(sys.argv[1]).absolute(), bool(int(sys.argv[2])), int(sys.argv[3]), int(sys.argv[4]))
