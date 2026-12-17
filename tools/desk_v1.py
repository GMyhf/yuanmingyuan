"""V13.25 91/92 室内案头水面样片（第六轮推广：Blender 程序化室内/案头场景，cycles-study.py）。

在书案上新增/升级小水面（只加陈设与水面材质，不改既有书卷、笔筒、家具与灯光）：
  * 笔洗（左侧案面）：青瓷圆洗 + 外沿细圆唇 + 内嵌清水水面（细涟漪法线 + 电介质反射）；
  * 水盂（右侧案面）：青瓷小盂 + 清水水面；
  * 笔筒墨面：在既有墨色圆面上加一层略高的墨液水面（深色高光 + 细波）；
  * 砚池：在砚石顶面加浅墨液面。
由 cycles-study.py 在 YMY_DESK=1 时调用 setup(scene, shot)。
"""
import math
import bpy
from mathutils import Vector

DESK_Z = 0.966


def _mat(name, color, rough, metallic=0.0, ior=1.333, scales=None, bump_d=0.0, bump_s=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bs = m.node_tree.nodes.get('Principled BSDF')
    bs.inputs['Base Color'].default_value = (*color, 1)
    bs.inputs['Roughness'].default_value = rough
    bs.inputs['Metallic'].default_value = metallic
    bs.inputs['IOR'].default_value = ior
    if scales and bump_s > 0:
        tr = m.node_tree
        node = lambda t: tr.nodes.new('ShaderNode' + t)
        link = tr.links.new
        geo = node('NewGeometry').outputs['Position']

        def noise(scale, stretch, detail=4):
            vm = node('VectorMath')
            vm.operation = 'MULTIPLY'
            vm.inputs[1].default_value = stretch
            link(geo, vm.inputs[0])
            nd = node('TexNoise')
            nd.inputs['Scale'].default_value = scale
            nd.inputs['Detail'].default_value = detail
            link(vm.outputs[0], nd.inputs[0])
            return nd.outputs['Fac']

        def sc(sock, k):
            mul = node('Math'); mul.operation = 'MULTIPLY'; mul.inputs[1].default_value = k
            link(sock, mul.inputs[0]); return mul.outputs[0]

        def add(a, b):
            s = node('Math'); s.operation = 'ADD'
            link(a, s.inputs[0]); link(b, s.inputs[1]); return s.outputs[0]

        h = add(add(sc(noise(scales[0], (1.2, .55, 1.0), 3), .50),
                    sc(noise(scales[1], (.45, 1.5, 1.0), 5), .34)),
                sc(noise(scales[2], (1.7, .55, 1.0), 3), .16))
        bump = node('Bump')
        bump.inputs['Distance'].default_value = bump_d
        bump.inputs['Strength'].default_value = bump_s
        link(h, bump.inputs['Height'])
        link(bump.outputs[0], bs.inputs['Normal'])
    return m


def _cylinder(radius, depth, loc, mat, vertices=48, rot=None):
    bpy.ops.mesh.primitive_cylinder_add(vertices=vertices, radius=radius, depth=depth, location=loc)
    o = bpy.context.object
    if rot is not None:
        o.rotation_euler = rot
    o.data.materials.append(mat)
    for f in o.data.polygons:
        f.use_smooth = True
    return o


def _torus(major, minor, loc, mat):
    bpy.ops.mesh.primitive_torus_add(major_radius=major, minor_radius=minor, major_segments=64, minor_segments=16, location=loc)
    o = bpy.context.object
    o.data.materials.append(mat)
    for f in o.data.polygons:
        f.use_smooth = True
    return o


def setup(scene, shot):
    jade = bpy.data.materials.get('Celadon')
    if jade is None:
        jade = _mat('Celadon', (.18, .39, .34), .42)
    clear = _mat('Desk water', (.135, .315, .30), .032, 0.0, 1.333, scales=(28, 95, 240), bump_d=.0022, bump_s=.30)
    ink_w = _mat('Ink water', (.0105, .0125, .0145), .045, 0.0, 1.333, scales=(24, 82, 210), bump_d=.0014, bump_s=.22)

    def bowl(x, y, R, H, wall):
        """青瓷洗/盂：外筒 + 圆唇；水面内嵌略低于唇口。"""
        top = DESK_Z + H
        _cylinder(R, H - .014, (x, y, DESK_Z + (H - .014) / 2), jade)
        _torus(R * 0.975, wall, (x, y, top - wall * .8), jade)
        _cylinder(R * 0.88, .004, (x, y, top - .015), clear, vertices=64)

    # 笔洗（左前案面）、水盂（右前案面）、小茶盏（左前近栏，92 近景可见）
    bowl(-1.02, -.145, .090, .050, .0085)
    bowl(1.185, -.165, .063, .074, .0065)
    bowl(-.92, -.335, .052, .055, .006)
    # 笔筒墨液面（既有墨面 z=1.216，r=.108；略抬 2.5 mm）
    _cylinder(.104, .003, (.97, .49, 1.2185), ink_w, vertices=64)
    # 砚池墨液面（砚石顶 z≈1.0215）
    bpy.ops.mesh.primitive_cube_add(size=1, location=(.98, -.105, 1.0233))
    slab = bpy.context.object
    slab.dimensions = (.15, .205, .003)
    slab.data.materials.append(ink_w)
    print('[desk] water objects added', flush=True)
