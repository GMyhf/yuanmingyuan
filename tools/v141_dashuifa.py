"""V14.1 大水法：在万同学的三机位工程（tools/film9，Morning-Cut.blend，只读）上补鹿角八柱、狮首和七层水帘。
依据 refs/ref9.png《大水法正面》铜版画：鹿角上方约八根并列水柱近乎直上，散落在鹿四周；龛内上方一狮首，下为七排分股的水舌，
越往下越宽；鹿座旁一圈短喷画中也有，原模型保留。靠内几股外倾约十度是为露出狮首，属艺术处理。水柱高度按画中与鹿身的比例估为一米半左右，狮首样式借园中石狮，均为推演。
python v141_dashuifa.py <输出目录> <宽> <采样> <镜 7|8|9> <帧…|--queue>   帧号为 film9 时间线（108–335）"""
import json
import math
import sys
import time
from pathlib import Path
import numpy as np

SCENE = 'out/v141/film9/Morning-Cut.blend'
LION = 'out/v141/lion'
VIEW = {7: 'carving', 8: 'detail', 9: 'wide'}
G, WATER, TIERS = 9.81, -8.119, 7
MOUTH, SIZE = np.array((0, 55.92, -.62)), 2.4              # 狮口位置、放大倍数


def tips(antler):
    """鹿角是曲线物体，每根枝一条样条；末端高过 -3.5 的正好八个，是各杈的角尖。"""
    m = np.array(antler.matrix_world)
    end = [s.points[-1].co[:3] if s.type != 'BEZIER' else s.bezier_points[-1].co[:] for s in antler.data.splines]
    end = np.array(end) @ m[:3, :3].T + m[:3, 3]
    return end[end[:, 2] > -3.5]


def flights(tip, rng):
    """起点、初速、飞行时间。"""
    n = len(tip)
    rise = rng.uniform(1.30, 1.65, n)
    vz = np.sqrt(2 * G * rise)
    time_ = (vz + np.sqrt(vz ** 2 + 2 * G * (tip[:, 2] - WATER))) / G
    out = tip[:, :2] - tip[:, :2].mean(0)
    out /= np.maximum(np.linalg.norm(out, axis=1, keepdims=True), .05)
    lean = out * rng.uniform(.22, .48, (n, 1))
    inner = abs(tip[:, 0]) < .45                             # 内侧几股向两边略倾，回落段让开身后的狮首
    lean[inner, 0] = np.where(tip[inner, 0] < .1, -1, 1) * rng.uniform(.85, 1.05, inner.sum())
    return tip, np.column_stack((lean, vz)), time_


def veils(src, vel, life, born):
    """从全景机位（y≈15.3，z=-5.75）看，水珠显形期间是否会从狮首前穿过。"""
    a = np.linspace(0, 1, 60)[None] * life[:, None]
    x, y = src[:, :1] + vel[:, :1] * a, src[:, 1:2] + vel[:, 1:2] * a
    z = src[:, 2:] + vel[:, 2:] * a - .5 * G * a ** 2
    k = (55.9 - 15.3) / (y - 15.3)
    X, Z = x * k, -5.75 + (z + 5.75) * k
    return ((a > born[:, None]) & (X > -.88) & (X < .70) & (Z > -1.05) & (Z < .42)).any(1)


def columns(start, vel, life, rng):
    """水柱：上升段成束，过顶后变细、断开。"""
    n, sides, strands = 200, 9, 4
    ids = np.repeat(np.arange(len(start)), strands)
    lead = np.arange(len(ids)) % strands == 0
    u = np.linspace(0, 1, n)[None]
    dt = u * (life[ids, None] * .74)
    phase = rng.uniform(0, math.tau, (len(ids), 1))
    apex = (vel[ids, 2] / G)[:, None]
    q = dt / apex                                            # 1 为最高点
    r0 = np.where(lead, .0135, rng.uniform(.004, .007, len(ids)))[:, None]
    ring = np.arange(sides) * math.tau / sides
    path = start[ids, None] + vel[ids, None] * dt[..., None] - np.array((0, 0, .5 * G)) * dt[..., None] ** 2
    faces = np.array([(s * n * sides + i * sides + j, s * n * sides + i * sides + (j + 1) % sides, s * n * sides + (i + 1) * sides + (j + 1) % sides, s * n * sides + (i + 1) * sides + j)
                      for s in range(len(ids)) for i in range(n - 1) for j in range(sides)])

    def at(t):
        run = (dt - t) * math.tau                            # 花纹随水走
        spread = np.clip(q - .15, 0, 2) ** 1.5 * np.where(lead, .035, .085)[:, None]
        c = path.copy()
        c[..., 0] += spread * (np.sin(run * 2.1 + phase) + .5 * np.sin(run * 5.3 + 2 * phase))
        c[..., 1] += spread * (np.cos(run * 1.7 + 2 * phase) + .5 * np.sin(run * 4.7 + phase))
        c[..., 2] += .05 * np.sin(t * 3.1 + phase) * np.minimum(q, 1)
        gap = np.clip(1.7 * (q - .45), 0, 1) * np.clip(1.6 * np.sin(run * 6.1 + 3 * phase) + .9 * np.sin(run * 13 + phase) + .5, 0, 1)
        r = r0 * (1 + .16 * np.sin(run * 7 + phase) + .12 * np.sin(run * 17)) * (1 + .5 * np.clip(q, 0, 1) ** 2) * np.clip(1.9 - q, .05, 1) * (1 - gap)
        r = np.maximum(r, 2e-4)[..., None]
        wob = 1 + .22 * np.sin(run[..., None] * 5 + 3 * ring)
        return np.stack((c[..., 0:1] + r * wob * np.cos(ring), c[..., 1:2] + r * wob * np.sin(ring), np.broadcast_to(c[..., 2:3], (*r.shape[:2], sides))), -1).reshape(-1, 3)
    return at, faces


OCTA = np.array(((1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0), (0, 0, 1), (0, 0, -1)), float)
SIDES = np.array(((0, 2, 4), (2, 1, 4), (1, 3, 4), (3, 0, 4), (2, 0, 5), (1, 2, 5), (3, 1, 5), (0, 3, 5)))


def beads(src, vel, life, born, size, rng):
    """弹道水滴，沿速度方向拉长到半帧快门的位移。born：从何时起显形（秒）。"""
    n = len(src)
    phase = rng.random(n)
    faces = (SIDES + 6 * np.arange(n)[:, None, None]).reshape(-1, 3)

    def at(t):
        a = ((phase + t / life) % 1) * life
        p = src + vel * a[:, None] - np.array((0, 0, .5 * G)) * a[:, None] ** 2
        v = vel - np.array((0, 0, G)) * a[:, None]
        speed = np.linalg.norm(v, axis=1, keepdims=True)
        d = v / np.maximum(speed, 1e-3)
        r = (size * np.clip((a - born) * 14, 0, 1) * np.clip((life - a) * 30, 0, 1))[:, None, None] + 1e-5
        along = (OCTA[None] * d[:, None]).sum(2, keepdims=True)
        long = np.clip(speed / 96, 0, .03)[:, None] * (r > 1e-3)
        return (p[:, None] + OCTA * r + d[:, None] * along * long).reshape(-1, 3)
    return at, faces


def jets(start, vel, life, rng):
    """第 8 镜近景用的水柱：角尖处收细，向上渐粗并散成短缕；断处半径归零，不留细丝；过顶不久即交给水珠。"""
    n, sides, strands = 260, 12, 5
    ids = np.repeat(np.arange(len(start)), strands)
    lead = np.arange(len(ids)) % strands == 0
    apex = (vel[ids, 2] / G)[:, None]
    q = np.linspace(0, 1.3, n)[None] * np.ones_like(apex)
    dt = q * apex
    phase = rng.uniform(0, math.tau, (len(ids), 1))
    r0 = np.where(lead, .0075, rng.uniform(.0025, .0045, len(ids)))[:, None]
    ring = np.arange(sides) * math.tau / sides
    path = start[ids, None] + vel[ids, None] * dt[..., None] - np.array((0, 0, .5 * G)) * dt[..., None] ** 2
    faces = np.array([(s * n * sides + i * sides + j, s * n * sides + i * sides + (j + 1) % sides, s * n * sides + (i + 1) * sides + (j + 1) % sides, s * n * sides + (i + 1) * sides + j)
                      for s in range(len(ids)) for i in range(n - 1) for j in range(sides)])

    def at(t):
        run = (dt - t) * math.tau
        spread = np.clip(q, 0, 2) ** 1.3 * np.where(lead, .012, .05)[:, None]
        c = path.copy()
        c[..., 0] += spread * (np.sin(run * 2.1 + phase) + .4 * np.sin(run * 5.3 + 2 * phase))
        c[..., 1] += spread * (np.cos(run * 1.7 + 2 * phase) + .4 * np.sin(run * 4.7 + phase))
        base = np.clip(q / .06, 0, 1)
        broken = np.clip((q - np.where(lead, .30, .10)[:, None]) * 1.5, 0, 1)
        wave = .5 + .5 * np.sin(run * 9.1 + 3 * phase + 1.3 * np.sin(run * 3.7 + phase))
        body = np.clip((wave - broken * .85) * 5, 0, 1)      # 为零处真正断开
        r = r0 * (.35 + .65 * base) * (1 + .22 * np.sin(run * 11 + phase) + .14 * np.sin(run * 23 + 2 * phase)) * np.sqrt(body) * np.clip((1.3 - q) * 5, 0, 1)
        r = np.where(r < 8e-4, 0, r)[..., None]
        wob = 1 + .28 * np.sin(run[..., None] * 8 + 3 * ring) + .12 * np.sin(run[..., None] * 19 + 5 * ring)
        return np.stack((c[..., 0:1] + r * wob * np.cos(ring), c[..., 1:2] + r * wob * np.sin(ring), np.broadcast_to(c[..., 2:3], (*r.shape[:2], sides))), -1).reshape(-1, 3)
    return at, faces


def drops(start, vel, rng, count=11000, clumps=420):
    """第 8 镜近景用的水珠：一团一团甩出，同团初速相近；大小按对数正态，细沫多、大滴少；近圆的椭球，不用八面体。"""
    k = rng.integers(0, clumps, count)
    jet, beat = rng.integers(0, 8, clumps), rng.random(clumps)
    push = rng.normal(0, 1, (clumps, 3)) * (.17, .17, .16)
    loose = rng.random(count) < .22                          # 两成散珠填在团与团之间
    size = np.clip(np.exp(rng.normal(math.log(.00125), .72, count)), .0005, .0100)
    jitter = rng.normal(0, 1, (count, 3)) * np.where(loose, .20, .075)[:, None] * (.0022 / np.maximum(size, .0012))[:, None] ** .4
    src, v = start[jet[k]], vel[jet[k]] + push[k] + jitter
    life = (v[:, 2] + np.sqrt(np.maximum(v[:, 2], 0) ** 2 + 2 * G * (src[:, 2] - WATER))) / G
    period = life.max()                                      # 同团同周期，团形才不散
    phase = np.where(loose, rng.random(count), beat[k] + rng.normal(0, .012, count)) % 1
    born = rng.uniform(.30, .62, count)
    lat, sides = np.array((-.92, -.55, 0, .55, .92)), 6
    ang = np.arange(sides) * math.tau / sides
    m = len(lat) * sides
    quad = np.array([(i * sides + j, i * sides + (j + 1) % sides, (i + 1) * sides + (j + 1) % sides, (i + 1) * sides + j) for i in range(len(lat) - 1) for j in range(sides)])
    faces = (quad + m * np.arange(count)[:, None, None]).reshape(-1, 4)

    def at(t):
        a = ((phase + t / period) % 1) * period
        p = src + v * a[:, None] - np.array((0, 0, .5 * G)) * a[:, None] ** 2
        w = v - np.array((0, 0, G)) * a[:, None]
        speed = np.linalg.norm(w, axis=1, keepdims=True)
        d = w / np.maximum(speed, 1e-3)
        side = np.cross(d, (.31, .95, .02))
        side /= np.maximum(np.linalg.norm(side, axis=1, keepdims=True), 1e-6)
        up = np.cross(d, side)
        r = size * np.clip((a - born) * 14, 0, 1) * np.clip((life - a) * 30, 0, 1)
        r = np.where(r < 3e-4, 0, r)[:, None, None]
        half = (r[..., 0] + np.where(r[..., 0] > 0, speed / 300, 0))[..., None]     # 约 1/150 秒快门的拖影，再长就像雨丝
        disk = np.sqrt(1 - lat ** 2)[None, :, None, None] * (side[:, None, None] * np.cos(ang)[None, None, :, None] + up[:, None, None] * np.sin(ang)[None, None, :, None])
        return (p[:, None, None] + disk * r[..., None] + d[:, None, None] * lat[None, :, None, None] * half[..., None]).reshape(-1, 3)
    return at, faces


def sheer(bpy, base, clear=.42):
    """水珠材质：在原微滴上掺一部分全透，拖影不至于像粉笔道。"""
    m = base.copy()
    m.name = 'V141 水珠'
    t = m.node_tree
    end = next(x for x in t.nodes if x.type == 'OUTPUT_MATERIAL' and x.is_active_output)
    old = end.inputs['Surface'].links[0].from_socket
    mix, gone = t.nodes.new('ShaderNodeMixShader'), t.nodes.new('ShaderNodeBsdfTransparent')
    mix.inputs[0].default_value = clear
    t.links.new(old, mix.inputs[1])
    t.links.new(gone.outputs[0], mix.inputs[2])
    t.links.new(mix.outputs[0], end.inputs['Surface'])
    return m


def lips():
    """七层水唇：前沿 y、顶面 z、水帘半宽。原十级台阶的下七级。"""
    return [(54.17 + .3 * i, -7.106 + .85 * i, 1.46 - .085 * i, -8.0 + .85 * i) for i in range(TIERS)]


def cascade(rng):
    """分股水舌：每层八股左右，上层五六股；股间留空，下缘散碎。"""
    m, k = 26, 13
    rows = []
    for i, (y, top, half, low) in enumerate(lips()):
        count = 9 - i // 2
        for j in range(count):
            x = (-1 + (2 * j + 1) / count) * half + rng.normal(0, .018)
            rows.append((x, half / count * rng.uniform(.70, .97), y, top, low, rng.uniform(.30, .40), rng.uniform(0, math.tau)))
    a = np.array(rows)
    X, W, Y, T, L, V, P = (a[:, c, None, None] for c in range(7))
    s = np.linspace(-.12, 1, m)[None, :, None]               # 负段为漫过水唇的平流
    c = np.linspace(-1, 1, k)[None, None]
    faces = np.array([(r * m * k + i * k + j, r * m * k + i * k + j + 1, r * m * k + (i + 1) * k + j + 1, r * m * k + (i + 1) * k + j)
                      for r in range(len(a)) for i in range(m - 1) for j in range(k - 1)])

    def at(t):
        f = np.clip(s, 0, 1)
        wide = W * (1 - .30 * np.sin(f * 2.4) + .05 * np.sin(f * 9 - t * 9 + P))
        x = X + c * wide + .016 * f * np.sin(f * 7 - t * 8 + P)
        z = T + .012 * (1 - c ** 2) - (T - L) * f ** 2 * (1 + .04 * np.sin(3 * c + P + t * 3) * f)
        y = Y - V * f + np.where(s < 0, -s * 2.4, 0) - (.055 + .02 * np.sin(f * 13 - t * 15 + P)) * (1 - c ** 2) * np.sin(np.clip(f * 1.5 + .25, 0, 1) * math.pi / 2)
        return np.stack(np.broadcast_arrays(x, y, z), -1).reshape(-1, 3)
    return at, faces


def spout():
    """狮口出水：一股扁厚的水落到最上一层。"""
    n, k = 40, 14
    f, ring = np.linspace(0, 1, n)[:, None], np.arange(k) * math.tau / k
    fall = MOUTH[2] - lips()[-1][1]
    faces = np.array([(i * k + j, i * k + (j + 1) % k, (i + 1) * k + (j + 1) % k, (i + 1) * k + j) for i in range(n - 1) for j in range(k)])

    def at(t):
        z = MOUTH[2] + .10 * f - (fall + .10) * f ** 2
        y = MOUTH[1] + .10 - .30 * f
        w = .115 - .025 * f + .012 * np.sin(f * 11 - t * 15)
        d = .042 + .012 * np.sin(f * 17 - t * 19 + 1)
        return np.stack((np.cos(ring) * w * (1 + .10 * np.sin(5 * ring + f * 5 - t * 7)), y + np.sin(ring) * d, np.broadcast_to(z, (n, k)) + 0 * ring), -1).reshape(-1, 3)
    return at, faces


def foam(bpy, grain=(26, 6, 3.2)):
    """水帘着色：半透的水夹白沫条纹，条纹随水下落。返回更新函数。"""
    m = bpy.data.materials.new('V141 水舌')
    m.use_nodes = True
    t = m.node_tree
    bs = t.nodes['Principled BSDF']
    geo, move, size, no, ramp = (t.nodes.new('ShaderNode' + x) for x in ('NewGeometry', 'VectorMath', 'VectorMath', 'TexNoise', 'ValToRGB'))
    move.operation, size.operation = 'ADD', 'MULTIPLY'
    size.inputs[1].default_value = grain
    no.inputs['Scale'].default_value, no.inputs['Detail'].default_value = 1, 4
    e = ramp.color_ramp.elements
    e[0].position, e[1].position = .36, .66
    link = t.links.new
    link(geo.outputs['Position'], move.inputs[0])
    link(move.outputs[0], size.inputs[0])
    link(size.outputs[0], no.inputs['Vector'])
    link(no.outputs[0], ramp.inputs[0])
    flip = t.nodes.new('ShaderNodeMapRange')
    flip.inputs['To Min'].default_value, flip.inputs['To Max'].default_value = .92, .12
    link(ramp.outputs[0], flip.inputs['Value'])
    link(flip.outputs[0], bs.inputs['Transmission Weight'])
    bump = t.nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value, bump.inputs['Distance'].default_value = .5, .012
    link(no.outputs[0], bump.inputs['Height'])
    link(bump.outputs[0], bs.inputs['Normal'])
    bs.inputs['Base Color'].default_value, bs.inputs['Roughness'].default_value, bs.inputs['IOR'].default_value = (.88, .92, .93, 1), .12, 1.333
    return m, lambda s: setattr(move.inputs[1], 'default_value', (0, 0, 2.6 * s))


def install(bpy, scene, shot=9):
    from mathutils import Vector

    def add(name, v, faces, mat):
        me = bpy.data.meshes.new(name)
        me.from_pydata(np.asarray(v).tolist(), [], np.asarray(faces).tolist())
        me.materials.append(mat)
        me.shade_smooth()
        o = bpy.data.objects.new(name, me)
        scene.collection.objects.link(o)
        return o
    rng = np.random.default_rng(1512)
    for o in scene.objects:                                  # 撤最上三级和旧水幕，腾出狮首位置
        if o.name.startswith(('跌水 · 台阶.', '跌水 · 水唇.')) and int(o.name[-3:]) >= TIERS or o.name.startswith('喷泉 · 十层叠瀑'):
            o.hide_render = True
    stream, mist = bpy.data.materials['水束 · 透光'], bpy.data.materials['水雾 · 微滴']
    fall, slide = foam(bpy)
    tip = tips(scene.objects['Chased bronze'])
    print('TIPS', len(tip), tip.round(2).tolist(), flush=True)
    assert len(tip) == 8
    start, vel, life = flights(tip, rng)
    live = []

    def moving(name, pair, mat):
        live.append((add(name, pair[0](0), pair[1], mat), pair[0]))
    lift = None
    if shot == 8:                                            # 近景另做；第 7、9 镜沿用原算法，随机数次序不变
        own = np.random.default_rng(88)
        white, lift = foam(bpy, (70, 70, 7))
        moving('V141 鹿角水柱', jets(start, vel, life, own), white)
        moving('V141 鹿角水珠', drops(start, vel, own), sheer(bpy, mist))
    columns_ = columns(start, vel, life, rng)
    if shot != 8:
        moving('V141 鹿角水柱', columns_, stream)
    n = 14000
    i = rng.integers(0, 8, n)
    v = vel[i] + rng.normal(0, 1, (n, 3)) * np.array((.30, .30, .22)) * rng.uniform(.3, 1.6, (n, 1))
    long = (v[:, 2] + np.sqrt(np.maximum(v[:, 2], 0) ** 2 + 2 * G * (start[i, 2] - WATER))) / G
    born = rng.uniform(.18, .75, n)
    keep = np.flatnonzero(~veils(start[i], v, long, born) | (rng.random(n) < .06))[:6000]
    n, i, v, long, born = len(keep), i[keep], v[keep], long[keep], born[keep]
    print('BEADS', n, flush=True)
    if shot != 8:
        moving('V141 鹿角飞沫', beads(start[i], v, long, born, .0016 + .0062 * rng.random(n) ** 2.6, rng), mist)
    n = 9000                                                 # 鹿角水落回池面的溅起
    i = rng.integers(0, 8, n)
    land = start[i] + vel[i] * life[i, None]
    land[:, :2] += rng.normal(0, .30, (n, 2))
    land[:, 2] = WATER + .01
    v = np.column_stack((rng.normal(0, .55, (n, 2)), rng.uniform(.5, 2.0, n)))
    moving('V141 池面溅珠', beads(land, v, 2 * v[:, 2] / G, np.zeros(n), .0018 + .006 * rng.random(n) ** 2, rng), mist)
    moving('V141 七层水舌', cascade(rng), fall)
    moving('V141 狮口出水', spout(), fall)
    n, rows = 9000, lips()                                   # 每层落点的碎沫
    i = rng.integers(0, TIERS, n)
    at = np.array([(half, y - .34, low) for y, top, half, low in rows])[i]
    src = np.column_stack((rng.uniform(-1, 1, n) * at[:, 0], at[:, 1] + rng.normal(0, .05, n), at[:, 2] + .03))
    v = np.column_stack((rng.normal(0, .3, n), rng.normal(-.25, .25, n), rng.uniform(.4, 1.7, n)))
    moving('V141 水帘碎沫', beads(src, v, 2 * v[:, 2] / G, np.zeros(n), .002 + .007 * rng.random(n) ** 2, rng), mist)
    # 狮首
    p, f = np.fromfile(LION + '-v.f32', 'f4').reshape(-1, 3), np.fromfile(LION + '-f.u32', 'u4').reshape(-1, 3)
    p = np.column_stack((p[:, 0], .43 - p[:, 2], p[:, 1] - .865)) * SIZE + MOUTH
    add('V141 狮首', p, f, bpy.data.materials['汉白玉 · 旋草'])
    lamp = bpy.data.lights.new('V141 龛内补光', 'AREA')       # 艺术处理：晨光照不进石龛
    lamp.shape, lamp.size, lamp.size_y, lamp.energy, lamp.color = 'RECTANGLE', 2.2, .5, 110, (1, .88, .74)
    o = bpy.data.objects.new('V141 龛内补光', lamp)
    o.location = (0, 54.05, .62)                          # 额枋下沿内侧，照不到拱石正面
    o.rotation_euler = (Vector((0, 56.0, -2.6)) - o.location).to_track_quat('-Z', 'Y').to_euler()
    o.visible_camera = False
    scene.collection.objects.link(o)

    def update(frame):
        t = frame / 24
        slide(t)
        if lift:
            lift(-1.7 * t)                                   # 水花纹随水柱上行
        for o, at in live:
            o.data.vertices.foreach_set('co', at(t).astype('f').ravel())
            o.data.update()
    return update


def main():
    import bpy
    out, width, spp, n = Path(sys.argv[1]).absolute(), int(sys.argv[2]), int(sys.argv[3]), int(sys.argv[4])
    bpy.ops.wm.open_mainfile(filepath=str(Path(SCENE).absolute()), load_ui=False, use_scripts=False)
    scene = bpy.context.scene
    for marker in list(scene.timeline_markers):              # 标记会按帧切机位
        scene.timeline_markers.remove(marker)
    scene.camera = scene.objects[scene['cam_' + VIEW[n]]]
    update = install(bpy, scene, n)
    prefs = bpy.context.preferences.addons['cycles'].preferences
    kind = 'METAL' if sys.platform == 'darwin' else 'OPTIX'
    prefs.compute_device_type = kind
    prefs.refresh_devices()
    for d in prefs.devices:
        d.use = d.type == kind
    assert any(d.use for d in prefs.devices)
    scene.cycles.device, scene.cycles.samples, scene.cycles.use_denoising = 'GPU', spp, True
    r = scene.render
    r.resolution_x, r.resolution_y, r.resolution_percentage, r.use_persistent_data = width, width * 9 // 16, 100, True
    r.image_settings.file_format, r.image_settings.color_mode, r.image_settings.color_depth = 'PNG', 'RGB', '8'
    folder = out / f'{n:02}'
    folder.mkdir(parents=True, exist_ok=True)
    print('READY', n, flush=True)
    for f in map(int, sys.stdin if sys.argv[5] == '--queue' else sys.argv[5:]):
        tick = time.time()
        scene.frame_set(f)
        update(f)
        temp = folder / f'.{f:04}.png'
        r.filepath = str(temp)
        bpy.ops.render.render(write_still=True)
        temp.replace(folder / f'{f:04}.png')
        print('FRAME_DONE', f, round(time.time() - tick, 1), flush=True)


if __name__ == '__main__':
    main()
