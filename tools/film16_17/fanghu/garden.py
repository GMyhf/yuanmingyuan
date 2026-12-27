"""Terrain, banks and foliage around the Three Pavilions."""

import json
from math import radians, sin, cos, pi
import numpy as np
from studio import INPUT, mat, mesh, obj
from dusk import air


def foothills():
    rng = np.random.default_rng(324081)
    m, g = mat('远山 · 薄暮', (0.078, 0.109, 0.118))
    p = g.node('NewGeometry').outputs['Position']
    n = g.noise(p, 0.14, 4, 0.6)
    c = g.mix((0.019, 0.029, 0.028), (0.071, 0.087, 0.072), n)
    g.end(air(g, g.princ(c, 0.84).outputs[0], 0.68, True))
    for i, (r, h, a) in enumerate(((315, 8, 5), (470, 19, 15), (750, 27, 19), (1400, 100, 68))):
        nx = 1350
        ny = 12
        az = np.linspace(-2.4, 0.65, nx)
        y = np.linspace(-1, 1, ny)
        z = np.zeros(nx)
        for freq in [5, 13, 26, 54, 119, 226, 519, 937]:
            v = np.interp(np.linspace(0, freq - 1, nx), np.arange(freq), rng.normal(0, 1, freq))
            z += v * a * (5 / freq) ** 0.76 * 0.55
        rr = r + r * 0.115 * y[:, None] + rng.normal(0, 0.9, (ny, nx))
        z = np.maximum(h + z, 1.5)[None, :] * (1 - y[:, None] ** 2) + rng.normal(0, 0.55, (ny, nx)) - 1
        # Keep the small western finial above the saddle throughout the dolly.
        if i >= 2:
            sweep = np.exp(-(((np.degrees(az) + 49.8) / 5.63) ** 2))
            z *= 1 - (0.364 if i == 3 else 0.13) * sweep
            z += np.minimum(1, np.maximum(0, z * 0.23)) * np.random.default_rng(1915 + i).normal(
                0, r * 0.00043, z.shape
            )
        # Preserve the terrain line at long scales. Resolve low ridges, tree
        # crowns and small valleys at the angular size of a few native pixels.
        if i > 0:
            rng2 = np.random.default_rng(15807 + i)
            dense = np.linspace(0, nx - 1, (nx - 1) * 8 + 1)
            coarse = np.arange(nx)

            def refine(a):
                fine = np.stack([np.interp(dense, coarse, row) for row in a])
                return np.stack(
                    [
                        np.convolve(np.pad(row, 4, mode='edge'), np.hanning(9) / 4.0, mode='valid')
                        for row in fine
                    ]
                )

            rr = refine(rr)
            z = refine(z)
            az = np.linspace(az[0], az[-1], len(dense))
            nx = len(dense)
            for length, amplitude in [(18, 0.00051), (6, 0.000282), (2, 0.000164), (1, 0.000105)]:
                at = np.arange(0, nx + length, length)
                shake = np.interp(np.arange(nx), at, rng2.normal(0, r * amplitude, len(at)))
                z += shake[None, :]
        z[[0, -1], :] = -7
        x = 55 + np.sin(az) * rr
        y = -147 + np.cos(az) * rr
        p = np.stack((x, y, z), axis=2).reshape(-1, 3)
        j = (np.arange(ny - 1)[:, None] * nx + np.arange(nx - 1)).ravel()
        f = np.stack((j, j + 1, j + nx + 1, j + nx), 1)
        obj('远山 · %02i' % (i + 1), mesh('山脊', p, f, [m], True), '09 · 山影与林岸')


def wood(kind):
    b = kind == 'bark'
    c = (0.085, 0.052, 0.034) if b else (0.03, 0.069, 0.026)
    m, g = mat('林岸 · ' + kind, c)
    if kind not in ('bark', 'blob'):
        im = g.image('leaves-' + kind + '.png')
        c = g.vscale(im, 0.67 if kind == 'willow' else 0.78)
        alpha = im.node.outputs[1]
    bs = g.princ(c, 0.73)
    base = air(g, bs.outputs[0], 0.92)
    if kind not in ('bark', 'blob'):
        cut = g.m('GREATER_THAN', alpha, 0.43)
        clear = g.node('BsdfTransparent').outputs[0]
        base = g.add(g.node('MixShader'), cut, clear, base)
    g.end(base)
    return m


def library(mats):
    records = json.loads((INPUT / 'garden.json').read_text(encoding='utf8'))
    data = (INPUT / 'garden.bin').read_bytes()
    result = {}
    foliage = {k: wood(k) for k in ['conifer', 'leaf', 'willow', 'bark', 'blob']}
    for r in records:
        name, k = r['name'], r['k']
        p = np.frombuffer(data, 'f', r['n'] * 3, r['xyz']).reshape(-1, 3)
        f = np.frombuffer(data, 'i', r['F'] * 3, r['index']).reshape(-1, 3)
        if k in ('bark', 'blob'):
            m = foliage[k]
        elif k == 'card':
            m = foliage[
                'willow'
                if name.startswith('willow')
                else 'conifer'
                if name.startswith(('cypress', 'pine'))
                else 'leaf'
            ]
        else:
            m = mats[
                dict(
                    granite='bluestone',
                    paint='bronze' if name == 'stone' else 'red',
                    silk='redwall',
                    bronze='bronze',
                    hanbaiyu='marble',
                )[k]
            ]
        me = mesh(name + ' · ' + k, p, f, [m], k != 'card', 49 if k != 'card' else None)
        if k == 'card':
            uv = np.frombuffer(data, 'f', 2 * r['n'], r['uv']).copy().reshape(-1, 2)
            uv[:, 1] = 1 - uv[:, 1]
            me.uv_layers.new(name='枝叶').uv.foreach_set('vector', uv[f.ravel()].ravel())
        result.setdefault(name, []).append((me, r['H']))
    return result


def build(slots, mats):
    foothills()
    lib = library(mats)
    rng = np.random.default_rng(7613)

    def instance(k, where, h, angle, layer, wide=1):
        for me, H in lib[k]:
            ob = obj(me.name, me, layer)
            ob.location = where
            ob.rotation_euler[2] = angle
            scale = h / H
            ob.scale = (scale * wide, scale * wide, scale)

    for s in slots['statue'] + slots['lantern']:
        typ = s.get('kind', 'lantern')
        a = radians(180 - s.get('facing', 180))
        h = s.get('size', 1.18 if typ == 'lantern' else 1.5)
        position = s['pos']
        if typ == 'lantern' and s['tag'] == 'hall' and abs(position[1] + 47.10) < 0.001:
            # The original double-eave slot was inside the lower tiled roof.
            # Hang the pair from the underside of the end bays instead.
            position = (np.sign(position[0]) * 10.043, -46.655, 7.59)
        instance(typ, position, h, a, '10 · 宫灯石灯与铜器')

    def plant(species, p, height, width=1):
        which = int(rng.integers(0, 2 if species == 'peach' else 4))
        instance(species + str(which), p, height, rng.uniform(-pi, pi), '09 · 山影与林岸', width)

    for tree in slots['specimen_tree']:
        if tree['pos'][1] < 83:
            plant(tree['species'], tree['pos'], tree['size'])
    # Woodland behind the western walk, far enough to keep the water-side arcades visible.
    for j in range(78):
        x = rng.uniform(-188, -148)
        y = rng.uniform(-99, 46)
        h = rng.uniform(6.3, 17.5)
        plant(rng.choice(['pine', 'cypress', 'locust', 'pine']), (x, y, -0.32), h, rng.uniform(0.9, 1.34))
    for j in range(65):
        a = rng.uniform(-1.5, -0.664)
        r = rng.uniform(286, 309)
        point = (55 + r * sin(a), -147 + r * cos(a), 0.1)
        plant(
            rng.choice(['pine', 'cypress', 'locust']), point, rng.uniform(9.6, 19.8), rng.uniform(0.93, 1.55)
        )
