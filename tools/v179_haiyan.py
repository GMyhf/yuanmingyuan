"""第 10 镜水柱落点修正与原生工程导出。由 v180_courtyard.py 调用。"""
import os
from pathlib import Path
import sys
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import v179_fix
import v179_shot10 as candidate


def nozzle_paths(scene):
    """沿用 V172 的拟合口径，在三维空间中取得十二对口部与原轨迹末端。"""
    q = candidate.vertex_array(scene.objects['V14 jets'].data).reshape(12, 420, 14, 3)
    line = q.mean(2)
    u = np.linspace(0, 1, line.shape[1])
    coeff = np.stack([np.polynomial.polynomial.polyfit(u, row, 2) for row in line])
    return np.stack((coeff[:, 0], coeff.sum(1)), 1)


def displacement(paths, xyz, stream, depth=0.):
    """按水平行程三次渐入，保留出口位置与方向、落点 XY。只修正竖直方向。"""
    from v140_haiyan import LEVEL
    h = paths[:, 1, 2] - LEVEL
    if not np.all(np.abs(h) < .65):
        raise ValueError('上游水面或出水口已变，请重新检查第 10 镜的水弧')
    if stream:
        n = len(xyz) // (12 * 460)
        t = np.linspace(0, 1, 460)[None]
        return (np.tile(h, n)[:, None] * t**3 + depth*t**9).ravel().astype('f')
    axis = paths[:, 1, :2] - paths[:, 0, :2]
    axis /= np.sum(axis ** 2, axis=1)[:, None]
    traj = xyz.reshape(12, -1, 3)[:, :, :2] - paths[:, None, 0, :2]
    t = np.clip((traj * axis[:, None]).sum(2), 0., 1.)
    return (h[:, None] * t**3 + depth*t**9).ravel().astype('f')


def landing(scene):
    """水柱和沿程飞滴真正落入池中。轻微散丝可跨过水面，池面碰溅继续用原模型。"""
    flow = scene.objects.get('V172 torrent')
    spray = scene.objects.get('V172 spray')
    if not (flow and spray):
        return
    paths = nozzle_paths(scene)
    scene['HY10_nozzles'] = paths.ravel().tolist()
    dz = None

    def at(t):
        # 此回调排在 V172.torrent 之后，每次都从 V172 新写入的目标帧出发。
        nonlocal dz
        depth = scene.get('HY10_depth', 0.)
        if dz is None:
            dz = displacement(paths, np.empty((len(flow.data.vertices)//9, 0)), True, depth)
            print('HY10 landing correction (m)', dz.reshape(-1, 460)[:12, -1].round(3), flush=True)
        a = candidate.vertex_array(flow.data).reshape(-1, 9, 3)
        a[:, :, 2] -= dz[:, None]
        flow.data.vertices.foreach_set('co', a.ravel())
        flow.data.update()
        b = candidate.vertex_array(spray.data).reshape(-1, 12, 3)
        b[:, :, 2] -= displacement(paths, b.mean(1), False, depth)[:, None]
        spray.data.vertices.foreach_set('co', b.ravel())
        spray.data.update()
    return at


ACTS = {10: (('hy_landing', landing),)}


def configure(n):
    for name in v179_fix.OFF:
        if name.startswith('shot10_'):
            candidate.OFF.add(name[len('shot10_'):])
    if 'all' in candidate.OFF:
        return False
    names = {key for key, _ in v179_fix.ACTS.get(n, ())}
    additions = [(key, fn) for key, fn in ACTS.get(n, ())
                 if key not in v179_fix.OFF and key[3:] not in candidate.OFF and key not in names]
    if additions:
        v179_fix.ACTS[n] = (*v179_fix.ACTS.get(n, ()), *additions)
    return bool(additions)


def main():
    if sys.argv[1:2] == ['--blend']:
        from haiyan_blend import options, build
        args = options(sys.argv[2:])
        active = configure(10)
        # 仅替代渲染入口，仍调用原版的 shoot、逐层 setup 和 pose。
        os.environ['SHOT10_CPU'] = '2'
        candidate.cpu_preview = lambda p, threads, n: build(p, args, active)
        sys.argv = [sys.argv[0], str(args.file.parent), '1920', '16', '10', '72']
    else:
        configure(int(sys.argv[4]))
    candidate.main()
