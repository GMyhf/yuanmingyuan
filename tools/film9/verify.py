"""离线资源完整性与场景自检。只读验证。"""
from pathlib import Path
import hashlib
import json
import math
import sys

HERE=Path(__file__).resolve().parent
BASE=HERE.parents[1]/'out/film9'
INPUT=BASE/'input'


def filehash(p):
    with p.open('rb') as f:
        return hashlib.file_digest(f,'sha256').hexdigest()


def inspect_sources():
    table=json.loads((INPUT/'manifest.json').read_text('utf-8'))
    found={p.relative_to(INPUT).as_posix() for p in INPUT.rglob('*') if p.is_file() and p.name!='manifest.json'}
    if set(table)!=found:
        raise ValueError(f'输入文件与清单不一致 {sorted(found^set(table))}')
    for rel,item in table.items():
        p=INPUT/rel
        if not p.resolve().is_relative_to(INPUT.resolve()):
            raise ValueError(rel)
        if p.stat().st_size!=item['bytes'] or filehash(p)!=item['sha256']:
            raise ValueError('校验失败 '+rel)
    print('输入文件完好',len(table),flush=True)
    return table


def inspect_scene(s):
    import bpy
    import numpy as np
    from mathutils import Vector
    sys.dont_write_bytecode=True
    sys.path.insert(0,str(HERE))
    from casting9 import contacts
    if s.get('sequence')!='9' or (s.frame_start,s.frame_end,s.render.fps,s.render.fps_base)!=(108,335,24,1):
        raise ValueError('时间线不符')
    if bpy.data.libraries or bpy.data.texts or bpy.data.movieclips or bpy.data.sounds or bpy.data.cache_files:
        raise ValueError('存在外部依赖或脚本')
    if len(json.loads(s['outlets']))!=10 or len(json.loads(s['impacts']))!=10:
        raise ValueError('喷口数量不符')
    if len([o for o in s.objects if o.name.startswith('Hound')])!=10:
        raise ValueError('猎犬数量不符')
    expect=json.loads(s['packed_images'])
    seen=set()
    for img in bpy.data.images:
        if img.source=='VIEWER':continue
        if img.source!='FILE' or not img.packed_file or len(img.packed_files)!=1:
            raise ValueError('未打包贴图 '+img.name)
        p=img.filepath_raw.replace('\\','/')
        h=hashlib.sha256(img.packed_file.data).hexdigest()
        if p not in expect or expect[p]!=h or not p.startswith('//materials/') or '..' in p:
            raise ValueError('贴图校验失败 '+img.name+' '+p)
        seen.add(p)
    if set(expect)!=seen or not seen:raise ValueError('贴图清单有误')
    for p in bpy.utils.blend_paths(absolute=False,packed=False,local=True):
        if p and not p.startswith('//'):
            raise ValueError('存在未处理外部路径 '+p)
    keys=[o.data.shape_keys for o in s.objects if o.name.startswith('喷泉') and o.type=='MESH' and o.data.shape_keys]
    if sorted(len(k.key_blocks)-1 for k in keys)!=[37,43,55,59]:
        raise ValueError('喷水形态键异常')
    wide=s.objects[s['cam_wide']]
    detail=s.objects[s['cam_detail']]
    if s.camera!=wide or abs(wide.data.angle-math.radians(55))>.0001:
        raise ValueError('主机位不符')
    current=s.frame_current
    try:
        for f in [108,142,167,192,228,240,287,334,335]:
            s.frame_set(f)
            origin=Vector((0.,13.7+(f-240)*.034,-5.75))
            target=Vector((0.,51.,-2.87))
            if (wide.location-origin).length>1e-4 or (wide.rotation_euler.to_matrix()@Vector((0.,0.,-1.))-(target-origin).normalized()).length>1.e-4:
                raise ValueError(f'正面镜头偏离第 {f} 帧')
            if 192<=f<=287 and abs((detail.location-Vector((.23,40.04,-3.948))).length-detail.data.dof.focus_distance)>1.e-3:
                raise ValueError(f'特写焦距偏离第 {f} 帧')
            for k in keys:
                weights=np.array([v.value for v in list(k.key_blocks)[1:]])
                if abs(weights.sum()-1)>1.e-5 or abs(weights[f%len(weights)]-1)>1.e-5:
                    raise ValueError(f'第 {f} 帧 {k.name} 非预期水相')
        contacts(s)
    finally:
        s.frame_set(current)
    stats={'objects':len(s.objects),'meshes':len(bpy.data.meshes),
           'vertices':sum(len(m.vertices) for m in bpy.data.meshes),'images':len(seen),
           'cycles':s.cycles.samples,'version':bpy.app.version_string}
    print('场景自检通过',stats,flush=True)
    return stats


if __name__=='__main__':
    import bpy
    if bpy.data.filepath:inspect_scene(bpy.context.scene)
    else:inspect_sources()
