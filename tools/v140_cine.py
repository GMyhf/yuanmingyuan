"""V14.0 电影感静帧：三个机位、各两种光线。坐标一律用园区世界坐标（x 东、y 高、z 南，米）。

帧号只用来区分光线方案，不是连续动画：
  16 舟行福海 154 晨光金雾 / 155 日出前青灰雾
  13 穿廊     150 西南斜阳 / 151 廊端逆光
  5  方壶胜境 100 落日     / 101 暮色掌灯
只改相机、灯光、大气与水面材质；建筑几何不动。灯火与雾为艺术处理。
"""
import math
import bpy
import numpy as np
from mathutils import Vector

ORIGIN = {5: (912.7, 138.6, -219.4), 13: (107.7, 2.9, 476), 16: (806, 1.1, 1), 4: (846.2, 73.5, 96.6), 11: (2480, 420, -560)}

# sun: 罗盘方位角（北 0、东 90）、高度角；mist: 贴地雾 (顶高, 密度)；air: 全局空气密度
CASES = {
    (16, 154): dict(eye=(790.5, .8, -4.6), aim=(805.4, 1.55, -9.9), lens=50, focus=(803.6, 1.4, -8.4), fstop=2.2,
                    sun=(62, 8), power=11, color=(1, .64, .34), size=.02, sky=.10, air=.0020, mist=(2.6, .016), ev=-.3),
    (16, 155): dict(eye=(790.5, .8, -4.6), aim=(805.4, 1.55, -9.9), lens=50, focus=(803.6, 1.4, -8.4), fstop=2.2,
                    sun=(62, 2), power=.6, color=(1, .72, .55), size=.2, sky=.45, air=.007, mist=(3.5, .035), ev=1.15),
    (13, 150): dict(eye=(94.6, 2.2, 476.7), aim=(74, 2.62, 475.95), lens=52, focus=(76, 2.4, 476), fstop=1.8,
                    sun=(218, 13), power=13, color=(1, .70, .40), size=.012, sky=.13, air=.004, mist=None, ev=.5),
    (13, 151): dict(eye=(94.6, 2.2, 476.7), aim=(74, 2.62, 475.95), lens=52, focus=(76, 2.4, 476), fstop=1.8,
                    sun=(258, 9), power=16, color=(1, .62, .32), size=.012, sky=.09, air=.008, mist=None, ev=1.05),
    (5, 100): dict(eye=(968, 1.7, -288), aim=(898, 11, -372), lens=38, focus=(905, 8, -350), fstop=5.6,
                   sun=(290, 6), power=9, color=(1, .56, .26), size=.015, sky=.08, air=.0014, mist=(2.5, .006), ev=-.05),
    (5, 101): dict(eye=(968, 1.7, -288), aim=(898, 11, -372), lens=38, focus=(905, 8, -350), fstop=4,
                   sun=(300, -.5), power=.15, color=(1, .5, .3), size=.1, sky=.30, air=.0020, mist=(2.5, .012), ev=.55,
                   lamps=[(900, 7.3, -341), (853, 7.3, -341), (947, 7.3, -341)]),
}


def place(shot, p):
    ox, oy, oz = ORIGIN.get(shot, (0, 0, 0))   # 其余场景直接用本地坐标 (x, 高, -y)
    return Vector((p[0] - ox, oz - p[2], p[1] - oy))


def bearing(az, el):
    a, e = math.radians(az), math.radians(el)
    return Vector((math.sin(a) * math.cos(e), math.cos(a) * math.cos(e), math.sin(e)))


def world(scene, az, el, strength):
    tree = scene.world.node_tree
    tree.nodes.clear()
    sky = tree.nodes.new('ShaderNodeTexSky')
    sky.sky_type = 'MULTIPLE_SCATTERING'
    sky.sun_disc = False
    sky.sun_elevation = math.radians(el)
    sky.sun_rotation = math.radians(az)
    sky.aerosol_density = 1.6
    bg = tree.nodes.new('ShaderNodeBackground')
    bg.inputs[1].default_value = strength
    out = tree.nodes.new('ShaderNodeOutputWorld')
    tree.links.new(sky.outputs[0], bg.inputs[0])
    tree.links.new(bg.outputs[0], out.inputs['Surface'])


def haze(name, shot, centre, half, bottom, top, density, noise=False):
    bpy.ops.mesh.primitive_cube_add(size=2)
    box = bpy.context.object
    box.name = name
    lo, hi = place(shot, (centre[0], bottom, centre[1])), place(shot, (centre[0], top, centre[1]))
    box.location = (lo + hi) / 2
    box.scale = (half, half, (top - bottom) / 2)
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    t = mat.node_tree
    t.nodes.clear()
    s = t.nodes.new('ShaderNodeVolumeScatter')
    s.inputs['Color'].default_value = (.93, .95, 1, 1)
    s.inputs['Density'].default_value = density
    s.inputs['Anisotropy'].default_value = .62
    t.links.new(s.outputs[0], t.nodes.new('ShaderNodeOutputMaterial').inputs['Volume'])
    if noise:
        # 高度衰减 × 大尺度噪声，避免雾面像一块平板
        c = t.nodes.new('ShaderNodeTexCoord')
        xyz = t.nodes.new('ShaderNodeSeparateXYZ')
        t.links.new(c.outputs['Generated'], xyz.inputs[0])
        fall = t.nodes.new('ShaderNodeMapRange')
        fall.interpolation_type = 'SMOOTHSTEP'
        fall.inputs['From Min'].default_value = 1
        fall.inputs['From Max'].default_value = .1
        t.links.new(xyz.outputs['Z'], fall.inputs[0])
        n = t.nodes.new('ShaderNodeTexNoise')
        n.inputs['Scale'].default_value = .09
        n.inputs['Detail'].default_value = 3
        geo = t.nodes.new('ShaderNodeNewGeometry')
        t.links.new(geo.outputs['Position'], n.inputs['Vector'])
        r = t.nodes.new('ShaderNodeMapRange')
        r.inputs['From Min'].default_value = .38
        r.inputs['From Max'].default_value = .66
        t.links.new(n.outputs[0], r.inputs[0])
        a = t.nodes.new('ShaderNodeMath'); a.operation = 'MULTIPLY'
        t.links.new(fall.outputs[0], a.inputs[0]); t.links.new(r.outputs[0], a.inputs[1])
        b = t.nodes.new('ShaderNodeMath'); b.operation = 'MULTIPLY'; b.inputs[1].default_value = density
        t.links.new(a.outputs[0], b.inputs[0]); t.links.new(b.outputs[0], s.inputs['Density'])
    box.data.materials.append(mat)
    return box


def tame_white(scene):
    """石灯、台座等导出时丢了贴图，顶点色退成近纯白；压回旧汉白玉的反照率。"""
    for o in scene.objects:
        if o.type != 'MESH' or not o.name.startswith('Garden') or o.data.get('v140'):
            continue
        attr = o.data.color_attributes.get('Tint')
        if not attr or not o.data.materials or o.data.materials[0].get('family') != 'other':
            continue
        v = np.empty(len(attr.data) * 4, 'f')
        attr.data.foreach_get('color', v)
        v = v.reshape(-1, 4)
        white = v[:, :3].min(1) > .5
        if white.any():
            v[white, :3] = (.40, .37, .31)
            attr.data.foreach_set('color', v.ravel())
        o.data['v140'] = True


def direct(scene, cam, sun, shot, f):
    c = CASES[shot, f]
    for o in list(scene.objects):
        if o.name.startswith('V140 '):
            bpy.data.objects.remove(o, do_unlink=True)
        elif o.type == 'LIGHT' and o is not sun:
            o.hide_render = True  # 旧补光只停用不删除，人物动作脚本可能还引用
    tame_white(scene)
    lantern = bpy.data.materials.get('Silk lantern')
    if lantern:
        lantern.node_tree.nodes['Principled BSDF'].inputs['Emission Strength'].default_value = .16
    cam.animation_data_clear()
    eye, aim = place(shot, c['eye']), place(shot, c['aim'])
    cam.location = eye
    cam.rotation_euler = (aim - eye).to_track_quat('-Z', 'Y').to_euler()
    cam.data.sensor_width = 36
    cam.data.lens = c['lens']
    cam.data.clip_start = .05
    cam.data.dof.use_dof = True
    cam.data.dof.focus_object = None
    axis = (aim - eye).normalized()
    cam.data.dof.focus_distance = (place(shot, c['focus']) - eye).dot(axis)
    cam.data.dof.aperture_fstop = c['fstop']
    cam.data.dof.aperture_blades = 9

    az, el = c['sun']
    sun.rotation_euler = bearing(az, el).to_track_quat('Z', 'Y').to_euler()
    sun.data.energy, sun.data.color, sun.data.angle = c['power'], c['color'], c['size']
    world(scene, az, el, c['sky'])
    centre = (c['eye'][0], c['eye'][2])
    floor = c.get('floor', 0)
    if c['air']:
        haze('V140 air', shot, c.get('air_centre', centre), c.get('air_half', 1400), floor - 3, floor + c.get('air_top', 70), c['air'])
    if c['mist']:
        haze('V140 mist', shot, centre, 500, floor - .2, floor + c['mist'][0], c['mist'][1], noise=True)
    for p in c.get('lamps', ()):
        lamp = bpy.data.lights.new('V140 lamp', 'POINT')
        lamp.energy, lamp.color, lamp.shadow_soft_size = c.get('lamp_power', 1000), c.get('lamp_color', (1, .46, .16)), .35
        o = bpy.data.objects.new('V140 lamp', lamp)
        o.location = place(shot, p)
        o.visible_glossy = o.visible_camera = o.visible_volume_scatter = False  # 只照亮屋内，不在水里映出灯泡
        scene.collection.objects.link(o)

    scene.cycles.max_bounces = 8
    scene.cycles.volume_bounces = 1
    scene.cycles.sample_clamp_indirect = 6
    scene.view_settings.view_transform = 'AgX'
    scene.view_settings.look = 'AgX - Medium High Contrast'
    scene.view_settings.exposure = c['ev']
    print('V140', shot, f, tuple(round(x, 2) for x in cam.location), flush=True)
