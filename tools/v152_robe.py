"""V15.2 袍服解算：身体按 v152_walk 真实前进、转动，袍子在世界坐标里跟着走，有惯性、迎风和落脚的顿挫。
python v152_robe.py <缓存目录> <0 高个 | 1 矮个> [起始帧 帧数]      帧号按步态时钟（24 fps）；换装仍用 v140_robe.dress
python v152_robe.py iron <源.npz> <出.npz> <轮数> [前后帧数]      熨掉网格尺度的碎褶（高个 45 轮，矮个 14 轮）；V17.5 起再把腰下的动作前后各平滑 2 帧，下摆不再猛地弹回
python v152_robe.py poke <袍.npz>...      查腿有没有从袍子里戳出来"""
import json, os, sys
from pathlib import Path
import bpy
import numpy as np
sys.path.insert(0, str(Path(__file__).resolve().parent))
import v140_robe as base
import v152_walk as walk
base.gaits = walk


def drive(o, poses):
    """逐帧形态键，按帧线性播放。"""
    o.shape_key_add(name='Basis')
    for i, p in enumerate(poses):
        o.shape_key_add(name=f'{i}').data.foreach_set('co', np.asarray(p, 'f').ravel())
    keys = o.data.shape_keys
    keys.use_relative = False
    for f, k in ((1, keys.key_blocks[1]), (len(poses), keys.key_blocks[-1])):
        keys.eval_time = k.frame
        keys.keyframe_insert('eval_time', frame=f)
    action = keys.animation_data.action
    curves = action.fcurves if hasattr(action, 'fcurves') else action.layers[0].strips[0].channelbag(keys.animation_data.action_slot).fcurves
    for point in curves[0].keyframe_points:
        point.interpolation = 'LINEAR'


LOOK = dict(mass=.30, air=1.0, bend=.35, stiff=22, shear=7, damp=6, rub=4)
if os.environ.get('V175_OFF') != '1':              # V17.5：料子加重、空气阻力加大，与腿的摩擦减小，下摆落得慢、不弹；V175_ROBE 可给一段 JSON 覆盖
    LOOK.update(mass=1.2, air=8, bend=.1, rub=1)
LOOK.update(json.loads(os.environ.get('V175_ROBE', '{}')))


def behind(side):
    """背手：上臂略向后，两袖在腰后合拢。"""
    return [np.array(p) for p in ((side * .148, .026, 1.292), (side * .236, -.070, 1.085), (side * .150, -.152, 1.005), (side * .030, -.186, .985))]


def bake(out, second, start, count, pre=32, ramp=12):
    back = bool(second) in walk.BEHIND
    if back:
        base.arm = behind
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.fps = 24
    v, faces, line = base.surface(.0115, .010, .010, (.070, .078, .080, .074))
    keep = (line[faces].min(1) >= base.HEM) & (v[faces].mean(1)[:, 2] < 1.418)
    faces = faces[keep]
    used = np.unique(faces)
    remap = np.zeros(len(v), int)
    remap[used] = np.arange(len(used))
    v, faces = v[used], remap[faces]
    first, total = start - pre, pre + count
    grow = [min(1, i / ramp) ** 2 * (3 - 2 * min(1, i / ramp)) for i in range(total)]
    ahead = np.cumsum([0] + [walk.speed(second) / 24 * g for g in grow[1:]])                       # 从静止起步
    mix = lambda p, q, i: p + (q - p) * grow[i] + np.array((0, ahead[i], 0))
    robe = base.make(scene, 'robe', v, faces)
    drive(robe, [mix(v, walk.body(v, first + i, second), i) for i in range(total)])
    x, y, z = v.T
    shoulder = np.clip((z - 1.27) / .09, 0, 1) * np.clip((.21 - abs(x)) / .05, 0, 1)
    waist = np.clip(1.4 - abs(z - base.WAIST) / .020, 0, 1) * (base.body_sdf(v, .010) < .022)
    hand = np.clip(((-y - .02 if back else y) - .15) / .05, 0, 1) * (z > .90 if back else z > .93)
    pin = np.maximum.reduce((shoulder, waist, hand))
    group = robe.vertex_groups.new(name='pin')
    for i in np.flatnonzero(pin > .01):
        group.add([int(i)], float(pin[i]), 'REPLACE')
    cloth = robe.modifiers.new('cloth', 'CLOTH')
    s, c = cloth.settings, cloth.collision_settings
    s.quality, s.mass, s.air_damping = 10, LOOK['mass'], LOOK['air']
    s.tension_stiffness = s.compression_stiffness = LOOK['stiff']
    s.shear_stiffness, s.bending_stiffness, s.bending_damping = LOOK['shear'], LOOK['bend'], .5
    s.tension_damping = s.compression_damping = s.shear_damping = LOOK['damp']
    s.vertex_group_mass, s.pin_stiffness = 'pin', 1
    c.collision_quality, c.distance_min, c.use_self_collision = 4, .005, False
    cloth.point_cache.frame_start, cloth.point_cache.frame_end = 1, total
    bv, bf, _ = base.surface(.022, -.014, 0, (.048, .050, .046, .040))
    body = base.make(scene, 'body', bv, bf)
    drive(body, [mix(bv, walk.body(bv, first + i, second), i) for i in range(total)])
    parts, k = base.leg_mesh()
    lf, at = [], 0
    for _, p, rings, _ in parts:
        lf += [(at + i * k + j, at + i * k + (j + 1) % k, at + (i + 1) * k + (j + 1) % k, at + (i + 1) * k + j) for i in range(rings - 1) for j in range(k)]
        lf += [tuple(at + j for j in range(k))[::-1], tuple(at + (rings - 1) * k + j for j in range(k))]
        at += len(p)
    still = np.concatenate([p for _, p, _, _ in parts])
    legs = base.make(scene, 'legs', still, lf)
    drive(legs, [mix(still, base.posed_legs(parts, first + i, second), i) for i in range(total)])
    for o in (body, legs):
        o.modifiers.new('hit', 'COLLISION')
        o.collision.thickness_outer, o.collision.cloth_friction, o.collision.damping = .006, LOOK['rub'], .4
    cache, wild = np.empty((count, len(v), 3), 'f'), 0
    for f in range(1, total + 1):
        scene.frame_set(f)
        if f > pre:
            p = np.empty(len(v) * 3, 'f')
            robe.evaluated_get(bpy.context.evaluated_depsgraph_get()).data.vertices.foreach_get('co', p)
            p = p.reshape(-1, 3) - np.array((0, ahead[f - 1], 0))
            wild = max(wild, float(np.linalg.norm(p - walk.body(v, start + f - pre - 1, second), axis=1).max()))
            cache[f - pre - 1] = walk.loosen(p, v, start + f - pre - 1, second)
        if f % 40 == 0:
            print('ROBE', int(second), f, total, flush=True)
    move = np.linalg.norm(np.diff(cache, axis=0), axis=2)
    assert np.isfinite(cache).all() and abs(cache).max() < 2.4
    out.mkdir(parents=True, exist_ok=True)
    np.savez(out / f'robe-{int(second)}.npz', points=cache, faces=faces, rest=v, start=start)
    print('ROBE_DONE', int(second), len(v), 'hem', cache[..., 2].min().round(3), '离身最远 %.3f' % wild, 'step max', move.max().round(3), 'mean', move.mean().round(4), flush=True)


def outside(q, frame, second, gap=.009):
    """布面各点离腿不足 gap 时应推开的量。腿按逐圈的中心和半径算。"""
    parts, k = base.leg_mesh()
    legs, at, push = base.posed_legs(parts, frame, second), 0, np.zeros_like(q)
    for _, p, rings, role in parts:
        ring, at = legs[at:at + len(p)].reshape(rings, k, 3), at + len(p)
        if role != 'leg':
            continue
        c = ring.mean(1)
        rad = np.linalg.norm(ring - c[:, None], axis=2).mean(1)
        for a, b, ra, rb in zip(c, c[1:], rad, rad[1:]):
            s = np.clip((q - a) @ (b - a) / ((b - a) @ (b - a)), 0, 1)
            away = q - a - s[:, None] * (b - a)
            n = np.linalg.norm(away, axis=1)
            need = ra + (rb - ra) * s + gap - n
            hit = (need > np.linalg.norm(push, axis=1)) & (q[:, 2] < .85)
            push[hit] = (away / n[:, None].clip(1e-6) * need[:, None])[hit]
    return push


def iron(src, dst, rounds, calm=0):
    """缓存已去掉身体转动，直接对“相对静止形状的偏移”做保体积平滑：大褶留下，碎褶去掉；领口不动。"""
    d = dict(np.load(src))
    v, f, p = d['rest'], d['faces'], d['points'].astype(float)
    e = np.unique(np.sort(np.concatenate([f[:, (i, (i + 1) % 4)] for i in range(4)]), 1), axis=0)
    n = np.bincount(e.ravel(), minlength=len(v))[:, None]
    mean = lambda x: np.stack([np.bincount(e[:, 0], x[e[:, 1], k], len(v)) + np.bincount(e[:, 1], x[e[:, 0], k], len(v)) for k in range(3)], 1) / n
    free = np.clip((1.40 - v[:, 2]) / .06, 0, 1)[:, None]
    for i in range(len(p)):
        q = p[i] - v
        for _ in range(rounds):
            for step in (.55, -.565):
                q = q + step * free * (mean(q) - q)
        p[i] = v + q
    if calm:
        k = np.hanning(2 * calm + 3)[1:-1]
        wide = np.pad(p, ((calm, calm), (0, 0), (0, 0)), 'edge')
        slow = sum(a * wide[i:i + len(p)] for i, a in enumerate(k / k.sum()))
        p += (slow - p) * np.clip((1 - v[:, 2]) / .25, 0, 1)[:, None]
        for i in range(len(p)):                  # 平滑后陷进腿里的布面推回腿外 9 毫米，推的量向周围摊开
            f, second = int(d['start']) + i, str(src).endswith('-1.npz')
            q = walk.cloth(p[i], v, f, second)
            push = outside(q, f, second)
            for _ in range(10):
                near = mean(push)
                push = np.where((np.linalg.norm(near, axis=1) * .92 > np.linalg.norm(push, axis=1))[:, None], near * .92, push)
            p[i] = walk.loosen(q + push * free, v, f, second)
    move = np.linalg.norm(p - d['points'], axis=2)
    d['points'] = p.astype('f4')
    np.savez(dst, **d)
    print('IRON', '改动 均 %.4f 最大 %.4f' % (move.mean(), move.max()), flush=True)


def poke(src):
    """腿上每点沿水平向外（离开本段骨轴）打一条线：袍里的点必先碰到袍子，碰不到而反向能碰到就是戳出来了。"""
    from mathutils import Vector
    from mathutils.bvhtree import BVHTree
    d, second = np.load(src), src.endswith('-1.npz')
    parts, k = base.leg_mesh()
    faces, worst, count = d['faces'].tolist(), [], 0
    for i in range(0, len(d['points']), 2):
        f = int(d['start']) + i
        q = walk.cloth(d['points'][i], d['rest'], f, second)
        tree, hem, deep = BVHTree.FromPolygons(q.tolist(), faces), q[d['rest'][:, 2] < .19], 0
        middle = q[(d['rest'][:, 2] < .6)][:, :2].mean(0)
        legs, at = base.posed_legs(parts, f, second), 0
        for _, p, _, role in parts:
            ring, at = legs[at:at + len(p)], at + len(p)
            for x in ring if role == 'leg' else ():
                out = np.array((*(x[:2] - middle), 0)) / (np.linalg.norm(x[:2] - middle) + 1e-9)
                near = hem[np.argsort(np.linalg.norm(hem[:, :2] - x[:2], axis=1))[:12], 2].max()
                if not near + .02 < x[2] < .88 or tree.ray_cast(Vector(x), Vector(out), .6)[0]:
                    continue
                hit = tree.ray_cast(Vector(x), Vector(-out), .3)
                if hit[0]:
                    deep, count = max(deep, hit[3]), count + 1
        worst.append(deep)
    print('POKE', '/'.join(src.split('/')[-2:]), '戳出 %d 点，%d/%d 帧，最深 %.1f cm' % (count, sum(x > .002 for x in worst), len(worst), max(worst) * 100), '最深帧', int(d['start']) + 2 * int(np.argmax(worst)), flush=True)


walk.BEHIND.update(bool(int(x)) for x in os.environ.get('V176_BEHIND', '').split(',') if x)      # 谁背手：0 高个，1 矮个
if __name__ == '__main__' and sys.argv[1] == 'iron':
    iron(sys.argv[2], sys.argv[3], int(sys.argv[4]), int(sys.argv[5]) if len(sys.argv) > 5 else 0)
elif __name__ == '__main__' and sys.argv[1] == 'poke':
    for x in sys.argv[2:]:
        poke(x)
elif __name__ == '__main__':
    a = sys.argv
    bake(Path(a[1]).absolute(), bool(int(a[2])), *(map(int, a[3:5]) if len(a) > 4 else (146, 200)))
