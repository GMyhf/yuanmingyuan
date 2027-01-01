"""Compact shaders for physical materials that keep the library texture-free."""
import bpy
from .mesh import rgb


def node(tree, kind, x, y, label=''):
    n = tree.nodes.new('ShaderNode' + kind)
    n.location = (x, y)
    n.label = label
    return n


def blank(name):
    mat = bpy.data.materials.new('御园 / ' + name)
    mat.use_nodes = True
    tree = mat.node_tree
    tree.nodes.clear()
    return mat, tree


def layer(name, *, base=None, rough=.53, trans=0., noise=0., detail=3.,
          bump=.00002, strength=.24, variance=.27, fibre=0., width=1.,
          ior=1.44, glass=0., coat=0., veil=0., metal=0., stretch=None):
    """Vertex albedo with an optional micro-relief and thin-sheet light response."""
    existing = bpy.data.materials.get('御园 / ' + name)
    if existing:
        return existing
    mat, tree = blank(name)
    add = tree.links.new
    out = node(tree, 'OutputMaterial', 920, 160)
    bs = node(tree, 'BsdfPrincipled', 230, 160)
    mat.diffuse_color = (*rgb(base or '6f803b'), 1.)
    bs.inputs['Roughness'].default_value = rough
    bs.inputs['IOR'].default_value = ior
    bs.inputs['Transmission Weight'].default_value = glass
    bs.inputs['Coat Weight'].default_value = coat
    bs.inputs['Sheen Weight'].default_value = fibre
    bs.inputs['Sheen Roughness'].default_value = .65
    bs.inputs['Metallic'].default_value = metal
    if base is None:
        vc = node(tree, 'VertexColor', -575, 235, '局部色素')
        vc.layer_name = 'Pigment'
        color = vc.outputs['Color']
    else:
        vc = node(tree, 'RGB', -575, 235)
        vc.outputs[0].default_value = (*rgb(base), 1.)
        color = vc.outputs[0]
    normal = None
    if noise:
        tex = node(tree, 'TexCoord', -1390, -60)
        coord = tex.outputs['Object']
        if stretch:
            xyz = node(tree, 'VectorMath', -1190, -60)
            xyz.operation = 'MULTIPLY'
            xyz.inputs[1].default_value = stretch
            add(coord, xyz.inputs[0])
            coord = xyz.outputs[0]
        n = node(tree, 'TexNoise', -975, -60, '微结构')
        add(coord, n.inputs[0])
        n.inputs['Scale'].default_value = noise
        n.inputs['Detail'].default_value = detail
        n.inputs['Roughness'].default_value = .64
        val = node(tree, 'Math', -506, -66)
        val.operation = 'MULTIPLY_ADD'
        val.inputs[1].default_value = 2*variance
        val.inputs[2].default_value = 1.-variance
        add(n.outputs[0], val.inputs[0])
        mul = node(tree, 'VectorMath', -236, 144)
        mul.operation = 'SCALE'
        add(color, mul.inputs[0])
        add(val.outputs[0], mul.inputs['Scale'])
        color = mul.outputs[0]
        if bump:
            b = node(tree, 'Bump', 3, -184)
            b.inputs['Distance'].default_value = bump
            b.inputs['Strength'].default_value = strength
            add(n.outputs[0], b.inputs['Height'])
            normal = b.outputs[0]
            add(normal, bs.inputs['Normal'])
    add(color, bs.inputs['Base Color'])
    surface = bs.outputs[0]
    if trans:
        thin = node(tree, 'BsdfTranslucent', 280, 365, '逆光透色')
        add(color, thin.inputs['Color'])
        if normal:
            add(normal, thin.inputs['Normal'])
        mix = node(tree, 'MixShader', 522, 247)
        mix.inputs[0].default_value = trans
        add(surface, mix.inputs[1])
        add(thin.outputs[0], mix.inputs[2])
        surface = mix.outputs[0]
    if veil or glass >= .8:
        clear = node(tree, 'BsdfTransparent', 520, 528)
        mix = node(tree, 'MixShader', 716, 356, '薄膜' if veil else '透光阴影')
        if veil:
            mix.inputs[0].default_value = veil
        else:
            lp = node(tree, 'LightPath', 232, 794)
            add(lp.outputs['Is Shadow Ray'], mix.inputs[0])
        add(surface, mix.inputs[1])
        add(clear.outputs[0], mix.inputs[2])
        surface = mix.outputs[0]
    add(surface, out.inputs['Surface'])
    return mat


def leaf():
    return layer('草木 · 叶肉', rough=.54, trans=.31, ior=1.32, noise=248., bump=.00032, variance=.49, detail=5.)


def stem():
    return layer('草木 · 茎与叶脉', rough=.56, trans=.16, noise=560., bump=.00008)


def petal():
    return layer('花瓣 · 绢光', rough=.52, trans=.45, ior=1.29, noise=2900., bump=.000015,
                 variance=.16, fibre=.045)


def pollen():
    return layer('花药 · 粉粒', rough=.77, trans=.1, noise=3000., bump=.00007, fibre=.053)


def dew():
    return layer('晨露', rough=.023, glass=1., ior=1.333)


def bark():
    return layer('柳干 · 纵纹', rough=.79, noise=64, bump=.005, detail=5,
                 strength=.62, variance=.75, stretch=(1.3, 1.3, .29))


def porcelain():
    return layer('外骨骼 · 薄蜡', rough=.36, coat=.19, noise=2700., bump=.000024)


def cornea():
    return layer('角膜', rough=.143, coat=.134, ior=1.349)
