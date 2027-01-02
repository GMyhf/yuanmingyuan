"""Portable Blender export for shot 10. Run via tools/v180_courtyard.py --blend <new.blend>."""
import argparse
import json
import os
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector

import haiyan_water as water
from v179_shot10 import vertex_array

KIND = ('ox', 'rabbit', 'snake', 'goat', 'rooster', 'pig',
        'rat', 'tiger', 'dragon', 'horse', 'monkey', 'dog')
SIGNS = dict(zip('rat ox tiger rabbit dragon snake horse goat monkey rooster dog pig'.split(),
                 ('子鼠', '丑牛', '寅虎', '卯兔', '辰龙', '巳蛇', '午马', '未羊', '申猴', '酉鸡', '戌狗', '亥猪')))
# Viewport colours use linear RGB. Textured material networks are left intact.
COLORS = {
    'roof': (.052, .197, .229), 'wood': (.198,.062,.027), 'leaf': (.14,.214,.077),
    'stone': (.62,.555,.436), 'brass': (.49,.311,.100), 'bronze': (.174,.099,.046),
    'shade': (.047,.092,.083), 'ground': (.275,.247,.206), 'rock': (.29,.273,.236),
    'water': (.081,.222,.232), 'jets': (.69,.824,.87), 'glass': (.048,.087,.111),
    'tree': (.093,.163,.044), 'trunk': (.122,.082,.054)}


def options(argv):
    a = argparse.ArgumentParser(description=__doc__)
    a.add_argument('file', type=Path)
    a.add_argument('--water-cache', type=Path, help='可选的 V172 截面缓存。省略则直接采样。')
    a.add_argument('--model', action='store_true', help='轻量建模副本，不含远景园区、高模树、飞滴轨迹')
    a.add_argument('--still', action='store_true', help='仅第 72 帧水法，摄影机仍有 144 帧')
    opts = a.parse_args(argv)
    opts.file = opts.file.resolve()
    if opts.file.suffix.lower() != '.blend' or opts.file.exists():
        raise ValueError('请选择新的 .blend 文件，保留已有文件')
    if opts.water_cache:
        opts.water_cache = opts.water_cache.resolve()
    opts.file.parent.mkdir(parents=True,exist_ok=True)
    return opts


def group(scene_or_collection, name, tag=0):
    g = bpy.data.collections.new(name)
    if tag:
        g.color_tag = 'COLOR_%02d' % tag
    scene_or_collection.children.link(g)
    return g


def move(s, ob, target, shade=None):
    if ob.name not in target.objects:
        target.objects.link(ob)
    if ob.name in s.collection.objects:
        s.collection.objects.unlink(ob)
    if shade:
        ob.color = (*COLORS[shade], 1)


def cameras(s, p, base):
    # f=72 corresponds to t=3 seconds. Use the same 124 px top crop as v140_review.
    r = s.render
    r.resolution_x, r.resolution_y, r.resolution_percentage = 1920, 804, 50
    r.use_border = r.use_crop_to_border = r.use_motion_blur = False
    r.use_persistent_data = False
    r.fps, r.fps_base = 24, 1
    r.threads_mode, r.threads = 'FIXED', 2
    r.filepath = '//renders/Haiyan-'
    r.use_overwrite = False
    r.image_settings.media_type = 'IMAGE'
    r.image_settings.file_format, r.image_settings.color_mode = 'PNG', 'RGB'
    r.image_settings.color_depth = '8'
    s.frame_start, s.frame_end, s.use_preview_range = 0, 143, False
    s.cycles.device, s.cycles.samples, s.cycles.use_denoising = 'CPU', 16, True
    s.cycles.preview_samples = 4
    s.cycles.use_preview_denoising = True
    s.cycles.use_animated_seed = False
    cam = s.camera
    cam.animation_data_clear()
    cam.data.animation_data_clear()
    cam.data.shift_y = 14. / 1920
    cam.data.passepartout_alpha = 1.
    cam.data.display_size = .63
    cam.name = '01 · 海晏堂西面 · 第10镜'
    cam.data.name = '西面 25.2 mm'
    for f in range(144):
        p.aim_camera(10, s, f, base)
        cam.keyframe_insert('location', frame=f, group='第十镜 · 升起')
        cam.keyframe_insert('rotation_euler', frame=f, group='第十镜 · 升起')
    water.make_linear(cam)
    cam.animation_data.action.name = '第十镜 · 西面升起 · 24 fps'
    s.timeline_markers.clear()
    for f, label in ((0,'起'), (72,'静帧 · 3 s'), (143,'落幅')):
        s.timeline_markers.new(label,frame=f)
    s.frame_set(72)
    s.cycles.seed = 72
    s.camera = cam
    return cam


def angle(s, col, name, eye, target, lens, fstop=8.):
    cam = bpy.data.cameras.new(name)
    ob = bpy.data.objects.new(name, cam)
    col.objects.link(ob)
    ob.location = eye
    look = Vector(target)-Vector(eye)
    ob.rotation_euler = look.to_track_quat('-Z','Y').to_euler()
    cam.lens, cam.clip_start, cam.clip_end, cam.display_size = lens, .08, 3000., .50
    cam.dof.use_dof = True
    cam.dof.aperture_fstop, cam.dof.focus_distance = fstop, look.length
    cam.passepartout_alpha = 1.
    return ob


def clocks(s, updates):
    import v150_real
    # V150 clocks and the upstream V140 4D water displacement are affine in seconds.
    mat = s.objects['Garden.296'].data.materials[0]
    fields = [node.outputs[0] for node in v150_real.CLOCK]
    for n in mat.node_tree.nodes:
        if n.type == 'TEX_NOISE' and n.noise_dimensions == '4D':
            fields.append(n.inputs['W'])
            if n.inputs['Vector'].is_linked:
                v = n.inputs['Vector'].links[0].from_node
                if v.type == 'VECT_MATH' and v.operation == 'ADD' and not v.inputs[1].is_linked:
                    fields.append(v.inputs[1])
    callbacks = [fn for fn in updates if fn.__module__ in ('v140_motion','v150_real')
                 and (fn.__name__ == 'tick' or 'drift_noise' in fn.__qualname__)]
    def settime(t):
        for fn in callbacks:
            fn(t)
    def value(x):
        return np.array(x.default_value, dtype=float)
    settime(0)
    before = [value(field) for field in fields]
    settime(143/24)
    active = [field for field, old in zip(fields,before) if np.any(np.abs(value(field)-old)>1e-7)]
    for f in (0,143):
        settime(f/24)
        for field in active:
            field.keyframe_insert('default_value',frame=f,group='池面流动')
    for tree in {q.id_data for q in active}:
        water.make_linear(tree)
    settime(3)
    s['HY10_water_clocks'] = len(active)
    print('Water shader channels',len(active),flush=True)


def shrink_scan(src):
    """Geometry from the actual scan, clustered for solid viewport navigation."""
    original = src.data
    co = vertex_array(original)
    lo = co.min(0)
    unit = (co.max(0)-lo).max() / (114. if len(co)>900000 else 69.)
    cells = np.floor((co-lo)/unit+.5).astype('i')
    address = cells[:,0]+cells[:,1]*256+cells[:,2]*65536
    _, lookup, count = np.unique(address,return_inverse=True,return_counts=True)
    lookup = lookup.reshape(-1).astype('i')
    xyz = np.stack([np.bincount(lookup,weights=q)/count for q in co.T],axis=1).astype('f')
    tri = np.empty((len(original.loop_triangles),3),'i')
    original.loop_triangles.foreach_get('vertices',tri.ravel())
    faces = lookup[tri]
    keep = (faces[:,0]!=faces[:,1]) & (faces[:,1]!=faces[:,2]) & (faces[:,0]!=faces[:,2])
    tri = faces[keep]
    codes = np.sort(tri.astype('int64'),axis=1)
    _, ix = np.unique(codes[:,0]+len(xyz)*(codes[:,1]+len(xyz)*codes[:,2]),return_index=True)
    tri = tri[ix]
    mesh = bpy.data.meshes.new('庭树 · 编辑显示 ' + original.name)
    mesh.vertices.add(len(xyz))
    mesh.vertices.foreach_set('co',xyz.ravel())
    mesh.loops.add(tri.size)
    mesh.loops.foreach_set('vertex_index',tri.ravel())
    mesh.polygons.add(len(tri))
    mesh.polygons.foreach_set('loop_start',np.arange(0,tri.size,3,dtype='i'))
    mesh.update(calc_edges=True)
    print('Editing mesh',original.name,len(original.polygons),'->',len(tri),flush=True)
    return mesh


def organize(s, model):
    main=group(s.collection,'01  海晏堂 · 主体',3)
    roof=group(main,'青釉屋面与筒瓦',5)
    wall=group(main,'墙体、山花与台阶',3)
    gates=group(main,'檐下门窗与金属件',2)
    yard=group(s.collection,'02  庭院 · 石作与铺地',3)
    signs=group(s.collection,'03  十二生肖 · 铜首与石像',2)
    zodiac={k:group(signs,'%02d  %s'%(i+1,v),2) for i,(k,v) in enumerate(SIGNS.items())}
    pool=group(s.collection,'04  水法 · 池水与喷泉',5)
    specks=group(pool,'飞滴与泡沫 · 渲染',5)
    specks.hide_viewport=True
    greens=group(s.collection,'05  园景 · 树与植被',4)
    scans=group(greens,'高精树木 · 渲染',4)
    scans.hide_viewport=True
    stand=group(greens,'树木轮廓 · 视口',4)
    stand.hide_render=True
    lamps=group(s.collection,'06  正午日光与空气',3)
    views=group(s.collection,'07  相机 · 西面与细部',6)
    far=group(s.collection,'08  周边园区 · 渲染',8)
    far.hide_viewport=True
    paths=bpy.data.collections.get('09  水法运动 · 内置数据') or group(s.collection,'09  水法运动 · 内置数据',5)
    paths.hide_render=True
    views['选择机位']='选中相机后 Ctrl + 小键盘 0，切回第 10 镜请选择 01。'
    trees=[]
    for ob in list(s.collection.objects):
        tag=ob.name
        if ob.hide_render:
            # Old water and replaced meshes are not needed by a saved scene. Only change this memory copy.
            bpy.data.objects.remove(ob,do_unlink=True)
            continue
        if ob.type=='CAMERA':
            move(s,ob,views)
        elif ob.type=='LIGHT' or tag=='V140 air':
            move(s,ob,lamps)
            ob.hide_set(True)
        elif tag.startswith(('V150 tree','V150 shrub','HY10 canopy','HY10 boxwood')):
            trees.append(ob)
            move(s,ob,scans,'tree')
        elif tag.startswith('V14 Garden.'):
            i=(int(tag.split('.')[-1])-85)//2
            move(s,ob,zodiac[KIND[i]],'bronze')
        elif tag.startswith('V160 '):
            sign=next(k for k in KIND if k in tag.split())
            move(s,ob,zodiac[sign],'stone')
        elif tag=='V172 torrent':
            move(s,ob,pool,'jets')
        elif tag.startswith('V172 ') or tag=='V14 froth':
            move(s,ob,specks,'jets')
        elif tag=='Garden.296':
            move(s,ob,pool,'water')
        elif tag.startswith('V150 rock'):
            move(s,ob,yard,'rock')
        elif tag.startswith(('Tree bed','Sedge clumps')):
            move(s,ob,greens,'leaf')
        elif tag.startswith('HY10 '):
            target,shade={'barrel tiles':(roof,'roof'),'vase':(pool,'stone'),'relief':(wall,'stone'),
                          'west apron':(yard,'ground'),'stiles':(gates,'wood'),'beads':(gates,'wood'),
                          'rings':(gates,'brass'),'sash':(gates,'brass')}[tag[5:]]
            move(s,ob,target,shade)
            ob['说明']='西立面局部美术推演，可分别关闭'
        elif tag.startswith('West window'):
            move(s,ob,gates,'wood')
        elif tag.startswith('Garden'):
            k=int(tag.split('.')[-1]) if '.' in tag else 0
            if k in (50,54,59,60,63): move(s,ob,wall,'stone')
            elif k in (51,52,53,55,56):
                move(s,ob,gates,{51:'glass',52:'wood',53:'roof',55:'stone',56:'water'}[k])
            elif k in (57,58):move(s,ob,roof,'roof')
            elif k in (61,62,64,273,274,279,280,283,284,294,295):
                move(s,ob,greens,'trunk' if k in (273,279,283,294) else 'leaf')
            elif k in (0,4):
                move(s,ob,yard,'ground')
            elif model:
                bpy.data.objects.remove(ob,do_unlink=True)
            else:move(s,ob,far,'ground')
        elif not tag.startswith('HY Nature'):
            move(s,ob,far)
    # Keep dense scans available to Cycles. Every viewport instance follows its source object.
    lod={}
    for ob in trees:
        k=ob.data.name
        if k not in lod:lod[k]=shrink_scan(ob)
        proxy=bpy.data.objects.new('预览 · '+ob.name,lod[k])
        stand.objects.link(proxy)
        proxy.matrix_world=ob.matrix_world.copy()
        proxy.color=(*COLORS['tree'],1)
        proxy.hide_render=True
        if not model:
            proxy.hide_select=True
            constraint=proxy.constraints.new('COPY_TRANSFORMS')
            constraint.target=ob
        else:
            bpy.data.objects.remove(ob,do_unlink=True)
    angle(s,views,'02 · 斜看水钟',(14,-12.6,-6.8),(52,0,-6.16),20.55,9)
    angle(s,views,'03 · 屋脊与台阶',(-.9,-13.8,14.5),(51.3,0.,-6.27),25.05,12)
    angle(s,views,'09 · 掠过屋檐',(19.,-24.6,14.6),(57.,-3.75,-1.76),28.4,11)
    angle(s,views,'10 · 筒瓦与雕花',(28.,13.71,10.32),(58.,10.13,-.23),43.7,11)
    angle(s,views,'04 · 生肖与水弧',(39.4,1.2,-12.95),(48.2,9.3,-12.0),44,9)
    angle(s,views,'05 · 门窗与石刻',(35,4.5,-4.4),(58,0,-4.26),34,11)
    return paths, views


def pack():
    # Only purge unreferenced import leftovers in this new in-memory file.
    # The site file contains archived meshes with fake users and no real
    # object. Remove those empty references in the exported copy only.
    extra=0
    for mesh in bpy.data.meshes:
        if mesh.use_fake_user and mesh.users==1:
            extra+=len(mesh.polygons)
            mesh.use_fake_user=False
    print('Skipped archived faces',extra,flush=True)
    bpy.data.orphans_purge(do_recursive=True)
    # Appending creates empty Library records whose user count stays at one.
    # Check actual linked datablocks and pointers, not the record's own count.
    users=bpy.data.user_map()
    live = [data.name for data in users if data.library]
    live += [lib.name for lib in bpy.data.libraries if users.get(lib)]
    if live:
        raise ValueError(f'外部库仍被引用 {live}')
    for lib in list(bpy.data.libraries):
        bpy.data.libraries.remove(lib)
    for im in list(bpy.data.images):
        if im.type in ('RENDER_RESULT','COMPOSITING') or not im.users:
            continue
        if im.source not in {'FILE','GENERATED'}:
            raise ValueError('外部媒体需单独处理 ' + im.name)
        ext = Path(im.filepath).suffix if not im.is_dirty else '.png'
        if not im.packed_files:
            im.pack()
        if not im.packed_files:
            raise ValueError('无法内嵌 ' + im.name)
        label = im.name.replace('\\','-').replace('/','-')
        label = Path(label).stem + (ext or '.png')
        label = '//textures/' + label
        im.filepath_raw = label
        for part in im.packed_files:
            part.filepath = label
    print('Packed',sum(bool(im.packed_files) for im in bpy.data.images),'images',flush=True)


def display(s, main):
    s.cursor.location = (51,0,-9.5)
    for w in bpy.data.screens:
        for a in w.areas:
            if a.type != 'VIEW_3D':
                continue
            v = a.spaces.active
            v.camera = main
            v.clip_start,v.clip_end = .08,2200.
            v.shading.type = 'SOLID'
            v.shading.color_type = 'OBJECT'
            v.shading.light = 'STUDIO'
            v.shading.studio_light = 'paint.sl'
            v.shading.show_cavity = True
            v.shading.cavity_type = 'SCREEN'
            v.shading.curvature_ridge_factor = .72
            v.shading.curvature_valley_factor = 1.34
            v.shading.show_object_outline = False
            v.shading.background_type = 'VIEWPORT'
            v.shading.background_color = (.184,.233,.29)
            v.overlay.show_overlays = False
            v.show_gizmo = False
            v.lock_camera = False
            rv = v.region_3d
            rv.view_rotation = main.matrix_world.to_quaternion()
            rv.view_location = (52,0,-7.3)
            rv.view_distance = 49.
            rv.view_camera_zoom = 10.
            rv.view_camera_offset = (0.,0.)
            rv.view_perspective = 'CAMERA' if w.name=='Layout' else 'PERSP'
    bpy.context.view_layer.objects.active = main
    for o in bpy.context.selected_objects:
        o.select_set(False)
    main.select_set(True)


def build(p, opts, fix):
    s = p.still.shoot(10)
    base = tuple(p.place(8,p.CASES[8,10][key]) for key in ('eye','aim'))
    updates = p.setup(10,s)
    bpy.context.preferences.edit.keyframe_new_interpolation_type = 'LINEAR'
    bpy.context.preferences.filepaths.file_preview_type = 'NONE'
    bpy.context.preferences.filepaths.save_version = 0
    p.pose(10,s,updates,72,base)
    s.name = '海晏堂 · 西面'
    s['HY10_source'] = 'V17.9 7d8bea3 | shot-10-scene | 8.blend'
    s['HY10_scope'] = '海晏堂西立面。建筑装饰、植栽和水法为美术推演。'
    s['HY10_config'] = '0–143 / 24 fps · 第 72 帧 · 25.2 mm · AgX'
    s['HY10_landing'] = bool(fix)
    s['HY10_model'] = bool(opts.model)
    main = cameras(s,p,base)
    clocks(s,updates)
    if not (opts.still or opts.model):
        guides=group(s.collection,'09  水法运动 · 内置数据',5)
        water.bake_water(s,updates,guides,opts.water_cache,fix)
    paths,views = organize(s,opts.model)
    if opts.model:
        for name in ('V14 froth','V172 spray','V172 splash'):
            ob=s.objects.get(name)
            if ob:bpy.data.objects.remove(ob,do_unlink=True)
    s.camera=main
    bpy.context.view_layer.update()
    s.frame_set(72)
    display(s,main)
    title=bpy.data.texts.new('海晏堂 · 打开说明.txt')
    title.write('圆明园　海晏堂西面　/　第十镜\n\n'
                '当前视图为实体编辑颜色。小键盘 0 退出相机，按住中键环绕，F12 查看材质。\n'
                '基础相机有 7 个角度，选中目标相机后按 Ctrl + 小键盘 0 切换。\n'
                '主镜头 0–143 帧，24 fps，停在 72 帧。\n'
                '分辨率 1920 × 804，默认 50% 预览，低负荷 CPU 两线程，16 采样。\n'
                '来源为 GMyhf/yuanmingyuan 的 V17.9 及 shot-10-scene 素材。装饰、石像和园景为美术推演。\n')
    if '10  夏庭 · 只用于本镜' in s.collection.children:
        title.write('夏庭集合可单独开关，栽植、鸟、蜻蜓都是美术推演。\n'
                    '附加机位在夏庭集合内，随相应物件生成。默认入口仍是第 10 镜。\n'
                    '栽植和生灵采用集合实例，可在资产浏览器的当前文件中查找原件。\n')
        s.name = '海晏堂 · 夏庭'
    if opts.model:
        title.write('建模版保留西面和主体。水弧固定在 72 帧，树冠为编辑轮廓，正式 F12 请用完整版。\n')
    else:
        title.write('树木轮廓只供编辑。F12 自动启用扫描树、园区和飞滴。\n')
        if s.get('HY10_site_faces_skipped',0):
            title.write('保留西面镜头所需周边。远处园区按 68 米范围筛选，非完整园区模型。\n')
    title.write('本文件没有自动运行的脚本。视口的附加物件开关请在大纲视图的集合内调整。\n')
    if not (opts.model or opts.still):
        title.write('轨迹集合供水束几何节点采样，保留隐藏状态即可。收起的飞滴只参与渲染。\n')
    pack()
    print('Saving',opts.file.name,len(s.objects),'objects',flush=True)
    work=opts.file.with_name(opts.file.stem+'.partial.blend')
    if work.exists():raise FileExistsError(work)
    ret=bpy.ops.wm.save_as_mainfile(filepath=str(work),check_existing=False,compress=True,relative_remap=False)
    if 'FINISHED' not in ret or not work.exists():raise OSError('保存失败')
    if opts.file.exists():raise FileExistsError(opts.file)
    work.rename(opts.file)
    print('Saved',opts.file.name,opts.file.stat().st_size,flush=True)
