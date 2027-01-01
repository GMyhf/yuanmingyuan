"""Append every asset to a clean scene, test collection instances and measure in metres.

This is a background check. It neither saves nor overwrites a Blender file.
python tools/garden_append_test.py water.blend --report import.json
"""
import argparse
import json
import sys
from collections import defaultdict
from pathlib import Path
import bpy
import numpy as np


def test(path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene=bpy.context.scene
    scene.unit_settings.system='METRIC'
    scene.render.threads_mode='FIXED'
    scene.render.threads=2
    scene.frame_set(72)
    with bpy.data.libraries.load(str(path.resolve()),link=False,assets_only=True) as (available,load):
        names=sorted(available.collections)
        assert len(names)==len(set(names))==36,len(names)
        # The library context replaces entries in the assigned list with IDs.
        load.collections=names.copy()
    assert {col.name for col in load.collections if col}==set(names)
    placed={}
    for i,col in enumerate(load.collections):
        assert col and col.library is None
        assert col.all_objects and not any(o.library for o in col.all_objects)
        # Place at known non-zero transforms to test Blender's actual collection instancing.
        inst=bpy.data.objects.new('复用 %02d'%(i+1),None)
        inst.instance_type='COLLECTION'
        inst.instance_collection=col
        inst.location=(21.*(i%6),21.*(i//6),.25)
        scene.collection.objects.link(inst)
        placed[inst.name]=(inst,col)
    scene.frame_set(72)
    dg=bpy.context.evaluated_depsgraph_get()
    corners=defaultdict(list)
    owner=defaultdict(set)
    for item in dg.object_instances:
        if not item.is_instance or not item.parent or item.parent.name not in placed:
            continue
        source=item.object
        if source.type!='MESH':
            continue
        inst,col=placed[item.parent.name]
        transform=np.array(item.matrix_world)
        bounds=np.asarray(source.bound_box)
        xyz=bounds@transform[:3,:3].T+transform[:3,3]-np.array(inst.location)
        assert np.isfinite(xyz).all() and not source.hide_render
        owner[col.name].add(source.original.name)
        corners[col.name].append(xyz)
    report={}
    for inst,col in placed.values():
        expected={o.name for o in col.all_objects if o.type=='MESH'}
        assert owner[col.name]==expected,(col.name,expected-owner[col.name])
        p=np.concatenate(corners[col.name],axis=0)
        size=np.ptp(p,axis=0)
        assert size.min()>.0001 and size.max()<30.,(col.name,size)
        report[col.name]={'meshes':len(expected),'bounds_m':np.round(size,6).tolist(),
                          'bottom_m':round(float(p[:,2].min()),6)}
    assert not any(x.library for x in bpy.data.user_map())
    assert not any(im.source=='FILE' and im.users and not im.packed_files for im in bpy.data.images)
    assert not any(t.use_module for t in bpy.data.texts)
    return {'blender':bpy.app.version,'frame':72,'assets':report,
            'mesh_count':sum(item['meshes'] for item in report.values())}


def main():
    ap=argparse.ArgumentParser()
    ap.add_argument('path',type=Path)
    ap.add_argument('--report',type=Path)
    args=ap.parse_args(sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else sys.argv[1:])
    assert args.path.is_file() and args.path.suffix.lower()=='.blend'
    if args.report and args.report.exists():
        ap.error('请改用未使用的报告文件名')
    result=test(args.path)
    if args.report:
        args.report.parent.mkdir(parents=True,exist_ok=True)
        args.report.write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf8')
    print('Append OK',len(result['assets']),'assets',result['mesh_count'],'mesh objects',flush=True)


if __name__=='__main__':
    main()
