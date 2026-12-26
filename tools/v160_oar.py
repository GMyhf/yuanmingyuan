"""V16.0 长桨：杆和叶做成一整根。旧桨是圆杆插进扁叶，接口露出锯齿；木纹取空间坐标，桨一动木纹就在表面滑，这里固定在桨身上、顺着杆走。
位置和姿态从旧桨叶逐帧反求，动作不变；旧杆、旧叶只隐藏。桨形为示意。"""
import math
import bpy
import numpy as np

N, K = 150, 28


def fair(x, xs, ys):
    """折线插值再抹圆。"""
    fine = np.linspace(xs[0], xs[-1], 1200)
    y = np.pad(np.interp(fine, xs, ys), 60, mode='edge')
    for _ in range(2):
        y = np.convolve(y, np.ones(61) / 61, 'same')
    return np.interp(x, fine, y[60:-60])


def old_blade():
    """v140_rower 旧桨叶的局部坐标（x 沿桨，y 叶宽，z 叶厚）。"""
    B = np.linspace(1.50, 2.36, 26)
    wide = np.interp(B, (1.50, 1.66, 1.86, 2.29, 2.36), (.020, .045, .066, .072, .058))
    slab = np.interp(B, (1.50, 1.68, 2.36), (.018, .013, .007))
    return np.stack([np.stack((B, sx * wide, sy * slab), 1) for sx, sy in ((-1, -.35), (-.4, -1), (.4, -1), (1, -.35), (1, .35), (.4, 1), (-.4, 1), (-1, .35))], 1).reshape(-1, 3)


def shape():
    x = np.r_[np.linspace(-.06, 1.30, 50), np.linspace(1.31, 2.33, 85), 2.36 - .03 * (1 - np.linspace(.08, 1, 15)) ** 2]
    wide = fair(x, (-.06, 1.42, 1.62, 1.88, 2.28, 2.36), (.0205, .0215, .034, .065, .071, .066))
    thick = fair(x, (-.06, 1.42, 1.66, 2.36), (.0205, .0215, .0145, .0075))
    end = np.sqrt(np.clip(1 - (np.clip(x - 2.30, 0, None) / .0605) ** 2, .0, 1)) ** .6        # 叶尖收圆
    butt = np.sqrt(np.clip(1 - (np.clip(-.045 - x, 0, None) / .016) ** 2, .05, 1))            # 柄端倒圆
    a = np.arange(K) * math.tau / K
    return np.stack((np.broadcast_to(x[:, None], (N, K)), (wide * end * butt)[:, None] * np.cos(a), (thick * end ** .5 * butt)[:, None] * np.sin(a)), -1).reshape(-1, 3)


def refit(scene):
    loom, blade = (next(o for o in scene.objects if o.type == 'MESH' and o.name.split('.')[0] == 'V14 rower ' + k) for k in ('oar', 'blade'))
    base, v = old_blade(), shape()
    assert len(blade.data.vertices) == len(base) and len(v) == N * K
    solve = np.linalg.pinv(np.c_[base, np.ones(len(base))])
    f = [(i * K + j, i * K + (j + 1) % K, (i + 1) * K + (j + 1) % K, (i + 1) * K + j) for i in range(N - 1) for j in range(K)] + [tuple(range(K))[::-1], tuple(range((N - 1) * K, N * K))]
    me = bpy.data.meshes.new('V160 oar')
    me.from_pydata(v.tolist(), [], f)
    me.shade_smooth()
    me.attributes.new('rest', 'FLOAT_VECTOR', 'POINT').data.foreach_set('vector', v.astype('f').ravel())
    mat = loom.data.materials[0].copy()
    t = mat.node_tree
    rest = t.nodes.new('ShaderNodeAttribute')
    rest.attribute_name = 'rest'
    for k in t.nodes:
        if k.type == 'MAPPING':
            t.links.new(rest.outputs['Vector'], k.inputs[0])
            k.inputs['Scale'].default_value = (1.6, 70, 70)
    me.materials.append(mat)
    o = bpy.data.objects.new('V160 oar', me)
    for c in blade.users_collection:
        c.objects.link(o)
    o.parent, o.matrix_parent_inverse = blade.parent, blade.matrix_parent_inverse.copy()
    loom.hide_render = blade.hide_render = True
    q, full = np.empty(len(base) * 3, 'f'), np.c_[v, np.ones(len(v))]

    def update(t):
        blade.data.vertices.foreach_get('co', q)
        M = solve @ q.reshape(-1, 3).astype(float)
        me.vertices.foreach_set('co', (full @ M).astype('f').ravel())
        me.update()
        o.matrix_basis = blade.matrix_basis
    update(0)
    print('OAR', len(v), '残差 %.6f' % np.ptp(np.c_[base, np.ones(len(base))] @ (solve @ q.reshape(-1, 3)) - q.reshape(-1, 3)), flush=True)
    return update
