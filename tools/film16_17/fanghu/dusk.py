"""Directional late-evening sky and optical air path over the lake."""

from math import radians, sin, cos
import bpy
import mathutils
import numpy as np
from studio import Graph, arrange, key, mat, mesh, obj

AZ = -57.35
ALT = 5.72


def direction(az, el):
    a = radians(az)
    e = radians(el)
    return (sin(a) * cos(e), cos(a) * cos(e), sin(e))


SUN = direction(AZ, ALT)


def sky(scene):
    w = bpy.data.worlds.new('福海 · 西天')
    scene.world = w
    g = Graph(w)
    ray = g.node('TexCoord').outputs['Generated']
    z = g.part(ray, 2)
    el = g.m('MAXIMUM', z, 0.004)
    horizon = g.ramp(
        g.mul(el, 1.79),
        [
            (0, (1.06, 0.49, 0.294)),
            (0.07, (1.92, 1.02, 0.50)),
            (0.17, (1.105, 0.798, 0.587)),
            (0.34, (0.303, 0.426, 0.615)),
            (0.64, (0.175, 0.265, 0.46)),
            (1, (0.085, 0.16, 0.32)),
        ],
        '天光色温',
    )
    radius = g.vec('DISTANCE', ray, SUN)

    def falloff(r, k):
        return g.m('EXPONENT', g.mul(g.m('POWER', radius, k), -1 / (r**k)))

    # Perspective projection onto a high layer. Integrate thin wind-blown wisps into the sky itself.
    high = g.vscale(ray, g.m('DIVIDE', 1, g.plus(el, 0.073)))
    high = g.tint(high, (1.025, 1.80, 0.9))
    drift = g.node('CombineXYZ', '高空横风')
    for t in (-1, 0, 167, 168):
        key(drift.inputs[0], 'default_value', t, t * 0.00055)
    high = g.vec('ADD', high, drift.outputs[0])
    n = g.noise(high, 0.887, 6.75, 0.59, 0.26, '高云 · 浮丝')
    stratus = g.m('MULTIPLY_ADD', n, 3.55, -1.445, clamp=True)
    stratus = g.mul(stratus, g.m('MULTIPLY_ADD', el, 12, -0.17, clamp=True))
    lift = falloff(0.353, 1.55)
    cloud = g.mix((0.164, 0.174, 0.228), (0.922, 0.454, 0.215), lift)
    c = g.mix(horizon, cloud, g.mul(stratus, 0.85))
    # The clean-sky capture supplies the fine cloud scale. Use the layers below
    # the captured sun; the physical disk and the light in the scene are separate.
    uv = g.tint(ray, (-1.0, -1.0, 1.69))
    dome = g.image('kloofendal_38d_partly_cloudy_puresky.hdr', uv, env=True)
    warmth = g.m('DIVIDE', g.part(dome, 0), g.m('MAXIMUM', g.part(dome, 2), 0.001))
    overcast = g.m('MULTIPLY_ADD', warmth, 2.65, -1.56, clamp=True)
    value = g.m('MINIMUM', g.part(dome, 0), 2.4)
    tex = g.mix((0.148, 0.254, 0.466), (0.985, 0.465, 0.247), overcast)
    tex = g.vscale(tex, g.m('MULTIPLY_ADD', value, 0.58, 0.46))
    tex = g.vec('ADD', tex, g.vscale((1.23, 0.555, 0.198), lift))
    c = g.mix(c, tex, g.mul(0.443, g.m('MULTIPLY_ADD', el, 10, -0.49, clamp=True)))
    # Forward scattering and a small photosphere. Distant light has a matching vector.
    c = g.vec('ADD', c, g.vscale((1.488, 0.716, 0.254), lift))
    c = g.vec('ADD', c, g.vscale((5.8, 2.31, 0.474), falloff(0.092, 1.26)))
    c = g.vec('ADD', c, g.vscale((11.05, 3.62, 0.654), falloff(0.027, 1.1)))
    disk = g.m('MULTIPLY_ADD', radius, -700, 4.35, clamp=True)
    lamp = g.node('LightPath').outputs['Is Camera Ray']
    disk = g.mul(disk, g.m('MULTIPLY_ADD', lamp, 0.218, 0.782))
    c = g.vec('ADD', c, g.vscale((174, 76, 12.5), disk))
    # Cooler open-sky fill on the shaded bracket sets. The glint comes from the matching solar light.
    lp = g.node('LightPath').outputs
    cover = g.m('MAXIMUM', lp['Is Camera Ray'], lp['Is Glossy Ray'])
    fill = g.mix((0.55, 0.413, 0.33), (0.212, 0.306, 0.465), g.mul(el, 2.2))
    illum = g.mix(fill, c, cover)
    bg = g.node('Background')
    g.end(g.add(bg, illum, 1.0), True)
    w.cycles.sampling_method = 'MANUAL'
    w.cycles.sample_map_resolution = 512
    data = bpy.data.lights.new('夕照 · 檐脊轮廓', 'SUN')
    data.energy = 5.6
    data.angle = radians(0.86)
    data.color = (1, 0.519, 0.23)
    ob = obj('夕照 · 西南偏光', data, '00 · 摄影与天光')
    ob.visible_glossy = False
    # A separate low-strength specular lobe lets the wind break the path into small glints.
    dot = bpy.data.lights.new('水上碎光', 'SUN')
    dot.energy = 0.032
    dot.angle = radians(0.59)
    dot.color = (1.0, 0.592, 0.222)
    glint = obj('碎光 · 水面', dot, '00 · 摄影与天光')
    glint.location = np.array(SUN) * 115
    glint.rotation_euler = mathutils.Vector(-np.array(SUN)).to_track_quat('-Z', 'Y').to_euler()
    ob.location = np.array(SUN) * 105
    ob.rotation_euler = mathutils.Vector(-np.array(SUN)).to_track_quat('-Z', 'Y').to_euler()
    # Broad warm bounce off the lit shoreline. Skims the front edge of the marble.
    card = bpy.data.lights.new('前岸反光', 'SUN')
    card.energy = 2.03
    card.angle = radians(11.3)
    card.color = (1, 0.672, 0.38)
    rim = obj('暮光 · 反照', card, '00 · 摄影与天光')
    rim.location = (-108, -116, 22)
    rim.rotation_euler = mathutils.Vector((1, 0.316, -0.236)).to_track_quat('-Z', 'Y').to_euler()
    rim.visible_glossy = False
    scene.view_settings.view_transform = 'AgX'
    scene.view_settings.look = 'AgX - Medium High Contrast'
    scene.view_settings.exposure = -0.695
    scene.view_settings.gamma = 1.0
    diffusion(scene)
    vapor(scene)


def air(g, base, extra=1, terrain=False, courtyard=False):
    # Camera-relative aerial perspective also visible in reflected paths.
    pos = g.node('NewGeometry').outputs['Position']
    cp = g.node('VectorTransform', '摄影机原点')
    cp.convert_from = 'CAMERA'
    cp.convert_to = 'WORLD'
    cp.vector_type = 'POINT'
    vector = g.vec('SUBTRACT', pos, cp.outputs[0])
    dist = g.vec('LENGTH', vector)
    ray = g.vec('NORMALIZE', vector)
    radius = g.vec('DISTANCE', ray, SUN)
    z = g.m('MAXIMUM', g.part(pos, 2), 0)
    low = g.m('EXPONENT', g.mul(z, -0.33))
    flare = g.m('EXPONENT', g.mul(g.mul(radius, radius), -9.8))
    # Base extinction + cooler, denser layer in the bottom 4 m.
    k = g.plus(0.0009, g.mul(flare, 0.00091))
    k = g.plus(k, g.mul(low, 0.00266))
    d = g.m('MAXIMUM', g.plus(dist, -38), 0)
    if courtyard:
        # A slightly cooler veil in the courtyard north of the first hall.
        # Keep the two front silhouettes, sky and water lighting untouched.
        court = g.m('MULTIPLY_ADD', g.part(pos, 1), 1 / 32.0, 0.97, clamp=True)
        d = g.plus(d, g.mul(82.0, court))
    trans = g.m('EXPONENT', g.mul(g.mul(k, d), -extra))
    fog = g.mix((0.31, 0.369, 0.44), (1.68, 0.742, 0.307), flare)
    if terrain:
        fog = g.mix(fog, (0.703, 0.637, 0.61), 0.39)
    lp = g.node('LightPath')
    view = g.m('MAXIMUM', lp.outputs['Is Camera Ray'], lp.outputs['Is Glossy Ray'])
    amount = g.mul(g.m('SUBTRACT', 1, trans), view)
    em = g.add(g.node('Emission'), fog, 1.0)
    return g.add(g.node('MixShader'), amount, base, em)


def diffusion(s):
    tree = bpy.data.node_groups.new('17 · 镜片散射', 'CompositorNodeTree')
    s.compositing_node_group = tree
    tree.interface.new_socket(name='Image', in_out='OUTPUT', socket_type='NodeSocketColor')
    src = tree.nodes.new('CompositorNodeRLayers')
    src.location = (-285, 120)
    fx = tree.nodes.new('CompositorNodeGlare')
    fx.location = (50, 120)
    fx.label = '落日 · 镜片散射'
    fx.inputs['Type'].default_value = 'Fog Glow'
    fx.inputs['Quality'].default_value = 'High'
    fx.inputs['Threshold'].default_value = 1.47
    fx.inputs['Smoothness'].default_value = 0.42
    fx.inputs['Strength'].default_value = 0.456
    fx.inputs['Size'].default_value = 0.475
    end = tree.nodes.new('NodeGroupOutput')
    end.location = (350, 120)
    tree.links.new(src.outputs['Image'], fx.inputs[0])
    tree.links.new(fx.outputs[0], end.inputs[0])
    s.render.use_compositing = True


def vapor(scene):
    # A four metre pocket of moving, forward-scattering air just off the shore.
    m, g = mat('福海 · 沿水薄雾')
    p = g.node('NewGeometry').outputs['Position']
    z = g.part(p, 2)
    y = g.part(p, 1)
    move = g.node('CombineXYZ', '岸风')
    for t in [-1, 0, 167, 168]:
        key(move.inputs[0], 'default_value', t, 0.53 * t / 24)
        key(move.inputs[1], 'default_value', t, -0.13 * t / 24)
    xyz = g.vec('ADD', p, move.outputs[0])
    pressure = g.noise(g.tint(xyz, (0.04, 0.198, 0.434)), 1.0, 3.36, 0.588, 0.055)
    billow = g.m('MULTIPLY_ADD', pressure, 3.45, -1.044, clamp=True)
    fall = g.m('EXPONENT', g.mul(z, -1.09))
    shore = g.m('MULTIPLY_ADD', y, 0.054, 7.3, clamp=True)
    n = g.node('VolumeScatter', '逆光中的水气')
    g.feed(n.inputs['Color'], (0.967, 0.942, 0.905))
    g.feed(n.inputs['Anisotropy'], 0.658)
    g.feed(n.inputs['Density'], g.mul(g.mul(shore, billow), g.mul(fall, 0.0089)))
    target = g.node('OutputMaterial')
    g.feed(target.inputs[1], n.outputs[0])
    arrange(g.tree, target)
    verts = [(x, y, z) for z in [-0.23, 4.95] for x, y in [(-179, -144), (95, -144), (95, -39), (-179, -39)]]
    faces = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]]
    vol = obj('雾 · 福海', mesh('水雾范围', verts, faces, [m]), '08 · 湖水')
    vol.display_type = 'BOUNDS'
    scene.cycles.volume_bounces = 0
    scene.cycles.volume_step_rate = 2.0
