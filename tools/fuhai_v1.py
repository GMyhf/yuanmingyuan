"""V13.21 16 舟行福海贴水水面样片（第二轮推广：水面类）。

在 V8.3 正片基础上（只加水面层，不改造船/人物/建筑）：
  * 水面材质：叠加三级涟漪法线（涌浪 .34 / 细波 2.6 / 碎波 7.5，各向异性拉伸）+ 降粗糙度 .055、IOR 1.333，
    让近景水面读出层次与清晰倒影（替代/盖过 look_v9 的单层 grain 法线）；
  * 船体水线泡沫带：沿 props-craft-close 在 z=−1.10 的水线凸包（tools/fuhai_boatline.json，离线由 out/cycles/16.json 算得）
    生成细白泡沫带与两圈外扩涟漪线；
  * 竹篙入水涟漪：读取 Boatman 的 Bamboo 曲线当前帧浸水端点，生成由内向外扩散的三圈椭圆涟漪。
由 film_v4.render 在 YMY_FUHAI=1 且 shot==16 时调用 water(scene) 与 setup(scene, shot)，逐帧调用 updater(frame)。
"""
import json
import math
from pathlib import Path
import bpy
import numpy as np
from v105_fluid import mesh as solid_mesh
from opening_v2 import material

WATER_Z = -1.10


def _haze(name, opacity, color=(.92, .96, .98), rough=.06):
    mat = material(name, color, rough)
    tree = mat.node_tree
    out = tree.nodes['Material Output'].inputs[0]
    mix = tree.nodes.new('ShaderNodeMixShader')
    mix.inputs[0].default_value = opacity
    tree.links.new(tree.nodes.new('ShaderNodeBsdfTransparent').outputs[0], mix.inputs[1])
    tree.links.new(out.links[0].from_socket, mix.inputs[2])
    tree.links.new(mix.outputs[0], out)
    return mat


def _is_water(m):
    if m.get('family') == 'water':
        return True
    if m.get('family'):
        return False
    if not m.use_nodes:
        return False
    bs = m.node_tree.nodes.get('Principled BSDF')
    if not bs:
        return False
    if bs.inputs['Metallic'].default_value < .4:
        return False
    if not (0.04 < bs.inputs['Roughness'].default_value < 0.16):
        return False
    base = bs.inputs['Base Color']
    if not base.links:
        return False
    src = base.links[0].from_node
    return src.type == 'VERTEX_COLOR' and getattr(src, 'layer_name', '') == 'Tint'


def water(scene, wide=False):
    """三级涟漪法线 + 更清晰的反射：只作用于水面材质（family='water'，或无 family 标记但为初始水面复制材质的 4/5 号 V4 路径）。
    wide=True（4 蓬岛 / 5 方壶 大水面）使用更大尺度的涌浪/细波，减少远距高频走样。"""
    S = (.14, .9, 3.2) if wide else (.34, 2.6, 7.5)
    B = .030 if wide else .020
    n = 0
    for m in bpy.data.materials:
        if not m.use_nodes or not _is_water(m):
            continue
        tree = m.node_tree
        bs = tree.nodes.get('Principled BSDF')
        if not bs:
            continue
        node = lambda t: tree.nodes.new('ShaderNode' + t)
        link = tree.links.new
        geo = node('NewGeometry').outputs['Position']

        def noise(scale, stretch, detail=4):
            vm = node('VectorMath')
            vm.operation = 'MULTIPLY'
            vm.inputs[1].default_value = stretch
            link(geo, vm.inputs[0])
            nd = node('TexNoise')
            nd.inputs['Scale'].default_value = scale
            nd.inputs['Detail'].default_value = detail
            link(vm.outputs[0], nd.inputs[0])
            return nd.outputs['Fac']

        def scaled(sock, k):
            mul = node('Math')
            mul.operation = 'MULTIPLY'
            mul.inputs[1].default_value = k
            link(sock, mul.inputs[0])
            return mul.outputs[0]

        def add(a, b):
            s = node('Math')
            s.operation = 'ADD'
            link(a, s.inputs[0])
            link(b, s.inputs[1])
            return s.outputs[0]

        h = add(add(scaled(noise(S[0], (1.15, .52, 1.0), 3), .50),
                    scaled(noise(S[1], (.42, 1.45, 1.0), 5), .35)),
                scaled(noise(S[2], (1.8, .50, 1.0), 3), .15))
        bump = node('Bump')
        bump.inputs['Distance'].default_value = B
        bump.inputs['Strength'].default_value = .42
        link(h, bump.inputs['Height'])
        link(bump.outputs[0], bs.inputs['Normal'])
        bs.inputs['Roughness'].default_value = .045 if wide else .055
        bs.inputs['IOR'].default_value = 1.333
        bs.inputs['Metallic'].default_value = 0.0 if wide else .52
        n += 1
    print('[fuhai] water materials enhanced:', n, flush=True)


def setup(scene, shot):
    ripple_mat = _haze('Fuhai ripple', .32)
    foam_mat = _haze('Fuhai foam', .55, (.95, .97, .98), .10)
    hull = json.loads(Path(__file__).with_name('fuhai_boatline.json').read_text())
    hull_pts = np.array(hull['hull'], dtype=np.float64)
    objects = []

    def clear():
        for o in objects:
            data = o.data
            bpy.data.objects.remove(o, do_unlink=True)
            if data and data.users == 0:
                bpy.data.meshes.remove(data)
        objects.clear()

    def ribbon(name, pts, width, z, mat, closed=True, wob=0.0, phase=0.0, taper=None):
        """在水平面 z 上沿折线 pts 生成带状面（每段一四边形 = 两三角形）。"""
        pts = np.asarray(pts, float)
        M = len(pts)
        if M < 2:
            return
        nxt = np.roll(pts, -1, axis=0) if closed else pts[1:]
        cur = pts if closed else pts[:-1]
        d = nxt - cur
        L = np.maximum(np.hypot(d[:, 0], d[:, 1]), 1e-9)
        nrm = np.stack([-d[:, 1], d[:, 0]], 1) / L[:, None]
        if wob:
            k = np.arange(len(cur))
            w = width * (1 + wob * np.sin(k * 1.7 + phase))
            if taper is not None:
                w = w * taper[:len(cur)]
        else:
            w = np.full(len(cur), width)
        a = cur + nrm * (w[:, None] * .5)
        b = cur - nrm * (w[:, None] * .5)
        verts = np.empty((len(cur) * 4, 3))
        verts[0::4, :2] = a; verts[0::4, 2] = z
        verts[1::4, :2] = b; verts[1::4, 2] = z
        verts[2::4, :2] = np.vstack([b[1:], b[:1]]) if closed else b[1:]
        verts[2::4, 2] = z
        verts[3::4, :2] = np.vstack([a[1:], a[:1]]) if closed else a[1:]
        verts[3::4, 2] = z
        K = len(cur)
        faces = np.empty((K * 2, 3), int)
        base = np.arange(K) * 4
        faces[0::2] = np.stack([base, base + 1, base + 2], 1)
        faces[1::2] = np.stack([base, base + 2, base + 3], 1)
        if not closed:
            faces = faces[:-2]
        objects.append(solid_mesh(name, verts, faces, mat))

    def loop(center, rx, ry, n=64, wob=0.04, k1=5, k2=9, ph=0.0, rywob=None):
        a = np.linspace(0, 2 * math.pi, n, endpoint=False)
        r = 1 + wob * np.sin(k1 * a + ph) + .5 * wob * np.sin(k2 * a - 1.3 * ph)
        return np.stack([center[0] + rx * r * np.cos(a), center[1] + ry * r * np.sin(a)], 1)

    def bamboo_tip(scene):
        for o in scene.objects:
            if o.type == 'MESH' and o.get('actor_role') == 'pole' and o.get('axis_ring_size'):
                n=int(o['axis_ring_size']);mw=o.matrix_world;Vector=__import__('mathutils').Vector
                ends=[mw @ Vector(np.array([v.co[:] for v in o.data.vertices[start:start+n]]).mean(0)) for start in (0,n)]
                return tuple(min(ends,key=lambda p:p.z))
            if o.type == 'CURVE' and o.data.materials and o.data.materials[0].name == 'Bamboo':
                best = None
                mw = o.matrix_world
                for sp in o.data.splines:
                    for p in sp.points:
                        w = mw @ __import__('mathutils').Vector(p.co[:3])
                        if best is None or w.z < best[2]:
                            best = (w.x, w.y, w.z)
                return best
        return None

    hull_ctr = hull_pts.mean(0)
    hull_ang = np.arctan2(hull_pts[:, 1] - hull_ctr[1], hull_pts[:, 0] - hull_ctr[0])

    def update(frame):
        clear()
        t = frame / 24.0
        # 1) 船体水线泡沫（沿凸包轻微呼吸/起伏）
        wob = 1 + .010 * np.sin(hull_ang * 5 + t * .8) + .006 * np.sin(hull_ang * 9 - t * .5)
        foam = hull_ctr + (hull_pts - hull_ctr) * wob[:, None]
        ribbon('Fuhai hull foam', foam, .070, WATER_Z + .0045, foam_mat, True, .35, t * 1.1)
        # 2) 船周两圈外扩涟漪（缓动）
        for k, sc in enumerate((1.09, 1.17)):
            ring = hull_ctr + (hull_pts - hull_ctr) * (sc * (1 + .004 * np.sin(t * .9 + k)))
            ribbon('Fuhai hull ripple', ring, .020 - .004 * k, WATER_Z + .003 + k * .0004, ripple_mat, True, .3, t * .7 + k * 1.7)
        # 3) 竹篙入水涟漪三圈（由内向外交替扩散）
        tip = bamboo_tip(scene)
        if tip is not None:
            tx, ty = tip[0], tip[1]
            for k in range(3):
                u = (t * .55 + k / 3.0) % 1.0
                r = .065 + .40 * u
                ring = loop((tx, ty), r * 1.18, r * .82, 56, .05, 5, 9, t * 2.2 + k * 1.9)
                ribbon('Fuhai pole ripple', ring, max(.004, .018 * (1 - .55 * u)), WATER_Z + .006 + k * .0006, ripple_mat, True, .30, t * 1.7 + k)
    return update
