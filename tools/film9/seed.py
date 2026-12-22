"""从仓库的高细分动物和石作生成基底。仅写入自己的演算目录。"""
from pathlib import Path
import json
import os
import sys
import bpy
import numpy as np

sys.dont_write_bytecode = True
ROOT = Path(__file__).resolve().parents[2]
BASE = ROOT / 'out/film9'
SOURCE = BASE / 'input'


def make(save=True):
    if not bpy.app.background or not bpy.app.factory_startup or bpy.data.filepath:
        raise RuntimeError("使用空场景和 --factory-startup 在后台运行")
    if save and (BASE / 'cast.blend').exists():
        raise FileExistsError("请先使用新的输出目录")
    os.chdir(SOURCE)
    sys.path.insert(0, str(SOURCE / 'vendor'))
    for k in tuple(os.environ):
        if k.startswith('YMY_'):
            os.environ.pop(k)
    for tag in ('V91', 'V102', 'V103', 'V109', 'V11', 'V122', 'V126','V1214', 'V1215', 'V1216'):
        os.environ['YMY_' + tag] = '1'
    import dashuifa_v6 as model
    import dashuifa_detail
    import v109_detail
    import v126_assets
    import v1212_detail
    import v1215_face
    import opening_v3

    bpy.context.preferences.use_preferences_save=False
    for ob in tuple(bpy.data.objects):
        bpy.data.objects.remove(ob,do_unlink=True)
    bpy.data.orphans_purge(do_recursive=True)
    s=bpy.context.scene
    s.world=None
    s.name='09 · 大水法复原研究'
    model.architecture()
    dashuifa_detail.enrich(model.block,model.lathe,model.mesh)
    v109_detail.carving()
    v126_assets.court()
    for ob in list(s.objects):
        if ob.name.startswith(('Hedge','Rebated coping','Pool','Petal relief')):
            bpy.data.objects.remove(ob,do_unlink=True)
        elif ob.name.startswith('Ashlar') and abs(ob.location.z+8.92)<.001:
            bpy.data.objects.remove(ob,do_unlink=True)
        elif ob.name.startswith('Turned stone') and ob.active_material and ob.active_material.name=='Roof':
            bpy.data.objects.remove(ob,do_unlink=True)
    manifest=json.loads(Path('generated/9.json').read_text('utf8'))
    data=Path('generated/9.bin').read_bytes()
    if len(data)!=manifest['bytes']:raise ValueError('动物变换表长度异常')
    def unpack(spec,width,dtype='f4'):
        return np.frombuffer(data, dtype=dtype,count=spec[1],offset=spec[0]).reshape(-1,width)
    model.statues(manifest,unpack,np.array(manifest["camera"][12:15],dtype='f4'))
    v1212_detail.hounds()
    mouths=np.stack(opening_v3.mouths)
    refs=[]
    for tag,org,basis in v1215_face.heads:
        refs.append([bool(tag),org.tolist(),basis.tolist()])
    s['outlets']=json.dumps(mouths.tolist())
    s['heads']=json.dumps(refs)
    print('Outlets',np.round(mouths,3).tolist(),flush=True)
    print('Head',refs[0],flush=True)
    for ob in list(s.objects):
        if ob.type=='CURVE':
            ob.data.bevel_resolution=2
        if ob.name.startswith('Ashlar'):
            for mod in ob.modifiers:
                if mod.type=='BEVEL':
                    mod.segments=3
        if ob.name.startswith(('Stag','Hound')):
            pts=np.array(ob.bound_box[:])
            print(ob.name,len(ob.data.vertices),pts.min(axis=0).round(3),pts.max(axis=0).round(3))
    bpy.ops.object.select_all(action='DESELECT')
    bpy.context.view_layer.objects.active=None
    bpy.data.orphans_purge(do_recursive=True)
    bpy.context.preferences.filepaths.file_preview_type='NONE'
    bpy.context.preferences.filepaths.save_version=0
    out=BASE / 'cast.blend'
    print('Seed',len(s.objects),'objects',sum(len(m.vertices) for m in bpy.data.meshes),'verts',flush=True)
    if not save:return s
    result=bpy.ops.wm.save_as_mainfile(filepath=str(out),compress=True,relative_remap=False,copy=True)
    if 'FINISHED' not in result:raise OSError(out)


if __name__=='__main__':
    make()
