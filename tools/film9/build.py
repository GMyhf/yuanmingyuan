"""从随附的建模输入生成可移动的第 9 镜。只在空白、后台、工厂设置下执行。"""
import argparse
import hashlib
import json
import os
import sys
import time
from pathlib import Path

import bpy

sys.dont_write_bytecode=True
HERE=Path(__file__).resolve().parent
sys.path.insert(0,str(HERE))
import verify
import seed
import scene9

OUT=verify.BASE
TARGET=OUT/'Dashuifa-09.blend'


def group(s):
    groups={}
    for name in ['01 · 镜头与光线','02 · 铜鹿和十犬','03 · 水和飞沫','04 · 中央石雕','05 · 池岸与叠石',
                 '06 · 石阶与铺地','07 · 林木花台']:
        group=bpy.data.collections.new(name)
        s.collection.children.link(group)
        groups[name[:2]]=group
    for o in list(s.objects):
        n=o.name
        if o.type in {'CAMERA','LIGHT'} or n.startswith('空气'):label='01'
        elif n.startswith(('Stag','Hound','Auricle','Chased')):label='02'
        elif n.startswith('喷泉'):label='03'
        elif n.startswith(('东 ·','西 ·','垂裙','山花','券心','柱顶','花座','狮座')):label='04'
        elif n.startswith(('池','湿石','Weathered','台座')):label='05'
        elif n.startswith(('庭荫','远林','深庭','北坡','林带','院隅','落叶','花台','瓶栽','近树')):label='07'
        else:label='06'
        groups[label].objects.link(o)
        for c in list(o.users_collection):
            if c!=groups[label]:c.objects.unlink(o)
        if n.startswith(('深庭','林带','远林')):o.display_type='BOUNDS'
        if o.type=='CAMERA':o.data.display_size=1.27
    for c in list(s.collection.children):
        if not c.objects and not c.children:s.collection.children.unlink(c)
    for m in bpy.data.materials:
        if 'ronze' in m.name or 'Chased' in m.name:m.diffuse_color=(.205,.107,.052,1.)
        elif '水' in m.name or '跌' in m.name:m.diffuse_color=(.33,.53,.56,1.)
        elif '叶' in m.name or '林' in m.name:m.diffuse_color=(.097,.137,.043,1.)
        elif '岩' in m.name or 'rock' in m.name:m.diffuse_color=(.135,.121,.103,1.)
        else:m.diffuse_color=(.66,.579,.462,1.)
    for screen in bpy.data.screens:
        for area in screen.areas:
            for sp in area.spaces:
                if sp.type=='VIEW_3D':
                    sp.region_3d.view_perspective='CAMERA'
                    sp.region_3d.view_camera_zoom=7.
                    sp.shading.type='SOLID'
                    sp.shading.color_type='MATERIAL'
                    sp.overlay.show_overlays=False
                if sp.type=='FILE_BROWSER' and sp.params:
                    sp.params.directory=b'//'+b'_'*384
                    sp.params.directory=b'//'
    bpy.data.orphans_purge(do_recursive=True)


def pack(s,table):
    # 追加的扫描模型是本地网格，Blender 仍会在内存里记录导入来源。
    # 只释放没有任何链接对象的库，移除弱引用中的本机路径。
    for lib in list(bpy.data.libraries):
        if lib.users_id:raise ValueError('模型仍链接 '+lib.name)
        bpy.data.libraries.remove(lib)
    for block in bpy.data.user_map():
        ref=block.library_weak_reference
        if ref:
            ref.filepath='//'+'_'*384
            ref.filepath=''
    packed={}
    for im in bpy.data.images:
        if im.source!='FILE':continue
        path=Path(bpy.path.abspath(im.filepath)).resolve()
        rel=path.relative_to(verify.INPUT).as_posix()
        if rel not in table:raise ValueError(rel)
        final='//'+rel
        if not im.packed_file:im.pack()
        if not im.packed_file or len(im.packed_files)!=1:raise ValueError('贴图 '+rel)
        h=hashlib.sha256(im.packed_file.data).hexdigest()
        if h!=table[rel]['sha256']:raise ValueError('贴图内容 '+rel)
        packed[final]=h
        item=im.packed_files[0]
        item.filepath=im.filepath_raw='//'+'_'*384
        item.filepath=im.filepath_raw=final
    s['packed_images']=json.dumps(packed,sort_keys=True)


def main():
    if not bpy.app.background or not bpy.app.factory_startup or bpy.data.filepath:
        raise RuntimeError('请用 --factory-startup 从空场景在后台生成')
    if TARGET.exists():raise FileExistsError('请将已有工程留存，改用新解压的副本重建')
    bpy.context.preferences.use_preferences_save=False
    bpy.context.preferences.filepaths.file_preview_type='NONE'
    bpy.context.preferences.filepaths.save_version=0
    table=verify.inspect_sources()
    timer=time.monotonic()
    pwd=Path.cwd()
    try:
        s=seed.make(save=False)
    finally:
        os.chdir(pwd)
    opt=argparse.Namespace(motion=True,frame=167,look='court',width=3840,samples=112,device='CPU')
    scene9.build(s,opt)
    s['sequence']='9'
    s['source']='GMyhf/yuanmingyuan · e5dbf28 · standalone study'
    s.render.filepath='//frames/manual/9/'
    s.render.use_file_extension=True
    s.render.use_persistent_data=True
    s.timeline_markers.new('正面起幅',frame=108)
    s.timeline_markers.new('同机位比较',frame=167)
    s.timeline_markers.new('特写另机起',frame=192)
    s.timeline_markers.new('特写另机止',frame=287)
    s.timeline_markers.new('正面落幅',frame=335)
    group(s)
    pack(s,table)
    verify.inspect_scene(s)
    print('开始封装',round(time.monotonic()-timer,2),flush=True)
    result=bpy.ops.wm.save_as_mainfile(filepath=str(TARGET),compress=True,relative_remap=False,copy=True)
    if 'FINISHED' not in result:raise OSError(TARGET)
    print('已封装',TARGET.name,TARGET.stat().st_size,round(time.monotonic()-timer,2),flush=True)


if __name__=='__main__':main()
