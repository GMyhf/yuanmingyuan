"""Local changes for the west façade. Called by v180_courtyard.py."""
import os
from pathlib import Path
import sys
import time

import bpy
from mathutils import Vector


def joinery(scene):
    """只往西面已有门洞上加木线、分缝和环扣。形制为美术推演，不动门洞和墙体。"""
    import bpy
    import math
    from v150_real import Skin

    def finish(label, dark, light, metal):
        m = bpy.data.materials.new('HY10 ' + label)
        if m.node_tree is None:
            m.use_nodes = True
        s = Skin(m)
        grain = s.noise((15, 14, 2.8) if not metal else (27, 27, 27), 3)
        s.put(s.bs.inputs['Base Color'], s.mix(s.span(grain, .28, .72), dark, light))
        s.put(s.bs.inputs['Roughness'], s.span(grain, .24, .76, .32, .57))
        s.bs.inputs['Metallic'].default_value = metal
        s.bump(grain, .0016, .26)
        return m

    oak = finish('dark lacquer', (.041, .010, .006), (.17, .041, .019), 0.)
    brass = finish('aged brass', (.067, .041, .019), (.34, .185, .057), .83)

    def moulding(name, mat, radius, paths):
        curve = bpy.data.curves.new('HY10 ' + name, 'CURVE')
        curve.dimensions, curve.bevel_depth, curve.bevel_resolution = '3D', radius, 2
        curve.use_fill_caps = True
        curve.materials.append(mat)
        for path in paths:
            line = curve.splines.new('POLY')
            line.points.add(len(path) - 1)
            for pt, xyz in zip(line.points, path):
                pt.co = (*xyz, 1)
        scene.collection.objects.link(bpy.data.objects.new(curve.name, curve))

    # 8.blend 的 Garden.052 西门平面在 X=58.28，宽 2.60 m，起拱处 Z=-5.68。
    def arc(x, y, z, r, steps=32, half=False):
        a = math.pi * (1 if half else 2) / steps
        return [(x, y + r * math.cos(i * a), z + r * math.sin(i * a)) for i in range(steps + 1)]

    rails, beads, pulls = [], [], []
    for sign in (-1, 1):
        for edge in (.046, 1.207):
            rails.append([(58.262, sign * edge, -9.34), (58.262, sign * edge, -5.68)])
        for z in (-9.23, -8.07, -5.68):
            rails.append([(58.26, sign * .08, z), (58.26, sign * 1.22, z)])
        for lo, hi in ((-9.12, -8.19), (-7.95, -5.80)):
            beads.append([(58.25, sign * y, z) for y, z in
                          ((.16, lo), (1.09, lo), (1.09, hi), (.16, hi), (.16, lo))])
        pulls.extend([arc(58.21, sign * .205, -7.61, .085), arc(58.17, sign * .205, -7.76, .115)])
        pulls.append([(58.27, sign * .205, -7.61), (58.15, sign * .205, -7.61)])
    for i in range(1, 8):
        a = i * math.pi / 8
        beads.append([(58.25, r * math.cos(a), -5.68 + r * math.sin(a)) for r in (.24, 1.16)])
    rails.append(arc(58.262, 0, -5.68, 1.207, half=True))
    beads.append(arc(58.25, 0, -5.68, .24, half=True))
    moulding('stiles', oak, .048, rails)
    moulding('beads', oak, .026, beads)
    moulding('rings', brass, .024, pulls)

    # 取已有西窗棂的中线，不动原玻璃，细分现有格心。
    mullions = []
    for spline in scene.objects['West window tracery'].data.splines:
        if len(spline.points) != 2:
            continue
        a, b = (v.co for v in spline.points)
        if abs(a.z + 7.65) < .02 and abs(a.y - b.y) > 1.5:
            mid = (a.y + b.y) / 2
            for dz in (-.52, .37, .73, 1.47, 1.83):
                mullions.append([(58.23, u, a.z + dz) for u in (a.y, b.y)])
            for dy in (-.625, -.208, .208, .625):
                mullions.append([(58.23, mid+dy, z) for z in (-8.61, -5.35)])
    if mullions:
        moulding('sash', brass, .016, mullions)


def vertex_array(mesh):
    import numpy as np
    co = np.empty((len(mesh.vertices), 3), dtype='f')
    mesh.vertices.foreach_get('co', co.ravel())
    return co


def surface(label):
    import bpy
    from v150_real import Skin
    mat = bpy.data.materials.new('HY10 ' + label)
    if mat.node_tree is None:
        mat.use_nodes = True
    return mat, Skin(mat)


def relief(scene):
    """参考 Noon-10 的团花和卷草。装饰均为推演，不当作实测尺寸。"""
    import numpy as np
    from geometry9 import tube, batch
    mat, s = surface('cut limestone')
    s.color = s.mix(s.span(s.noise((2, 2, 2), 5), .27, .72),
                    (.34, .31, .268), (.61, .54, .45))
    s.rough(.61)
    s.bump(s.noise((26, 26, 26), 4), .0038)
    parts = []

    def strand(x, y, z, r):
        parts.append(tube(np.stack(np.broadcast_arrays(x, y, z), 1), r))

    a = np.linspace(0, 2*np.pi, 57)

    def flower(x, y, z, radius, petals=8):
        for mul in (1., .85, .24):
            strand(x, y + radius*mul*np.cos(a), z + radius*mul*np.sin(a), .061*radius+.009)
        for b in np.arange(petals) * 2*np.pi/petals:
            u, v = radius*(.52+.30*np.cos(a)), radius*.122*np.sin(a)
            strand(x-.031-.016*np.cos(a), y+u*np.cos(b)-v*np.sin(b),
                   z+u*np.sin(b)+v*np.cos(b), .045*radius+.012)

    flower(57.385, 0, 4.96, .73, 12)
    flower(57.778, 0, 2.05, .68)
    for sign in (-1, 1):
        flower(57.56, sign*5.92, .86, .48)
        for x, y, z, r in [(53.78, 2.14, -11.04, .99), (57.76, .9, 2.05, .51),
                           (57.36, 2.37, 4.55, .47)]:
            for e in (-1, 1):
                t = np.linspace(0, 1, 64)
                q = t * 8.78
                strand(x-.019*np.cos(q), sign*(y+r*(1-t*.87)*np.sin(q)),
                       z+e*r*(1.04-(1-.87*t)*np.cos(q)), r*(.036+.06*np.sin(t*2.87)))
    for y in np.linspace(-4.2, 4.2, 15):
        flower(53.697, y, -8.92, .25, 6)
    batch('HY10 relief', parts, mat)


def vase(scene):
    """Optional study only. Keep the original basin and share its aged stone."""
    import numpy as np
    from geometry9 import batch, grid
    from haiyan_tiles import source_tint, apply_tint

    basin = scene.objects['Garden.054']
    xyz = vertex_array(basin.data)
    world = np.asarray(basin.matrix_world)
    xyz = xyz @ world[:3, :3].T + world[:3, 3]
    mask = (np.hypot(xyz[:, 0] - 40.1, xyz[:, 1]) < 2.0) & (xyz[:, 2] > -14.1)
    if not mask.any():
        raise ValueError('请核对原水盘位置')
    tint = np.median(source_tint(basin)[mask], axis=0)
    mat = basin.data.materials[0]
    a = np.arange(128) * (2*np.pi/128)
    rings = []
    for z, rad in [(-13.92, .71), (-13.59, .58), (-13.54, .62), (-13.49, .54),
                   (-13.39, .48), (-13.35, .52), (-13.30, .46), (-12.99, .35),
                   (-12.70, .31), (-12.61, .34), (-12.46, .48), (-12.37, .65),
                   (-12.30, .67), (-12.29, .54), (-12.34, .48), (-12.46, .002)]:
        r = .34 * rad * (1+.026*np.cos(32*a))
        rings.append(np.stack((40.1 + r*np.cos(a), r*np.sin(a), np.full_like(a, -13.85 + (z + 13.92)*.30)), 1))
    ob = batch('HY10 vase', [(np.concatenate(rings), grid(len(rings), len(a), True))], mat)
    apply_tint(ob, tint)


def near_only(scene):
    """Optional workstation optimisation. Retain site terrain and local surroundings."""
    if os.getenv('HY10_LOCAL')!='1':
        return
    # Compact acceleration structure, with original image and mesh detail.
    # Available on the 5.2.5 CPU renderer. No change to global preferences.
    if hasattr(scene.cycles,'debug_use_compact_bvh'):
        scene.cycles.debug_use_compact_bvh=True
    count=0
    bpy.context.view_layer.update()
    for ob in list(scene.objects):
        if ob.hide_render or ob.type!='MESH' or not ob.name.startswith('Garden.'):
            continue
        k=ob.name[7:]
        if not k.isdigit() or int(k) in (1,4,50,51,52,53,54,55,56,57,58,59,60,61,62,63,64,296):
            continue
        corners=[ob.matrix_world@Vector(c) for c in ob.bound_box]
        dx=max(0.,min(v.x for v in corners)-55.,55.-max(v.x for v in corners))
        dy=max(0.,min(v.y for v in corners),-max(v.y for v in corners))
        if dx*dx+dy*dy>68.**2:
            count+=len(ob.data.polygons)
            ob.hide_render=True
    scene['HY10_site_faces_skipped']=count
    print('HY10 Local camera range, site faces omitted',count,flush=True)


def cpu_preview(p, threads, n):
    """仅给 CPU 单机试帧。复用 v140_previs 的加载、完整 setup 链、逐帧函数和命名。"""
    import bpy
    out, width, spp = Path(sys.argv[1]), int(sys.argv[2]), int(sys.argv[3])
    frames = [int(k) for k in sys.argv[5:]]
    if not (threads > 0 and width > 0 and spp > 0 and frames and
            all(0 <= f < p.FRAMES[n] for f in frames)):
        raise ValueError(f'需要正线程数、宽度、采样数和 0–{p.FRAMES[n]-1} 的帧号')
    directory = out / f'{n:02}'
    directory.mkdir(exist_ok=True, parents=True)
    scene = p.still.shoot(n)
    shot = p.still.SHOTS[n][0]
    base = tuple(p.place(shot, p.CASES[shot, n][key]) for key in ('eye', 'aim'))
    updates = p.setup(n, scene)
    r = scene.render
    r.threads_mode, r.threads = 'FIXED', threads
    scene.cycles.device, scene.cycles.samples, scene.cycles.use_denoising = 'CPU', spp, True
    r.use_motion_blur = os.getenv('V140_BLUR') == '1'
    r.motion_blur_shutter, r.motion_blur_position = .5, 'CENTER'
    bpy.context.preferences.edit.keyframe_new_interpolation_type = 'LINEAR'
    r.resolution_x, r.resolution_y, r.resolution_percentage = width, width * 9 // 16, 100
    r.image_settings.file_format, r.image_settings.color_mode = 'PNG', 'RGB'
    r.use_persistent_data = False
    if os.getenv('V140_CROP') == '1':
        # 同 v140_previs，只算成片窗口及光晕余量。仍输出完整尺寸，以便按原流程裁切。
        height = r.resolution_y
        keep = round(width / 2.39 / 2) * 2
        top = int((height-keep) * .45)
        r.use_border, r.use_crop_to_border = True, False
        r.border_min_x, r.border_max_x = 0, 1
        r.border_min_y = max(0, 1-(top+keep)/height-.03)
        r.border_max_y = min(1, 1-top/height+.03)
    print('READY', n, 'CPU', threads, flush=True)
    for f in frames:
        target = directory / f'{f:04}.png'
        if target.exists():
            raise FileExistsError(target)
        start = time.monotonic()
        (p.blurred if r.use_motion_blur else p.pose)(n, scene, updates, f, base)
        temp = directory / f'.{f:04}.png'
        r.filepath = str(temp.absolute())
        bpy.ops.render.render(write_still=True)
        temp.replace(target)
        print('FRAME_DONE', f, round(time.monotonic() - start, 1), flush=True)
