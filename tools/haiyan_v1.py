"""V13.19 海晏堂 8/17：把大水法水效推广到十二生肖喷流（第一轮样片）。

在既有 12 条喷流弧线（与 film_v4.fountain 同一条曲线）之上追加：
  * 破碎水串（ligament）与飞滴（drop）：沿弧线下游 26% 之后脱离连续水柱，带切向拉长、径向分散与逐滴大小；
  * 落水飞沫（leap）：各喷流落点的短促反弹水珠（抛物小跳）；
  * 落水薄雾（haze）：落点上方的低透明雾团。
只新增水效对象与材质；不改建筑、雕塑、既有水柱、材质与光照。
由 film_v4.render 在 YMY_HAIYAN=1 且 shot in (8,17) 时调用 setup(heads, shot)，逐帧调用返回的 updater(frame)。
"""
import os
import bpy
import numpy as np
from v105_fluid import mesh as solid_mesh
from v106_water import smooth


def sphere_template():
    n = 12; rows = 7
    a = np.arange(n) * 2 * np.pi / n
    b = np.arange(1, rows) * np.pi / rows
    v = np.vstack(([0, 0, 1], np.stack(np.broadcast_arrays(
        np.sin(b[:, None]) * np.cos(a), np.sin(b[:, None]) * np.sin(a), np.cos(b[:, None])), axis=-1).reshape(-1, 3), [0, 0, -1]))
    faces = []
    for j in range(n):
        k = (j + 1) % n
        faces.append((0, 1 + j, 1 + k))
        for r in range(rows - 2):
            p = 1 + r * n + j; q = 1 + r * n + k
            faces.extend(((p, p + n, q), (q, p + n, q + n)))
        p = 1 + (rows - 2) * n
        faces.append((len(v) - 1, p + k, p + j))
    return v, np.array(faces)


def _water(name, trans):
    # 受光飞沫材质：低透射 + 半透明散射（与 v107.translucent 同路但更偏白），小水滴在白墙前能读出亮粒
    from opening_v2 import material
    mat = material(name, (.88, .94, .98), .14)
    tree = mat.node_tree
    bs = tree.nodes['Principled BSDF']
    bs.inputs['IOR'].default_value = 1.333
    bs.inputs['Transmission Weight'].default_value = trans
    bs.inputs['Emission Color'].default_value = (.82, .90, 1, 1)
    bs.inputs['Emission Strength'].default_value = .42
    return mat


def _haze(name, opacity):
    from opening_v2 import material
    mat = material(name, (.88, .94, .97), .02)
    tree = mat.node_tree
    out = tree.nodes['Material Output'].inputs[0]
    mix = tree.nodes.new('ShaderNodeMixShader')
    mix.inputs[0].default_value = opacity
    tree.links.new(tree.nodes.new('ShaderNodeBsdfTransparent').outputs[0], mix.inputs[1])
    tree.links.new(out.links[0].from_socket, mix.inputs[2])
    tree.links.new(mix.outputs[0], out)
    return mat


class Arc:
    def __init__(self, i, start, end):
        self.i = i; self.start = start; self.end = end
        self.snake = (i == 2 and os.getenv('YMY_V81'))
        self.coefficient=1.1 if self.snake else 5.0
        if self.snake and os.getenv('YMY_V1331'):
            from v1331_water import snake_coefficient,metrics
            self.coefficient=snake_coefficient(start,end)
            print('V1331_SNAKE',metrics(start,end),flush=True)
        u = np.linspace(0, 1, 257)
        p = self.p(u)
        d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]
        self.length = float(d[-1])

    def p(self, u):
        u = np.asarray(u, float)
        p = self.start + u[..., None] * (self.end - self.start)
        p[..., 2] += self.coefficient * u * (1 - u)
        return p

    def tangent(self, u):
        u = np.asarray(u, float)
        t = np.broadcast_to(self.end - self.start, np.shape(u) + (3,)).copy()
        t[..., 2] += self.coefficient * (1 - 2 * u)
        return t / np.maximum(np.linalg.norm(t, axis=-1, keepdims=True), 1e-9)


def _frame(t):
    ref = np.zeros_like(t); ref[:, 2] = 1
    bad = np.abs(t[:, 2]) > .95
    ref[bad] = (1, 0, 0)
    a = np.cross(t, ref)
    a /= np.maximum(np.linalg.norm(a, axis=1, keepdims=True), 1e-9)
    return a, np.cross(t, a)


def setup(heads, shot):
    assert len(heads) == 12
    starts = np.array([[x, -z, y] for x, y, z in heads])
    starts = starts[np.lexsort((-starts[:, 0], starts[:, 1] < 0))]
    ends = starts.copy(); ends[:, 0] -= 1.7; ends[:, 1] *= .44; ends[:, 2] = -15.29
    arcs = [Arc(i, starts[i], ends[i]) for i in range(12)]
    # ---- 固定出生记录（各机一致；预卷 −4 s）
    rec = []
    for i, arc in enumerate(arcs):
        rng = np.random.default_rng(131900 + i)
        T = arc.length / rng.uniform(6.2, 7.6)          # 全弧飞行时间（秒）
        n_l = 420
        lig = dict(
            birth=np.cumsum(rng.uniform(.007, .017, n_l)),
            T=T * rng.uniform(.93, 1.07, n_l),
            angle=rng.uniform(0, 2 * np.pi, n_l),
            r=rng.uniform(.0055, .0125, n_l),
            el=rng.uniform(1.6, 3.8, n_l),
            spread=rng.uniform(.004, .034, n_l),
        )
        n_d = 2000
        drp = dict(
            birth=np.cumsum(rng.uniform(.0014, .0035, n_d)),
            T=T * rng.uniform(.94, 1.08, n_d),
            angle=rng.uniform(0, 2 * np.pi, n_d),
            r=rng.uniform(.0022, .0068, n_d),
            el=rng.uniform(1.0, 1.7, n_d),
            spread=rng.uniform(.006, .075, n_d),
        )
        n_p = 250
        leap = dict(
            birth=np.cumsum(rng.uniform(.0018, .0060, n_p)),
            life=rng.uniform(.24, .55, n_p),
            angle=rng.uniform(0, 2 * np.pi, n_p),
            speed=rng.uniform(.10, .72, n_p),
            h=rng.uniform(.03, .40, n_p) ** 1.2,
            r=rng.uniform(.0035, .011, n_p),
        )
        n_m = 130
        haze = dict(
            birth=np.cumsum(rng.uniform(.004, .010, n_m)),
            life=rng.uniform(.50, 1.10, n_m),
            angle=rng.uniform(0, 2 * np.pi, n_m),
            drift=rng.uniform(.02, .18, n_m),
            r0=rng.uniform(.022, .052, n_m),
            rise=rng.uniform(.04, .34, n_m),
        )
        for store in (lig, drp, leap, haze):
            store['period'] = float(store['birth'][-1])
        rec.append((lig, drp, leap, haze))
    template, tri = sphere_template()
    tmpl = template
    water = _water('Zodiac spray', .22)
    haze_mat = _haze('Zodiac haze', .028)
    objects = []
    names = ('Zodiac ligaments', 'Zodiac drops', 'Zodiac splash', 'Zodiac haze')

    def clear():
        for obj in objects:
            data = obj.data
            bpy.data.objects.remove(obj, do_unlink=True)
            if data and data.users == 0:
                bpy.data.meshes.remove(data)
        objects.clear()

    def put(name, verts, mat):
        if len(verts) == 0:
            return
        M = verts.shape[0]
        faces = (tri + tmpl.shape[0] * np.arange(M)[:, None, None]).reshape(-1, 3)
        obj = solid_mesh(name, verts.reshape(-1, 3), faces, mat)
        objects.append(obj)

    def ellipsoid(p, a, b, t, r, h):
        return p[:, None, :] + r[:, None, None] * (tmpl[None, :, 0, None] * a[:, None, :] + tmpl[None, :, 1, None] * b[:, None, :]) + h[:, None, None] * tmpl[None, :, 2, None] * t[:, None, :]

    def update(frame):
        clear()
        sec = frame / 24.0
        lig_v, drp_v, leap_v, haze_v = [], [], [], []
        for i, arc in enumerate(arcs):
            gate = float(np.clip((frame - (14 if i == 9 else 86)) / 20.0, 0, 1))
            if gate <= 0.02:
                continue
            lig, drp, leap, hz = rec[i]
            # 破碎水串 / 飞滴
            for store, u0, out in ((lig, .26, lig_v), (drp, .30, drp_v)):
                age = (sec - store['birth']) % store['period']
                u = age / store['T']
                s = smooth((u - u0) / .08) * smooth((1.02 - u) / .06)
                keep = (age > 0) & (u > u0) & (u < 1.02) & (u < gate * 1.03) & (s > 1e-3)
                if not np.any(keep):
                    continue
                uu = u[keep]
                p = arc.p(uu)
                t = arc.tangent(uu)
                a, b = _frame(t)
                grow = np.clip((uu - u0) / (1 - u0), 0, 1) ** 1.3
                ang = store['angle'][keep]; sp = store['spread'][keep] * (0.25 + 0.75 * grow)
                p = p + sp[:, None] * (np.cos(ang)[:, None] * a + np.sin(ang)[:, None] * b)
                r = store['r'][keep] * np.sqrt(s[keep])
                h = r * store['el'][keep]
                out.append((p, a, b, t, r, h))
        # 落水飞沫 / 薄雾（按落点；gate 满流后才出现）
        for i, arc in enumerate(arcs):
            gate = float(np.clip((frame - (14 if i == 9 else 86)) / 20.0, 0, 1))
            gm = smooth((gate - .96) / .04)
            if gm <= 1e-3:
                continue
            lig, drp, leap, hz = rec[i]
            E = ends[i]
            # 飞沫
            age = (sec - leap['birth']) % leap['period']; tt = age / leap['life']
            fade = smooth(tt / .10) * smooth((1 - tt) / .22)
            keep = (age > 0) & (tt > 0) & (tt < 1) & (fade > 1e-3)
            if np.any(keep):
                ang = leap['angle'][keep]; dist = (leap['speed'][keep] * age[keep])
                p = np.empty((len(ang), 3))
                p[:, 0] = E[0] + np.cos(ang) * dist
                p[:, 1] = E[1] + np.sin(ang) * dist
                p[:, 2] = E[2] + .01 + 4 * leap['h'][keep] * tt[keep] * (1 - tt[keep])
                v = np.array([0, 0, 1.0])
                t = np.tile(v, (len(ang), 1))
                a = np.tile([1.0, 0, 0], (len(ang), 1)); b = np.tile([0, 1.0, 0], (len(ang), 1))
                r = leap['r'][keep] * gm * np.sqrt(fade[keep])
                leap_v.append((p, a, b, t, r, r * 1.15))
            # 薄雾
            age = (sec - hz['birth']) % hz['period']; tt = age / hz['life']
            fade = smooth(tt / .14) * smooth((1 - tt) / .30)
            keep = (age > 0) & (tt > 0) & (tt < 1) & (fade > 1e-3)
            if np.any(keep):
                ang = hz['angle'][keep]; tt2 = tt[keep]
                drift = hz['drift'][keep] * tt2
                p = np.empty((len(ang), 3))
                p[:, 0] = E[0] + np.cos(ang) * drift
                p[:, 1] = E[1] + np.sin(ang) * drift
                p[:, 2] = E[2] + .04 + hz['rise'][keep] * tt2
                t = np.tile([0, 0, 1.0], (len(ang), 1))
                a = np.tile([1.0, 0, 0], (len(ang), 1)); b = np.tile([0, 1.0, 0], (len(ang), 1))
                r = (hz['r0'][keep] + .06 * tt2) * gm * fade[keep]
                haze_v.append((p, a, b, t, r, r))
        for out, name in ((lig_v, 'Zodiac ligaments'), (drp_v, 'Zodiac drops'), (leap_v, 'Zodiac splash')):
            if out:
                put(name, np.concatenate([ellipsoid(p, a, b, t, r, h) for p, a, b, t, r, h in out]), water)
        if haze_v:
            put('Zodiac haze', np.concatenate([ellipsoid(p, a, b, t, r, h) for p, a, b, t, r, h in haze_v]), haze_mat)
    return update
