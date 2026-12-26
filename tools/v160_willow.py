"""V16.0 岸边垂柳：换掉平顶伞形的扫描树（那是非洲、热带树种）。园中湖岸多柳，树形为程序生成的示意，不对应某一株。
主干微斜、分几股上扬，末端垂下细枝，枝上互生窄叶；叶片透光。grow(种子) → 三份网格（木、枝、叶），高约 1，根在原点。"""
import math
import numpy as np


def tube(core, r, k):
    """变径圆管。"""
    d = np.gradient(core, axis=0)
    d /= np.linalg.norm(d, axis=1, keepdims=True) + 1e-9
    e = np.cross(d, np.where(abs(d[:, 2:]) > .9, (1., 0, 0), (0, 0, 1.)))
    e /= np.linalg.norm(e, axis=1, keepdims=True) + 1e-9
    g, a = np.cross(d, e), np.arange(k) * math.tau / k
    v = core[:, None] + np.asarray(r)[:, None, None] * (np.cos(a)[None, :, None] * e[:, None] + np.sin(a)[None, :, None] * g[:, None])
    i, j = np.meshgrid(np.arange(len(core) - 1), np.arange(k), indexing='ij')
    f = np.stack((i * k + j, i * k + (j + 1) % k, (i + 1) * k + (j + 1) % k, (i + 1) * k + j), -1).reshape(-1, 4)
    return v.reshape(-1, 3), f


def grow(seed, strands=1150):
    rng = np.random.default_rng(seed)
    wood, tips = [], []

    def limb(at, way, length, r0, level):
        n = 14 if level < 2 else 9
        p, d = [np.array(at, float)], np.array(way, float)
        for i in range(n - 1):
            up = (.10, .05, -.05)[level]                      # 干向上，侧枝末段下弯
            d = d + rng.normal(0, .10 + .03 * level, 3) + (0, 0, up - (.09 * level * i / n))
            d /= np.linalg.norm(d)
            p.append(p[-1] + d * length / (n - 1))
        p = np.array(p)
        r = r0 * np.linspace(1, (.42, .10, .15)[level], n) ** (1, 1.15, 1)[level]
        if level == 0:
            r[0] *= 1.45
            r[1] *= 1.12
        wood.append(tube(p, r, (12, 8, 5)[level]))
        if level == 2:
            tips.append(p)
            return
        tips.append(p[-5 if level else -3:])                # 主枝梢头也垂枝，不留光杆
        if level:
            tips.append(np.repeat(p[-3:], 3, 0))
        kids = (rng.integers(5, 7), rng.integers(8, 11))[level]
        a0 = rng.uniform(0, math.tau)
        for k in range(kids):
            s = (.55 + .45 * k / (kids - 1)) if level == 0 else rng.uniform(.2, 1)
            q = p[min(n - 1, int(s * (n - 1)))]
            a = a0 + k * 2.4 + rng.normal(0, .3)
            rise = rng.uniform(1.0, 1.7) + (1.6 if level == 0 and k == kids - 1 else 0) if level == 0 else rng.uniform(.15, 1.1)
            limb(q, np.array((math.cos(a), math.sin(a), rise)) / math.hypot(1, rise), length * rng.uniform(*((.85, 1.30), (.38, .62))[level]), r0 * (.52, .40)[level], level + 1)
    lean = rng.uniform(0, math.tau)
    limb((0, 0, 0), (.16 * math.cos(lean), .16 * math.sin(lean), 1), .40, .024, 0)
    # 垂枝：从侧枝各处挂下，先略外探再下垂，长短不齐
    P = np.concatenate(tips)
    P = P[P[:, 2] > .36]
    root = P[rng.integers(len(P), size=strands)] + rng.normal(0, .006, (strands, 3))
    out = root[:, :2] - P[:, :2].mean(0)
    out /= np.linalg.norm(out, axis=1, keepdims=True) + 1e-6
    drop = np.minimum(rng.gamma(2.6, .085, strands) + .05, root[:, 2] - rng.uniform(.10, .34, strands)).clip(.05)
    k = 9
    u = np.linspace(0, 1, k)[None, :, None]
    reach = (rng.uniform(.015, .075, strands)[:, None] * 1)[..., None]
    way = np.concatenate((out + rng.normal(0, .5, (strands, 2)), np.zeros((strands, 1))), 1)[:, None]
    line = root[:, None] + way * reach * (1 - np.exp(-u * 4)) + (0, 0, 1) * (.016 * np.sin(np.pi * np.minimum(1, u * 3)) - drop[:, None, None] * u ** 1.25)
    line = line + rng.normal(0, .0022, line.shape) * u
    twig = [tube(c, np.linspace(.0011, .0005, k), 3) for c in line]
    # 叶：窄长，沿枝两侧下指
    each = np.maximum(6, (drop * 190).astype(int))
    who = np.repeat(np.arange(strands), each)
    t = rng.uniform(.04, 1, len(who))
    x = t * (k - 1)
    i = np.minimum(x.astype(int), k - 2)
    at = line[who, i] + (line[who, i + 1] - line[who, i]) * (x - i)[:, None]
    a = rng.uniform(0, math.tau, len(who))
    d = np.stack((np.cos(a), np.sin(a), -rng.uniform(.9, 2.6, len(who))), 1)
    d /= np.linalg.norm(d, axis=1, keepdims=True)
    s = np.cross(d, rng.normal(size=d.shape))
    s /= np.linalg.norm(s, axis=1, keepdims=True)
    L = rng.uniform(.0085, .0150, len(who))[:, None]
    w = L * .105
    leaf = np.stack((at, at + d * L * .42 + s * w, at + d * L, at + d * L * .42 - s * w), 1).reshape(-1, 3)
    leaves = leaf, np.arange(len(leaf)).reshape(-1, 4)

    def join(rows):
        n = np.cumsum([0] + [len(v) for v, _ in rows])
        return np.concatenate([v for v, _ in rows]), np.concatenate([f + b for (_, f), b in zip(rows, n)])
    return join(wood), join(twig), leaves


def materials(bpy, tint=(.085, .115, .034)):
    def plain(name, color, rough):
        m = bpy.data.materials.new('V160 ' + name)
        m.use_nodes = True
        b = m.node_tree.nodes['Principled BSDF']
        b.inputs['Base Color'].default_value, b.inputs['Roughness'].default_value = (*color, 1), rough
        return m
    bark, twig, leaf = plain('willow bark', (.085, .068, .052), .9), plain('willow twig', (.10, .095, .035), .7), plain('willow leaf', tint, .55)
    t = leaf.node_tree
    bs, out = t.nodes['Principled BSDF'], t.nodes['Material Output']
    tr, mx, geo, hue = (t.nodes.new('ShaderNode' + k) for k in ('BsdfTranslucent', 'MixShader', 'NewGeometry', 'HueSaturation'))
    ran = t.nodes.new('ShaderNodeMapRange')
    ran.inputs['To Min'].default_value, ran.inputs['To Max'].default_value = .65, 1.4
    t.links.new(geo.outputs['Random Per Island'], ran.inputs[0])
    t.links.new(ran.outputs[0], hue.inputs['Value'])
    hue.inputs['Color'].default_value = (*tint, 1)
    t.links.new(hue.outputs[0], bs.inputs['Base Color'])
    gain = t.nodes.new('ShaderNodeVectorMath')
    gain.operation, gain.inputs[1].default_value = 'MULTIPLY', (1.7, 1.7, .9)
    t.links.new(hue.outputs[0], gain.inputs[0])
    t.links.new(gain.outputs[0], tr.inputs[0])
    mx.inputs[0].default_value = .40
    t.links.new(bs.outputs[0], mx.inputs[1])
    t.links.new(tr.outputs[0], mx.inputs[2])
    t.links.new(mx.outputs[0], out.inputs[0])
    return bark, twig, leaf


def kinds(bpy, count=4, **k):
    """→ [(网格, 高)]，各棵共用。"""
    mats, rows = materials(bpy, **k), []
    for s in range(count):
        parts = grow(1744 + s)
        n = np.cumsum([0] + [len(v) for v, _ in parts])
        me = bpy.data.meshes.new(f'V160 willow {s}')
        v = np.concatenate([v for v, _ in parts])
        f = np.concatenate([f + b for (_, f), b in zip(parts, n)])
        me.vertices.add(len(v))
        me.vertices.foreach_set('co', v.astype('f').ravel())
        me.loops.add(f.size)
        me.loops.foreach_set('vertex_index', f.astype('i4').ravel())
        me.polygons.add(len(f))
        me.polygons.foreach_set('loop_start', np.arange(0, f.size, 4, dtype='i4'))
        me.polygons.foreach_set('material_index', np.repeat(np.arange(3), [len(f) for _, f in parts]).astype('i4'))
        me.update(calc_edges=True)
        for m in mats:
            me.materials.append(m)
        me.shade_smooth()
        rows.append((me, float(v[:, 2].max())))
        print('WILLOW', s, len(v), 'high', round(rows[-1][1], 2), 'wide', np.ptp(v, axis=0).round(2)[:2], flush=True)
    return rows


def replace(bpy, scene, old, heights=(8.5, 12.5), seed=6, keep=1.):
    """按原树树根位置换种；old 为原树物体。"""
    rng, pool, new = np.random.default_rng(seed), kinds(bpy), []
    for i, o in enumerate(sorted(old, key=lambda o: o.name)):
        m = np.array(o.matrix_world)
        v = np.empty(len(o.data.vertices) * 3, 'f')
        o.data.vertices.foreach_get('co', v)
        v = v.reshape(-1, 3) @ m[:3, :3].T + m[:3, 3]
        low = v[:, 2].min()
        foot = v[v[:, 2] < low + .25].mean(0)
        o.hide_render = o.hide_viewport = True
        if rng.random() > keep:                              # 留出透光的空当
            continue
        me, tall = pool[i % len(pool)]
        x = bpy.data.objects.new('V160 willow', me)
        k = rng.uniform(*heights) / tall
        x.scale, x.location, x.rotation_euler[2] = (k * rng.uniform(.9, 1.1), k * rng.uniform(.9, 1.1), k), (foot[0], foot[1], low - .05), rng.uniform(0, math.tau)
        scene.collection.objects.link(x)
        new.append(x)
    print('WILLOWS', len(new), flush=True)
    return new
