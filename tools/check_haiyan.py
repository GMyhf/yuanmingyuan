"""Shot 10 routing and exported file checks. No frame is rendered."""
import argparse
import itertools
import json
from pathlib import Path
import sys
from unittest.mock import patch

import bpy
import numpy as np
sys.path.insert(0, str(Path(__file__).resolve().parent))


def switches():
    """Intercept the V18.0 entry without loading any production assets."""
    from copy import deepcopy
    import v180_courtyard as outer
    import v140_previs as p
    import v172_fix as streams
    stock = outer.v179_fix
    acts = stock.ACTS
    config = (p.still.SHOTS[10], p.MOVE[10], streams.LOOK[10])
    saved = deepcopy(config)
    keys = {key for key, _ in outer.ACTS[10]}
    assert keys == {'shot10_joinery', 'hy_courses', 'hy_landing', 'hy_depth', 'hy_clear', 'hy_near'}
    optional = {'relief', 'vase'}
    assert outer.STUDIES.keys() == optional
    all_keys = keys | {'shot10_relief', 'shot10_vase'}
    before = set(k for k, _ in acts.get(10, ()))
    calls = 0

    def run(n, enabled, off):
        nonlocal calls
        argv = ['v180_courtyard.py', 'out/hy-test', '640', '16', str(n), '72']
        with patch.object(sys, 'argv', argv), patch.dict(outer.os.environ, {'HY10_ON': ','.join(enabled)}), \
                patch.object(stock, 'OFF', list(off)), patch.object(outer.v180_fix, 'main') as entry, \
                patch.object(p, 'main', p.main):
            def check():
                if n != 10:
                    assert stock.ACTS is acts
                    return
                expected = (keys | {'shot10_' + v for v in enabled}) - off
                if 'hy_landing' in off:
                    expected.discard('hy_depth')
                if 'shot10_roof' in off:
                    expected.discard('hy_courses')
                actual = [k for k, _ in stock.ACTS[10]]
                assert len(actual) == len(set(actual))
                assert set(actual) == before | expected
                for other in acts.keys() - {10}:
                    assert stock.ACTS[other] == acts[other]
            entry.side_effect = check
            outer.main()
            entry.assert_called_once_with()
            assert stock.ACTS is acts
            assert (p.still.SHOTS[10], p.MOVE[10], streams.LOOK[10]) == saved
            calls += 1

    for n in range(1, 25):
        if n != 10:
            run(n, optional, set())
    for enabled in [set(), {'relief'}, {'vase'}, optional]:
        for flags in itertools.product([False, True], repeat=len(all_keys)):
            run(10, enabled, {k for k, skip in zip(sorted(all_keys), flags) if skip})
    run(10, set(), {'shot10_roof', 'shot10_camera', 'shot10_light', 'shot10_stone'})
    return dict(runs=calls, names=sorted(all_keys), original_camera_and_motion=True)


def verify(s):
    assert s.frame_start == 0 and s.frame_end == 143 and s.render.fps == 24
    assert s.frame_current == 72 and s.camera.name.startswith('01')
    # Compare the baked transform to V18.0, including the original eased move.
    import v140_previs as p
    from mathutils import Vector
    assert abs(s.camera.data.lens - p.still.SHOTS[10][1]['lens']) < 1e-4
    eye0, aim0 = (p.place(8, p.still.SHOTS[10][1][k]) for k in ('eye', 'aim'))
    eye_delta, aim_delta = map(Vector, p.MOVE[10])
    for frame in (0, 36, 72, 108, 143):
        s.frame_set(frame)
        u = frame / 143
        t = p.smooth(0, 1, u) * .35 + u * .65
        eye = eye0 + t * eye_delta
        aim = aim0 + t * aim_delta
        assert (s.camera.location - eye).length < 1e-4
        forward = s.camera.rotation_euler.to_matrix() @ Vector((0, 0, -1))
        assert (forward - (aim - eye).normalized()).length < 1e-4
    s.frame_set(72)
    assert (s.render.resolution_x, s.render.resolution_y) == (1920, 804)
    assert s.render.threads_mode == 'FIXED' and s.render.threads == 2
    assert not bpy.data.libraries and not bpy.data.cache_files and not bpy.data.movieclips
    assert not any(t.use_module for t in bpy.data.texts)
    assert all(im.packed_files for im in bpy.data.images if im.users and im.source == 'FILE')
    assert all(o.library is None for o in bpy.data.objects)
    assert not any(n.type == 'UNDEFINED' for g in bpy.data.node_groups for n in g.nodes)
    cameras = sorted(o.name for o in s.objects if o.type == 'CAMERA')
    assert [c[:2] for c in cameras] == ['%02d' % i for i in range(1, 8)]
    for tag in ('stiles', 'beads', 'rings', 'sash'):
        assert 'HY10 ' + tag in s.objects
    for tag in ('vase', 'relief', 'canopy', 'west apron'):
        assert 'HY10 ' + tag not in s.objects
    tile = s.objects['HY10 barrel tiles']
    rows = [tile['rows_x'], tile['rows_y']]
    assert min(rows) > 200
    assert tile.data.materials[0] == s.objects['Garden.057'].data.materials[0]
    from haiyan_tiles import source_tint
    colors = source_tint(tile)
    assert np.allclose(colors, [.06, .20, .09, 1.], atol=.0001)
    levels = {}
    if '水法轨迹 · 十二水弧' in s.objects:
        guides = s.objects['水法轨迹 · 十二水弧'].data.shape_keys.key_blocks
        assert len(guides) == 144
        ends = np.array([[guides[f].data[j*460+459].co.z for j in range(12)] for f in range(144)])
        depth = (-15.29-ends)*1.e3
        assert np.isfinite(depth).all() and depth.min() > 0 and depth.max() < 180
        levels = dict(centres=int(depth.size), min_mm=float(depth.min()), max_mm=float(depth.max()))
        for f in [0, 36, 72, 108, 143]:
            s.frame_set(f)
            ob = s.objects['V172 torrent'].evaluated_get(bpy.context.evaluated_depsgraph_get())
            pts = np.empty((len(ob.data.vertices), 3), dtype='f')
            ob.data.vertices.foreach_get('co', pts.ravel())
            rings = pts.reshape(-1, 460, 9, 3)[:12].mean(2)
            assert np.max(abs(rings[:, -1, 2]-ends[f])) < .0001
            assert 'hy_clear' in ob.data.attributes and 'hy_fins' in ob.data.attributes
        s.frame_set(72)
    return dict(native_version=bpy.app.version, objects=len(s.objects), cameras=cameras,
                rows=rows, jet_depth=levels)


def main():
    ap=argparse.ArgumentParser()
    ap.add_argument('--switches',action='store_true')
    ap.add_argument('--scene',type=Path)
    ap.add_argument('--report',type=Path)
    args=ap.parse_args(sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else sys.argv[1:])
    if not (args.scene or args.switches):
        ap.error('请指定 --scene 文件路径或 --switches')
    info={}
    if args.switches:
        info['switches']=switches()
    if args.scene:
        bpy.ops.wm.open_mainfile(filepath=str(args.scene.resolve()),use_scripts=False)
        info['scene']=verify(bpy.context.scene)
    print('Checks passed:',','.join(info.keys()),flush=True)
    if args.report:
        args.report.write_text(json.dumps(info,ensure_ascii=False,indent=2),encoding='utf8')


if __name__=='__main__':
    main()
