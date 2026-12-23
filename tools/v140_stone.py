"""V14.1 海晏堂石面：撤掉 1–2 米大小的明暗噪波（look_v8.grain 及底层色带），换实拍石灰墙面贴图。
贴图为 Poly Haven CC0：beige_wall_001（底）、plaster_grey_04（低比例风化），2K，按实际尺寸三向投影。
取图：python v140_stone.py fetch   存 out/v141/tex；颜色仍由原材质的底色决定，贴图只给明暗、起伏和粗糙度。"""
import sys
from pathlib import Path

TEX = Path('out/v141/tex')
SETS = {'beige_wall_001': 3.0, 'plaster_grey_04': 1.5}      # 实拍幅宽，米
MAPS = ('diff', 'rough', 'disp')


def fetch():
    import urllib.request
    TEX.mkdir(parents=True, exist_ok=True)
    for k in SETS:
        for m in MAPS:
            p = TEX / f'{k}_{m}_2k.jpg'
            if not p.exists():
                q = urllib.request.Request(f'https://dl.polyhaven.org/file/ph-assets/Textures/jpg/2k/{k}/{p.name}', headers={'User-Agent': 'Mozilla/5.0'})
                p.write_bytes(urllib.request.urlopen(q, timeout=60).read())
            print(p, p.stat().st_size)


def calm(ramp, keep):
    """把色带两端收向中间色，keep 为保留的反差。"""
    e = ramp.color_ramp.elements
    mid = [(a + b) / 2 for a, b in zip(e[0].color, e[-1].color)]
    for x in e:
        x.color = [m + (c - m) * keep for c, m in zip(x.color, mid)]


def dress(scene):
    import bpy
    import numpy as np
    image, mean = {}, {}
    for k in SETS:
        for m in MAPS:
            im = image[k, m] = bpy.data.images.load(str((TEX / f'{k}_{m}_2k.jpg').absolute()), check_existing=True)
            im.colorspace_settings.name = 'sRGB' if m == 'diff' else 'Non-Color'
            if m == 'diff':
                px = np.empty(len(im.pixels), 'f')
                im.pixels.foreach_get(px)
                c = px.reshape(-1, im.channels)[::97, :3]
                mean[k] = np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4).mean(0)
    done = [0, 0]
    for mat in {m for o in scene.objects if o.type == 'MESH' for m in o.data.materials if m and m.node_tree}:
        t, fam = mat.node_tree, mat.get('family')
        bs = t.nodes.get('Principled BSDF')
        stone = fam == 'stone' or mat.name.startswith(('Relief', 'Pale carving'))
        if not bs or not (stone or fam in ('glaze', 'wood')):
            continue
        for r in [n for n in t.nodes if n.type == 'VALTORGB']:
            calm(r, 0 if stone else .3)
        if not stone:
            done[1] += 1
            continue
        done[0] += 1
        co = t.nodes.new('ShaderNodeTexCoord').outputs['Object']      # 与三向投影的法线同在物体坐标

        def tex(k, m, scale=1.):
            q, n = t.nodes.new('ShaderNodeVectorMath'), t.nodes.new('ShaderNodeTexImage')
            q.operation, q.inputs[3].default_value = 'SCALE', 1 / (SETS[k] * scale)
            n.image, n.projection, n.projection_blend = image[k, m], 'BOX', .25
            t.links.new(co, q.inputs[0])
            t.links.new(q.outputs[0], n.inputs[0])
            return n.outputs[0]

        def times(a, k, amount, scale, gain):
            """乘上除以均值的贴图，整体亮度不变。"""
            d, x = t.nodes.new('ShaderNodeVectorMath'), t.nodes.new('ShaderNodeMix')
            d.operation, d.inputs[1].default_value = 'DIVIDE', mean[k]
            t.links.new(tex(k, 'diff', scale), d.inputs[0])
            g = t.nodes.new('ShaderNodeVectorMath')            # 实拍反差偏低，按幂次放大
            g.operation, g.inputs[1].default_value = 'POWER', (gain,) * 3
            t.links.new(d.outputs[0], g.inputs[0])
            x.data_type, x.blend_type, x.clamp_result = 'RGBA', 'MULTIPLY', False
            x.inputs[0].default_value = amount
            t.links.new(g.outputs[0], x.inputs[7])
            if a.is_linked:
                t.links.new(a.links[0].from_socket, x.inputs[6])
            else:
                x.inputs[6].default_value = a.default_value
            t.links.new(x.outputs[2], a)
        def soot(a):
            """凹处和檐下积灰偏冷偏暗，受雨的凸面干净；整体色调从奶黄收到灰白。"""
            ao, r, x = (t.nodes.new('ShaderNode' + s) for s in ('AmbientOcclusion', 'ValToRGB', 'Mix'))
            ao.samples, ao.inputs['Distance'].default_value = 6, .45
            r.color_ramp.elements[0].position, r.color_ramp.elements[0].color = .25, (.30, .29, .27, 1)
            r.color_ramp.elements[1].position, r.color_ramp.elements[1].color = .95, (.80, .83, .87, 1)
            x.data_type, x.blend_type = 'RGBA', 'MULTIPLY'
            x.inputs[0].default_value = 1
            t.links.new(ao.outputs['AO'], r.inputs[0])
            t.links.new(a.links[0].from_socket, x.inputs[6])
            t.links.new(r.outputs[0], x.inputs[7])
            t.links.new(x.outputs[2], a)
        times(bs.inputs['Base Color'], 'beige_wall_001', 1, 1, 2.2)
        times(bs.inputs['Base Color'], 'plaster_grey_04', .75, 1.35, 1.25)
        soot(bs.inputs['Base Color'])
        b = t.nodes.new('ShaderNodeBump')
        b.inputs['Strength'].default_value, b.inputs['Distance'].default_value = .6, .008
        t.links.new(tex('beige_wall_001', 'disp'), b.inputs['Height'])
        t.links.new(b.outputs[0], bs.inputs['Normal'])        # 旧的噪波凹凸一并撤下
        t.links.new(tex('beige_wall_001', 'rough'), bs.inputs['Roughness'])
    print('STONE', *done, flush=True)
    assert done[0]


if __name__ == '__main__' and sys.argv[1:] == ['fetch']:
    fetch()
