"""Offline Blender checks for the two independently exported copies.

python tools/check_haiyan.py --switches
python tools/check_haiyan.py --scene path/to/summer.blend --report report.json
"""
from pathlib import Path
import argparse
from copy import deepcopy
import itertools
import json
import os
import sys
import bpy
from mathutils import Vector
import numpy as np
sys.path.insert(0,str(Path(__file__).resolve().parent))


def switches():
    """Intercept the render boundary. No geometry, file writes or GPU required."""
    import v180_courtyard as outer
    import v179_haiyan as landing
    import v179_shot10 as first
    import v179_fix as stock
    import v140_previs as p
    import v172_fix as streams
    old = (sys.argv, stock.main, stock.ACTS, stock.OFF, first.OFF, p.main,
           p.still.SHOTS, p.MOVE, streams.LOOK)
    old_env = os.environ.pop('SHOT10_CPU',None)
    names = {k for k,_ in outer.ACTS[10]} | {'hy_landing'}
    mask = {k for k in names if k!='hy_landing'}
    runs=[]
    def single(n, off):
        argv,original,acts,disabled,candidate,original_run,cameras,move,parameters=old
        stock.ACTS=dict(acts)
        p.still.SHOTS=deepcopy(cameras)
        p.MOVE=deepcopy(move)
        streams.LOOK=deepcopy(parameters)
        first.OFF=set()
        stock.OFF=sorted(off)
        sys.argv=['v180_courtyard.py','out/test-courtyard','640','16',str(n),'72']
        reached=[]
        def boundary():
            found=[k for k,_ in stock.ACTS.get(n,()) if k not in stock.OFF]
            active=set(found)&names
            if n==10:
                assert active==names-off,(active,names-off)
                assert not any(found.count(k)>1 for k in active)
                assert len(mask-off)==sum(k in mask for k in found)
                if 'shot10_roof' in off:
                    assert 'roof' in first.OFF
                assert p.still.SHOTS[10][1]['lens']==25.2
            else:
                assert stock.ACTS==acts,(n,'ACTS')
                assert p.MOVE==move and streams.LOOK==parameters
                assert not active
            reached.append((n,sorted(off)))
        stock.main=boundary
        if n == 10:
            outer.main()
        else:
            # Check the route itself, including V18.0 shots that need external caches.
            from unittest.mock import patch
            with patch.object(outer.v180_fix, 'main', side_effect=boundary) as production:
                outer.main()
                production.assert_called_once_with()
        assert stock.main is boundary and len(reached)==1
        assert all(stock.ACTS.get(k)==acts.get(k) for k in set(stock.ACTS)|set(acts) if k!=10)
        runs.extend(reached)
    try:
        for n in [1,4,5,8,9,11,12,14,15,19,20,22]:
            single(n,set())
        for r in range(len(names)+1):
            for off in itertools.combinations(sorted(names),r):
                single(10,set(off))
        single(10,{'shot10_roof','shot10_spray','shot10_stone','shot10_pool'})
    finally:
        (sys.argv,stock.main,stock.ACTS,stock.OFF,first.OFF,p.main,p.still.SHOTS,
         p.MOVE,streams.LOOK)=old
        if old_env is not None:
            os.environ['SHOT10_CPU']=old_env
    return dict(runs=len(runs),names=sorted(names),passed_other_shots=[1,4,5,8,9,11,12,14,15,19,20,22])


def verify(s):
    assert s.frame_start==0 and s.frame_end==143 and s.render.fps==24
    assert s.frame_current==72 and s.camera.name.startswith('01')
    assert (s.render.resolution_x,s.render.resolution_y)==(1920,804)
    assert s.render.threads_mode=='FIXED' and s.render.threads==2
    assert not bpy.data.libraries and not bpy.data.cache_files and not bpy.data.movieclips
    assert not any(t.use_module for t in bpy.data.texts)
    images=[]
    for im in bpy.data.images:
        if im.users and im.type not in ('RENDER_RESULT','COMPOSITING'):
            assert im.packed_files and min(im.size)>0,im.name
            images.append(im.name)
    assert all(o.library is None for o in bpy.data.user_map())
    assert not any(n.type=='UNDEFINED' for g in bpy.data.node_groups for n in g.nodes)
    assert '10  夏庭 · 只用于本镜' in s.collection.children
    cameras=[o.name for o in s.objects if o.type=='CAMERA']
    assert sorted(c[:2] for c in cameras)==['%02d'%i for i in range(1,11)]
    tile=s.objects['HY10 barrel tiles']
    rows=[tile['rows_x'],tile['rows_y']]
    assert min(rows)>200
    assert sum(o.name.startswith('V160 collar ') for o in s.objects)==12
    assert sum(o.name.startswith('V160 robe ') for o in s.objects)==12
    assert sum(o.name.startswith('V14 Garden.') and '水雾包浆' in o.material_slots[0].material.name for o in s.objects)==12
    wall=s.objects['Garden.050']
    inv=wall.matrix_world.inverted()
    feet={}
    for name,k,count in [('树麻雀 · 池沿','claw_',8),('青蜓 · 近水','foot_',6)]:
        ob=s.objects[name]
        src=ob.instance_collection
        assert src.asset_data
        points=[ob.matrix_world@Vector(src[label]) for label in src.keys() if label.startswith(k)]
        assert len(points)==count
        dist=[]
        for point in points:
            hit,p,_,_=wall.ray_cast(inv@(point+Vector((0,0,.25))),inv.to_3x3()@Vector((0,0,-1)))
            assert hit
            dist.append(abs(point.z-(wall.matrix_world@p).z)*1.e3)
        assert max(dist)<.25,dist
        feet[name]=dist
    levels={}
    if not s['HY10_model']:
        guides=s.objects['水法轨迹 · 十二水弧'].data.shape_keys.key_blocks
        assert len(guides)==144
        ends=np.array([[guides[f].data[j*460+459].co.z for j in range(12)] for f in range(144)])
        depth=(-15.29-ends)*1.e3
        assert np.isfinite(depth).all() and depth.min()>0 and depth.max()<180,(depth.min(),depth.max())
        levels=dict(centres=int(depth.size),min_mm=float(depth.min()),max_mm=float(depth.max()))
        starts=[]
        for f in [0,36,72,108,143]:
            s.frame_set(f)
            ob=s.objects['V172 torrent'].evaluated_get(bpy.context.evaluated_depsgraph_get())
            pts=np.empty((len(ob.data.vertices),3),dtype='f')
            ob.data.vertices.foreach_get('co',pts.ravel())
            rings=pts.reshape(-1,460,9,3)[:12].mean(2)
            assert np.max(abs(rings[:,-1,2]-ends[f]))<.0001
            assert 'hy_clear' in ob.data.attributes and 'hy_fins' in ob.data.attributes
            starts.append(tuple(s.camera.location))
        assert abs(starts[0][2]-starts[-1][2])>1
        s.frame_set(72)
    return dict(native_version=bpy.app.version,source=s['HY10_source'],model=s['HY10_model'],
                objects=len(s.objects),faces=sum(len(m.polygons) for m in bpy.data.meshes),
                cameras=cameras,packed=images,rows=rows,feet_mm=feet,jet_depth=levels)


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
