import bpy
import math
import random
import numpy as np
from mathutils import Vector
from math import sin, cos, pi
from studio import M, box, group, item, mesh, vv

# Cameras are defined by their target, horizontal bearing from front, elevation,
# image-plane distance, start/end focus points, and their own pull timing.
SHOTS = {
    'A': (
        94,
        5.6,
        ((57, 4, 11), -37, 22, 733),
        ((35, -19, 6), -26, 29, 614),
        (54, -7, 30),
        (26, -21, 0),
        0.025,
        0.28,
    ),
    'B': (
        92,
        5.0,
        ((55, 6, 12), -1, 27, 706),
        ((31, -17, 6), 10, 37, 651),
        (56, -6, 30),
        (33, -11, 0),
        0.04,
        0.30,
    ),
    'C': (
        93,
        4.1,
        ((58, 15, 11), -17, 18.5, 715),
        ((27, -13, 6), -13.5, 31, 681),
        (59, 14, 30),
        (34, -26, 0),
        0.074,
        0.293,
    ),
}


def smooth(x):
    return x * x * x * (10 + x * (-15 + 6 * x))


def setup_cam(code):
    group('五 · 机位')
    lens, fstop, begin, end, f1, f2, t1, t2 = SHOTS[code]
    data = bpy.data.cameras.new('墨痕 ' + code)
    data.sensor_width = 36.0
    data.sensor_fit = 'HORIZONTAL'
    data.lens = lens
    data.clip_start = 0.009
    data.clip_end = 40
    data.dof.use_dof = True
    data.dof.aperture_fstop = fstop
    data.dof.aperture_blades = 11
    cam = item('第 16 镜 · ' + code, data)
    bpy.context.scene.camera = cam
    cam.rotation_mode = 'QUATERNION'
    for f in range(-1, 121):
        t = f / 119
        u = t * 0.74 + smooth(t) * 0.26

        def mix(a, b):
            return a + (b - a) * u

        center = vv(begin[0]).lerp(vv(end[0]), u)
        az, el, rad = [mix(a, b) for a, b in zip(begin[1:], end[1:])]
        az = math.radians(az)
        el = math.radians(el)
        vec = Vector((sin(az) * cos(el), -cos(az) * cos(el), sin(el)))
        pos = center + vec * (0.001 * rad)
        cam.location = pos
        cam.rotation_quaternion = (-vec).to_track_quat('-Z', 'Y')
        d1 = (pos - vv(f1)).dot(vec)
        d2 = (pos - vv(f2)).dot(vec)
        q = smooth(min(1, max(0, (t - t1) / (t2 - t1))))
        data.dof.focus_distance = 1 / ((1 - q) / d1 + q / d2)
        cam.keyframe_insert(data_path='location', frame=f)
        cam.keyframe_insert(data_path='rotation_quaternion', frame=f)
        data.keyframe_insert(data_path='dof.focus_distance', frame=f)
        if code == 'C':
            data.dof.aperture_fstop = 4.15 + 2.68 * smooth(min(1, max(0, (t - 0.13) / 0.41)))
            data.keyframe_insert(data_path='dof.aperture_fstop', frame=f)
    return cam


def panel(name, p, target, size, power, col, ratio=1):
    a = bpy.data.lights.new(name, 'AREA')
    a.color = col
    a.energy = power
    a.shape = 'RECTANGLE'
    a.size = size * 0.001
    a.size_y = size * ratio * 0.001
    o = item(name, a)
    o.location = vv(p)
    o.rotation_euler = (vv(target) - o.location).to_track_quat('-Z', 'Y').to_euler()
    return o


def light(s):
    group('四 · 午后窗影')
    s.world = bpy.data.worlds.new('漫反射 · 书屋')
    s.world.use_nodes = True
    back = s.world.node_tree.nodes['Background']
    back.inputs[0].default_value = (0.39, 0.67, 1.0, 1)
    back.inputs[1].default_value = 0.114
    s.view_settings.view_transform = 'AgX'
    s.view_settings.look = 'AgX - Medium High Contrast'
    # One exposure across the shot, matched against both neighbouring cuts.
    s.view_settings.exposure = -0.685
    sun = bpy.data.lights.new('西斜窗光', 'SUN')
    sun.color = (1.0, 0.796, 0.53)
    sun.energy = 13.42
    sun.angle = 0.0177
    o = item('西斜窗光', sun)
    incoming = Vector((-1.24, 1.145, 1.0))
    o.location = incoming
    o.rotation_euler = (-incoming).to_track_quat('-Z', 'Y').to_euler()
    panel('天光 · 左窗', (-892, 144, 547), (15, 0, 0), 841, 1.44, (0.52, 0.819, 1.0), 1.18)
    panel('窗纸 · 补边', (146, 706, 270), (126, 72, 0), 487, 0.55, (1.0, 0.765, 0.54), 0.43)
    panel('书案 · 暗面', (423, -362, 178), (10, 0, 5), 376, 0.322, (0.67, 0.81, 1.0), 0.69)
    panel('左侧窄窗 · 笔锋', (-285, -75, 91), (84, 12, 19), 110, 0.423, (0.78, 0.868, 1.0), 1.9)
    panel('轮廓 · 反射', (-175, 299, 148), (69, 14, 18), 164, 0.62, (1.0, 0.782, 0.466), 0.23)
    panel('窗纸反光 · 左前', (-90, -378, 287), (99, 8, 26), 214, 0.453, (1.0, 0.84, 0.65), 0.48)
    panel('墨锋 · 一线天', (-76, 11, 288), (72, 15, 28), 97, 0.685, (1.0, 0.779, 0.576), 0.11)
    panel('沿窗反光 · 毫丝', (31, 189, 120), (70, 12, 29), 128, 0.138, (1.0, 0.807, 0.511), 0.11)
    screen(incoming)
    import spring

    spring.build(incoming)


def screen(direction):
    # Dimensional bamboo and timber mullions placed in the path of sunlight.
    a = M('窗格 · 遮光', (0.025, 0.019, 0.011), 0.92)

    def cast(x, y, h):
        return np.array((x + h * direction.x, y + h * direction.y, h))

    def lattice(x, y, w, h, angle, level):
        ob = box('漏窗 · 格', cast(x, y, level), (w, h, 2), a, 0, angle)
        ob.visible_camera = False
        return ob

    lattice(-235, 20, 275, 1533, -0.16, 663)
    lattice(267, 15, 154, 1441, -0.16, 663)
    lattice(14, 184, 1254, 123, -0.305, 666)
    lattice(0, -150, 1243, 131, 0.155, 666)
    lattice(-84, 2, 9, 622, -0.16, 663)
    lattice(191, 12, 20, 703, -0.16, 663)
    lattice(0, 126, 45, 1460, 1.20, 628)
    for k in [-22, 5, 34]:
        lattice(9, -122 + k, 14, 866, 1.738, 645)
    rng = random.Random(5523)

    def leaves(base, num, rot, size, h):
        v = []
        f = []

        def petiole(p, d, ang, width, leaf):
            start = len(v)
            for j in range(11):
                u = j / 10
                w = width * ((0.001 + sin(pi * u)) ** 0.64 * (1.25 - 0.5 * u) if leaf else 1.1 - u)
                offset = d * (u * 0.38 - u * u * 0.38)
                center = p + d * u * np.array((cos(ang), sin(ang))) + np.array((0, offset))
                side = np.array((-sin(ang), cos(ang)))
                for sign in [-1, 1]:
                    v.append(cast(*(center + side * (w * sign)), h))
                if j:
                    i = start + j * 2
                    f.append((i - 2, i, i + 1, i - 1))

        for b in range(num):
            start = np.array(base) + rng.uniform(-26, 26) * np.array([cos(rot + 0.5), sin(rot + 0.5)])
            length = rng.uniform(74, 196) * size
            theta = rot + rng.uniform(-0.68, 0.68)
            petiole(start, length, theta, 1.8 * size, False)
            for j in range(7):
                u = 0.41 + 0.085 * j
                p = (
                    start
                    + length * u * np.array((cos(theta), sin(theta)))
                    + np.array((0, length * (u * 0.38 - u * u * 0.38)))
                )
                ang = theta + (-1) ** j * rng.uniform(0.35, 1.18)
                petiole(p, rng.uniform(42, 114) * size, ang, rng.uniform(3.6, 9.0) * size, True)
        o = mesh('竹叶 · 动影', v, f, a, False)
        o.visible_camera = False
        phase = rot * 42.0
        for fr in range(-2, 123, 2):
            t = fr / 24
            x = 5.1 * t + 5.4 * sin(t * 1.46 + phase) + 1.32 * cos(3.2 * t + phase * 0.83)
            y = -0.77 * t + 6 * sin(t * 1.12 + phase * 0.61) + 0.62 * sin(4 * t + phase)
            o.location = vv((x, y, 0))
            o.keyframe_insert(data_path='location', frame=fr)

    leaves((-131, 154), 6, -0.673, 1.015, 256)
    leaves((287, 27), 5, -2.37, 0.90, 321)
    leaves((-165, -145), 4, 0.633, 0.915, 211)
