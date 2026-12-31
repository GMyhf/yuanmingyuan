"""V18.0：第 4 镜檐口滴水不再是一排白齿；第 5 镜船夫裤子改用布料解算；第 8 镜水珠有粗有细、有明有暗；第 14 镜雀替描边由石白改旧金；第 19 镜波光收敛、亭子宝顶改黄琉璃。
套在 v179_fix 外，用法相同；V180_OFF=drip,cloth,bead,bracket,calm,finial 可逐项关闭。描金的颜色、布料厚薄均为示意，**待核**；不改第 10–12 镜。
第 5 镜背景是十一米外台阶的侧墙，虚得认不出。试过收光圈：7.1 看得清，但水面变锐、闪点翻倍；4 没清楚多少，闪点仍多四成半，所以光圈照旧。
裤子须先解算：<带 bpy 的 python> tools/v180_fix.py bake <出.npz>，渲染时用 V180_LEGS 指过去"""
import json, math, os, sys
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).resolve().parent))

OFF = os.environ.get('V180_OFF', '').split(',')
LEGS = os.environ.get('V180_LEGS', 'out/v180/legs.npz')
GLITTER = tuple(float(x) for x in os.environ.get('V180_GLITTER', '.019,.004,.11,.16').split(','))
CLOTH = dict(bend=.9, long=1.18, wide=.104, mass=.5, rub=1.5, stiff=14)      # 抗弯、布比腿长多少、裤腿半径（米）、料子轻重、与腿的摩擦、抗拉
CLOTH.update(json.loads(os.environ.get('V180_CLOTH', '{}')))
ROWS, COLS = 44, 48                              # 解算用的粗网格：太细会揉成碎褶，像皱纸；渲染时再插成密网格
TOP = .30                                        # 从腿的哪个位置往下交给布料解算（褂子盖到约 .44）


def principled(mat):
    return next((k for k in mat.node_tree.nodes if k.type == 'BSDF_PRINCIPLED'), None) if mat and mat.use_nodes else None


def drip(scene):
    """滴水一排全朝一个方向，釉面又光，太阳正好整排反进镜头。朝下斜立的面落灰、有模印花纹，本不该这么亮：立面加糙、去掉清漆层。第 18 镜试过不用：那里的反光像夕阳扫过釉面，去掉反而发闷。"""
    for m in {s.material for o in scene.objects if o.type == 'MESH' and not o.hide_render for s in o.material_slots if s.material and s.material.get('family') == 'glaze'}:
        bs, t = principled(m), m.node_tree
        if not bs:
            continue
        node = lambda kind, **k: [n := t.nodes.new('ShaderNode' + kind), [setattr(n, a, b) for a, b in k.items()]][0]
        geo, cut = node('NewGeometry'), node('SeparateXYZ')
        t.links.new(geo.outputs['True Normal'], cut.inputs[0])
        side = node('Math', operation='ABSOLUTE')
        t.links.new(cut.outputs[2], side.inputs[0])
        steep = node('MapRange', interpolation_type='SMOOTHSTEP')
        for k, v in enumerate((.52, .30, 0, 1)):
            steep.inputs[k + 1].default_value = v
        t.links.new(side.outputs[0], steep.inputs[0])
        for name, to in (('Roughness', .74), ('Coat Weight', 0.), ('Specular IOR Level', .22)):
            into, mix = bs.inputs[name], node('Mix', data_type='FLOAT')
            if into.is_linked:
                t.links.new(into.links[0].from_socket, mix.inputs[2])
            else:
                mix.inputs[2].default_value = into.default_value
            mix.inputs[3].default_value = to
            t.links.new(steep.outputs[0], mix.inputs[0])
            t.links.new(mix.outputs[0], into)
        print('DRIP', m.name, flush=True)


def bead(scene):
    """水珠原来一样白、一样实，像撒米。逐颗定透明度：多数只剩一点亮，少数接住太阳。"""
    import bpy
    m = bpy.data.materials['V141 水珠']
    t = m.node_tree
    out = next(x for x in t.nodes if x.type == 'OUTPUT_MATERIAL' and x.is_active_output)
    mix = out.inputs['Surface'].links[0].from_node
    geo, curve = t.nodes.new('ShaderNodeNewGeometry'), t.nodes.new('ShaderNodeValToRGB')
    r = curve.color_ramp
    for e, (at, v) in zip((r.elements[0], r.elements[1], r.elements.new(.45), r.elements.new(.82)), ((0, .95), (1, .30), (.45, .84), (.82, .62))):
        e.position, e.color = at, (v, v, v, 1)
    t.links.new(geo.outputs['Random Per Island'], curve.inputs[0])
    t.links.new(curve.outputs[0], mix.inputs[0])
    print('BEAD', mix.type, flush=True)


def beaded():
    """第 7–9 镜不走 v140_previs，挂在大水法的安装函数后面。"""
    import v141_dashuifa as film9
    plain = film9.install

    def install(bpy, scene, shot=9):
        update = plain(bpy, scene, shot)
        bead(scene)
        return update
    film9.install = install


def bracket(scene):
    """雀替外缘那圈线用了石头的灰白，虚在柱旁像一截枯枝。改旧金。"""
    for o in scene.objects:
        if o.type != 'MESH' or not o.material_slots or not o.name.startswith('Garden'):
            continue
        m = o.material_slots[0].material
        if m and m.get('family') == 'other' and o.dimensions.y < .4 and o.dimensions.x > 60 and o.dimensions.z > 20:
            new = m.copy()
            bs = principled(new)
            for name, v in (('Base Color', (.30, .165, .045, 1)), ('Roughness', .46), ('Metallic', .55)):
                for k in list(bs.inputs[name].links):
                    new.node_tree.links.remove(k)
                bs.inputs[name].default_value = v
            o.material_slots[0].material = new
            print('BRACKET', o.name, [round(v, 2) for v in o.dimensions], flush=True)


def finial(scene, at=(45.55, 139.7), low=-64.45, reach=1.3):
    """岛上亭子的宝顶原是石头的灰白，逆光里发蓝，像点着灯。改成和瓦一样的黄琉璃色。"""
    o = scene.objects['Garden.099']
    me = o.data
    w = np.empty(len(me.vertices) * 3, 'f')
    me.vertices.foreach_get('co', w)
    m = np.array(o.matrix_world)
    w = w.reshape(-1, 3) @ m[:3, :3].T + m[:3, 3]
    pick = (w[:, 2] > low) & (np.hypot(w[:, 0] - at[0], w[:, 1] - at[1]) < reach)
    a = me.color_attributes.active_color
    n = len(a.data)
    c = np.empty(n * 4, 'f')
    a.data.foreach_get('color', c)
    c = c.reshape(-1, 4)
    if a.domain == 'CORNER':
        k = np.empty(n, 'i')
        me.loops.foreach_get('vertex_index', k)
        pick = pick[k]
    c[pick, :3] = (.42, .20, .03)
    a.data.foreach_set('color', c.ravel())
    me.update()
    print('FINIAL', int(pick.sum()), a.domain, w[:, 2].max().round(2), flush=True)


# ---- 第 5 镜的裤子
def ring_at(rows=None):
    import v175_fix as old
    return np.linspace(TOP, old.TIE + .012, rows or old.LOOSE - 20)


def dense(p):
    """(…, ROWS, COLS, 3) → (…, LOOSE - 20, M, 3)：两个方向都用 Catmull-Rom 插值，角向首尾相接。"""
    import v175_fix as old
    def pull(p, axis, u, ring):
        n = p.shape[axis]
        i = np.floor(u).astype(int)
        w = (u - i).astype('f').reshape([-1 if k == axis else 1 for k in range(p.ndim)])
        a, b, c, d = (np.take(p, (i + k) % n if ring else np.clip(i + k, 0, n - 1), axis) for k in (-1, 0, 1, 2))
        return .5 * (2 * b + (c - a) * w + (2 * a - 5 * b + 4 * c - d) * w * w + (3 * b - a - 3 * c + d) * w ** 3)
    p = pull(p, p.ndim - 3, np.linspace(0, ROWS - 1, old.LOOSE - 20), False)
    return pull(p, p.ndim - 2, np.arange(old.M) * COLS / old.M, True)


def bake(path, first=36, last=156, pre=24):
    """两条裤腿各是一段直筒布，上口跟着胯和大腿，下口攒进扎带，中间靠重力和腿撑着，褶是布自己堆出来的。"""
    import bpy
    import v140_robe as robe, v152_robe as sim, v152_rower as rower, v175_fix as old
    base = rower.use()
    at, M = ring_at(ROWS), COLS
    old.M, whole = M, old.M                      # 借 v175_fix.tube 按粗网格取点
    plump = lambda t, a: np.interp(t, (0, .40, .52, .70, old.TIE - .03, old.TIE, 1), (.066, .068, .088, .096, .080, .056, .056)) + 0 * a
    calf = lambda t, a: np.interp(t, (0, .5, .62, .8, 1), (.056, .052, .054, .046, .044)) + 0 * a
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.fps = 24
    poses = [base.pose(f) for f in range(first - pre, last)]
    faces = [(r * M + j, r * M + (j + 1) % M, (r + 1) * M + (j + 1) % M, (r + 1) * M + j) for r in range(len(at) - 1) for j in range(M)]
    out = []
    for side in (-1, 1):
        lines = [old.line(base, p['leg', side]) for p in poses]
        shell = [old.tube(*k, at, plump) for k in lines]
        inner = [old.tube(*k, np.linspace(.2, 1, 40), calf) for k in lines]
        o = robe.make(scene, f'leg{side}', shell[0], np.array(faces))
        sim.drive(o, shell)
        long = max(np.linalg.norm(np.diff(c, axis=0), axis=1).sum() for _, c in lines) * (at[-1] - at[0]) * CLOTH['long']       # 布比腿长一成多，才垂得下来
        a = np.arange(M) * math.tau / M
        wide = np.interp(at, (.40, .55), (.070, CLOTH['wide']))
        flat = np.stack((wide[:, None] * np.cos(a), wide[:, None] * np.sin(a), np.repeat(-(at[:, None] - at[0]) / (at[-1] - at[0]) * long, M, 1)), 2)
        o.shape_key_add(name='rest').data.foreach_set('co', flat.astype('f').ravel())
        hold = np.repeat(np.maximum(np.interp(at, (.40, .47), (1, 0)), at >= old.TIE - .003), M)
        g = o.vertex_groups.new(name='pin')
        for i in np.flatnonzero(hold > .01):
            g.add([int(i)], float(hold[i]), 'REPLACE')
        c = o.modifiers.new('cloth', 'CLOTH')
        s, k = c.settings, c.collision_settings
        s.rest_shape_key = o.data.shape_keys.key_blocks['rest']
        s.quality, s.mass, s.air_damping = 12, CLOTH['mass'], 3
        s.tension_stiffness = s.compression_stiffness = CLOTH['stiff']
        s.shear_stiffness, s.bending_stiffness, s.bending_damping = 5, CLOTH['bend'], .5
        s.tension_damping = s.compression_damping = s.shear_damping = 8
        s.vertex_group_mass, s.pin_stiffness = 'pin', 1
        k.collision_quality, k.distance_min = 4, .003
        k.use_self_collision, k.self_distance_min = True, .003
        c.point_cache.frame_start, c.point_cache.frame_end = 1, len(poses)
        f = [(r * M + j, r * M + (j + 1) % M, (r + 1) * M + (j + 1) % M, (r + 1) * M + j) for r in range(39) for j in range(M)]
        leg = robe.make(scene, f'calf{side}', inner[0], np.array(f))
        sim.drive(leg, inner)
        leg.modifiers.new('hit', 'COLLISION')
        leg.collision.thickness_outer, leg.collision.cloth_friction, leg.collision.damping = .003, CLOTH['rub'], .4
        out.append((o, shell))
    n = len(at) * M
    cache = np.empty((last - first, 2, n, 3), 'f')
    for f in range(1, len(poses) + 1):
        scene.frame_set(f)
        dg = bpy.context.evaluated_depsgraph_get()
        if f > pre:
            for j, (o, _) in enumerate(out):
                p = np.empty(n * 3, 'f')
                o.evaluated_get(dg).data.vertices.foreach_get('co', p)
                cache[f - pre - 1, j] = p.reshape(-1, 3)
        if f % 30 == 0:
            print('LEGS', f, len(poses), flush=True)
    far = max(float(np.linalg.norm(cache[i, j] - out[j][1][i + pre], axis=1).max()) for i in range(len(cache)) for j in (0, 1))
    assert np.isfinite(cache).all()
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    old.M = whole
    np.savez(path, points=dense(cache.reshape(len(cache), 2, ROWS, COLS, 3)).reshape(len(cache), 2, -1, 3), start=first)
    move = np.linalg.norm(np.diff(cache, axis=0), axis=3)
    print('LEGS_DONE', cache.shape, '离原形最远 %.3f' % far, '每帧最多动 %.3f' % move.max(), '均 %.4f' % move.mean(), flush=True)


def wear():
    """把解算好的裤腿换进 v175_fix：只换膝上到扎带一段，圈数、点序不变。"""
    import v175_fix as old
    data = np.load(LEGS)
    cloth, start, plain = data['points'], int(data['start']), old.parts

    def parts(base, p, side):
        out = plain(base, p, side)
        f = min(max(p['f'] - start, 0), len(cloth) - 1.001)
        i, w = int(f), f - int(f)
        j = int(side > 0)
        new = (1 - w) * cloth[i, j] + w * cloth[i + 1, j]
        k = np.clip((np.repeat(ring_at(), old.M) - .33) / .10, 0, 1)[:, None]         # 接口藏在褂子底下
        body = out[0]
        body[20 * old.M:] = body[20 * old.M:] * (1 - k) + new * k
        return out
    old.parts = parts


ACTS = {4: (('drip', drip),), 14: (('bracket', bracket),), 19: (('finial', finial),)}


def main():
    n = int(sys.argv[4])
    import v140_previs as previs, v179_fix
    if n == 5 and 'cloth' not in OFF:
        import bpy                               # 须先于 mathutils
        wear()
    if n == 8 and 'bead' not in OFF:
        beaded()
    if n == 19 and 'calm' not in OFF:
        v179_fix.GLITTER = GLITTER
    for k, acts in ACTS.items():
        v179_fix.ACTS[k] = (*v179_fix.ACTS.get(k, ()), *(('v180', act) for key, act in acts if key not in OFF))
    v179_fix.main()


if __name__ == '__main__':
    bake(sys.argv[2]) if sys.argv[1:2] == ['bake'] else main()
