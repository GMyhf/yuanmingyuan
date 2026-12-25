"""V15.2 袍服解算：身体按 v152_walk 真实前进、转动，袍子在世界坐标里跟着走，有惯性、迎风和落脚的顿挫。
python v152_robe.py <缓存目录> <0 高个 | 1 矮个> [起始帧 帧数]      帧号按步态时钟（24 fps）；换装仍用 v140_robe.dress
python v152_robe.py iron <源.npz> <出.npz> <轮数>      熨掉网格尺度的碎褶（V15.2：高个 45 轮，矮个 14 轮）"""
import sys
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


def bake(out, second, start, count, pre=32, ramp=12):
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
    hand = np.clip((y - .15) / .05, 0, 1) * (z > .93)
    pin = np.maximum.reduce((shoulder, waist, hand))
    group = robe.vertex_groups.new(name='pin')
    for i in np.flatnonzero(pin > .01):
        group.add([int(i)], float(pin[i]), 'REPLACE')
    cloth = robe.modifiers.new('cloth', 'CLOTH')
    s, c = cloth.settings, cloth.collision_settings
    s.quality, s.mass, s.air_damping = 10, .30, 1.0
    s.tension_stiffness = s.compression_stiffness = 22
    s.shear_stiffness, s.bending_stiffness, s.bending_damping = 7, .35, .5
    s.tension_damping = s.compression_damping = s.shear_damping = 6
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
        o.collision.thickness_outer, o.collision.cloth_friction, o.collision.damping = .006, 4, .4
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


def iron(src, dst, rounds):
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
    move = np.linalg.norm(p - d['points'], axis=2)
    d['points'] = p.astype('f4')
    np.savez(dst, **d)
    print('IRON', '改动 均 %.4f 最大 %.4f' % (move.mean(), move.max()), flush=True)


if __name__ == '__main__' and sys.argv[1] == 'iron':
    iron(sys.argv[2], sys.argv[3], int(sys.argv[4]))
elif __name__ == '__main__':
    a = sys.argv
    bake(Path(a[1]).absolute(), bool(int(a[2])), *(map(int, a[3:5]) if len(a) > 4 else (146, 200)))
