"""Editable material families and scene assembly of the original Fanghu building groups."""

import numpy as np
from studio import INPUT, mat, mesh, obj
from common import require
from dusk import air
import json
import carpentry

PALETTE = {
    'ridge': ((0.013, 0.057, 0.043), 0.318, 0.04),
    'teal': ((0.028, 0.147, 0.125), 0.48, 0.015),
    'verdigris': ((0.078, 0.242, 0.184), 0.365, 0.05),
    'crimson': ((0.196, 0.017, 0.009), 0.43, 0.013),
    'gilt': ((0.83, 0.471, 0.126), 0.338, 0.61),
    'lapis': ((0.013, 0.033, 0.106), 0.36, 0.022),
    'plinth': ((0.285, 0.263, 0.203), 0.57, 0.032),
    'gold': ((0.79, 0.42, 0.106), 0.265, 0.86),
    'bronze': ((0.206, 0.129, 0.065), 0.37, 0.75),
    'painted': ((0.062, 0.164, 0.145), 0.455, 0.04),
    'red': ((0.287, 0.028, 0.016), 0.395, 0.016),
    'green': ((0.019, 0.087, 0.057), 0.44, 0.02),
    'wood': ((0.193, 0.071, 0.031), 0.53, 0.01),
    'dark': ((0.038, 0.016, 0.011), 0.6, 0.04),
    'redwall': ((0.36, 0.069, 0.038), 0.81, 0),
    'whitewall': ((0.65, 0.56, 0.42), 0.87, 0),
    'walls': ((0.495, 0.355, 0.26), 0.8, 0),
    'brick': ((0.19, 0.171, 0.155), 0.78, 0),
    'bluestone': ((0.25, 0.261, 0.245), 0.74, 0),
    'paving': ((0.303, 0.288, 0.268), 0.75, 0),
    'ground': ((0.105, 0.116, 0.048), 0.87, 0),
    'revet': ((0.24, 0.18, 0.133), 0.81, 0),
    'course': ((0.563, 0.491, 0.407), 0.67, 0),
    'marble': ((0.628, 0.547, 0.437), 0.62, 0),
    'glaze-yellow': ((0.574, 0.236, 0.029), 0.288, 0.06),
    'glaze-blue': ((0.028, 0.065, 0.146), 0.253, 0.055),
    'glaze-green': ((0.027, 0.148, 0.091), 0.277, 0.053),
    'glaze-purple': ((0.103, 0.051, 0.092), 0.32, 0.031),
    'glaze-grey': ((0.084, 0.088, 0.096), 0.484, 0.01),
}


def surface(k):
    c, r, metal = PALETTE[k]
    m, g = mat('方壶 · ' + k, c)
    p = g.node('NewGeometry').outputs['Position']
    coat = 0
    bump = None
    if k == 'painted':
        tex = g.image('paint-map.png')
        mask = g.image('paint-mask.png', linear=True)
        c = g.vscale(tex, 0.84)
        metal = g.mul(g.part(mask, 2), 0.7)
        r = g.plus(0.25, g.mul(g.part(mask, 1), 0.43))
        bump = g.bump(g.part(mask, 0), 0.3, 0.003)
    elif k in [
        'course',
        'marble',
        'revet',
        'ground',
        'bluestone',
        'paving',
        'brick',
        'walls',
        'redwall',
        'whitewall',
    ]:
        texture = (
            'marble_rock_01_Diffuse.jpg'
            if k in ['marble', 'bluestone']
            else 'rock_pitted_mossy_Diffuse.jpg'
            if k == 'ground'
            else 'old_sandstone_02_Diffuse.jpg'
        )
        layer = g.image(texture, g.vscale(p, 0.235), box=True)
        dirt = g.noise(p, 0.92, 4, 0.54, 0, '砌石暗斑')
        c = g.tint(c, g.mix((1.07, 1.07, 1.07), layer, 0.345))
        c = g.vscale(c, g.plus(0.76, g.mul(0.41, dirt)))
        mortar = None
        if k == 'course':
            c, mortar = blocks(g, p, c)
        if k in ('course', 'marble', 'revet'):
            z = g.part(p, 2)
            high = g.m('MULTIPLY_ADD', dirt, 0.54, 0.08)
            high = g.plus(high, g.mul(g.noise(p, 4.83, 4, 0.62), 0.157))
            film = g.m('MULTIPLY_ADD', g.m('SUBTRACT', high, z), 5.25, 0.355, clamp=True)
            c = g.mix(c, g.tint(c, (0.257, 0.308, 0.24)), film)
            r = g.m('SUBTRACT', r, g.mul(film, 0.31))
        bump = g.bump(layer, 0.5, 0.019)
        if mortar is not None:
            bump = g.bump(g.m('SUBTRACT', 1, mortar), 0.62, 0.014, bump)
    else:
        glaze = k.startswith('glaze')
        coat = 0.21 if glaze else 0.085
        slope = g.tint(p, (1.14, 1.14, 0.048)) if k in ('red', 'green', 'wood') else p
        detail = g.noise(slope, 7.1 if glaze else 9.2, 2.25, 0.57, 0.1, '釉面与油饰变化')
        c = g.vscale(c, g.plus(0.712, g.mul(detail, 0.535)))
        r = g.plus(r - 0.075, g.mul(0.171, detail))
        if glaze:
            a = g.node('Attribute', '同窑色差')
            a.attribute_name = 'kiln'
            difference = a.outputs['Fac']
            c = g.vscale(c, g.plus(1.0, difference))
            r = g.m('SUBTRACT', r, g.mul(0.164, difference))
        if k in ('gold', 'bronze', 'gilt'):
            bump = g.bump(detail, 0.33, 0.0019)
    bs = g.princ(c, r, metal, bump, coat)
    g.end(air(g, bs.outputs[0], courtyard=True))
    return m


def zone(i):
    if i < 3:
        return ['01 · 中亭', '02 · 西亭', '03 · 东亭'][i]
    if i < 12:
        return '04 · 前殿与翼楼'
    if i < 28:
        return '05 · 后殿'
    if i < 900:
        return '06 · 西岸与廊桥'
    return '07 · 台基与驳岸'


def build():
    info = json.loads((INPUT / 'site.json').read_text(encoding='utf8'))
    mats = {k: surface(k) for k in PALETTE}
    gallery = {}
    with np.load(INPUT / 'architecture.npz', allow_pickle=False) as a:
        for rec in info['records']:
            i = rec['id']
            k = rec['key']
            name = rec['group']
            ref = rec['ref']
            p = a[ref + 'p']
            f = a[ref + 'f']
            if i == 900 and k == 'marble':
                # Swap at fixed indices in the snapshot, never overlay the old steps.
                with np.load(INPUT / 'stonework.npz', allow_pickle=False) as stone:
                    old = stone['replace']
                    require(
                        len(old) == 30604 and np.all(np.diff(old) > 0), 'Unexpected stone replacement set'
                    )
                    keep = np.ones(len(f), bool)
                    keep[old] = False
                    f = f[keep]
                    used = np.zeros(len(p), bool)
                    used[f] = True
                    p = p[used]
                    f = (np.cumsum(used, dtype='i') - 1)[f]
                    fine = '中亭 · 莲瓣望柱与踏跺'
                    close = obj(fine, mesh(fine, stone['p'], stone['f'], [mats['marble']], True, 40), zone(i))
                    close['site_index'] = i
                    close['component'] = 'Fuhai close-up'
                    close['replacement_faces'] = len(old)
            if i == 0 and k == 'painted':
                align_rafters(p, f)
            if i == 3 and k == 'painted':
                carpentry.swing(p)
            carpentry.sweep(i, p)
            tone = None
            label = f'{i:02d} · {name} · {k}'
            if k.startswith('tile:'):
                tile, k1, k2 = k.split(':')
                e = a[ref + 'e'] if ref + 'e' in a else np.zeros(len(f), dtype=np.uint8)
                if i in (0, 1, 2, 3) and name in ('hall', 'pavilion'):
                    p, f, e, tone = carpentry.overlap(i, p, f, e)
                m = [mats['glaze-' + k1]]
                if k1 != k2:
                    m.append(mats['glaze-' + k2])
            else:
                m = [mats[k.split(':')[0]]]
            smooth = k.startswith('tile:') or k in ['marble', 'gold', 'bronze', 'red', 'green']
            me = mesh(label, p, f, m, smooth, 42 if smooth else None)
            if len(m) > 1:
                me.polygons.foreach_set('material_index', e.astype('i'))
            if tone is not None:
                me.attributes.new(name='kiln', type='FLOAT', domain='FACE').data.foreach_set('value', tone)
            if i == 900 and k == 'marble':
                tri = p[f]
                mask = (np.ptp(tri[:, :, 2], axis=1) > 1.35) & (np.min(tri[:, :, 2], axis=1) < 0.12)
                me.materials.append(mats['course'])
                me.polygons.foreach_set('material_index', mask.astype('i'))
            if k.startswith('painted'):
                uv = me.uv_layers.new(name='原作 · 彩画')
                uv.uv.foreach_set('vector', a[ref + 'u'][f.ravel()].ravel())
            if i == 901:
                gallery[name] = me
                continue
            o = obj(label, me, zone(i))
            o['site_index'] = i
            o['component'] = name
            o['finish'] = k
        for q in info['figures']:
            o = obj(f'脊兽 · {q["tag"]}', gallery[q['tag']], zone(q['slot']))
            o.location = q['at']
            o.rotation_euler = (0, -q['tilt'], q['angle'])
            o.scale = (q['scale'],) * 3
    carpentry.build(mats, zone, info['slots'])
    return info['slots'], mats


def blocks(g, p, c):
    x, y, z = (g.part(p, k) for k in range(3))
    u = g.plus(x, y)
    u = g.plus(u, g.mul(g.noise(p, 3.27, 4, 0.64), 0.028))
    v = g.plus(z, g.mul(g.noise(p, 3.61, 3, 0.54), 0.022))
    # Three dry-jointed ashlar courses under the large dressed waist.
    vec = g.add(g.node('CombineXYZ'), u, v, 0.1)
    b = g.node('TexBrick', '汉白玉 · 分层错缝')
    for k, value in [
        ('Vector', vec),
        ('Color1', (0.712, 0.705, 0.663)),
        ('Color2', (1.0, 0.994, 0.976)),
        ('Mortar', (0.296, 0.257, 0.232)),
        ('Scale', 1),
        ('Mortar Size', 0.009),
        ('Mortar Smooth', 0.84),
        ('Bias', -0.116),
        ('Brick Width', 1.415),
        ('Row Height', 0.518),
    ]:
        g.feed(b.inputs[k], value)
    b.offset = 0.5
    b.offset_frequency = 2
    return g.tint(c, b.outputs[0]), b.outputs[1]


def align_rafters(p, f):
    # Sixteen inner eave-rafter tips at the diagonal boundaries of the centre
    # pavilion were sampled on the neighbouring roof pitch. Keep their inner
    # anchors and lift just the outer ends into the fan beneath each hip.
    points, inv = np.unique(np.round(p, 4), axis=0, return_inverse=True)
    inv = inv.ravel()
    links = np.arange(len(points), dtype='i')
    welded = inv[f]
    edges = np.vstack((welded[:, :2], welded[:, 1:]))
    for limit in range(40):
        before = links.copy()
        near = np.minimum(links[edges[:, 0]], links[edges[:, 1]])
        np.minimum.at(links, edges[:, 0], near)
        np.minimum.at(links, edges[:, 1], near)
        links = links[links]
        if np.array_equal(links, before):
            break
    links = links[inv]
    order = np.argsort(links, kind='stable')
    count = 0
    for group in np.split(order, np.flatnonzero(np.diff(links[order])) + 1):
        if len(group) != 24:
            continue
        q = p[group] - [0, -89, 0]
        ax, ay, h = np.abs(q.mean(0))
        high = np.ptp(q[:, 2])
        if min(ax, ay) < 2.1 or abs(ax - ay) > 0.19 or not 0.73 < high < 0.85:
            continue
        if not (8.65 < h < 8.9 or 11.50 < h < 11.79):
            continue
        end = q[:, 2] < h
        require(int(end.sum()) == 12, 'Unexpected rafter geometry')
        p[group[end], 2] += 0.425 if h < 10 else 0.438
        count += 1
    require(count == 16, f'Fanghu member layout changed: {count}')
