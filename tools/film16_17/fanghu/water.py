"""Moving surface in metric space. Analytic gravity waves and translated small ripples."""

from math import radians, sin, cos, pi
import numpy as np
from studio import key, mat, mesh, obj
from math import sqrt


def ripple(g, p, vec, speed, scale, detail, dist):
    drift = g.node('CombineXYZ', '流向 · %.2f m/s' % speed)
    for t in (-2, 0, 167, 169):
        key(drift.inputs[1], 'default_value', t, speed * t / 24)
        key(drift.inputs[0], 'default_value', t, 0.37 * speed * t / 24)
    q = g.vec('ADD', p, drift.outputs[0])
    q = g.tint(q, vec)
    return g.noise(q, scale, detail, 0.495, dist)


def surface():
    m, g = mat('福海 · 金波', (0.017, 0.054, 0.056))
    p = g.node('NewGeometry').outputs['Position']
    patch = g.noise(p, 0.082, 3.4, 0.54, 0.1, '水面风区')
    r1 = ripple(g, p, (0.68, 1.09, 0.85), 0.344, 2.47, 2.15, 0.17)
    r2 = ripple(g, p, (0.765, 1.19, 0.93), 0.224, 7.26, 1.45, 0.065)
    rough = g.plus(0.032, g.mul(patch, 0.076))
    normal = g.bump(r1, 0.83, g.plus(0.004, g.mul(0.024, patch)))
    normal = g.bump(r2, 0.535, 0.00456, normal)
    # Opaque approximation of a deep lake. Sky reflection and Fresnel are ray-traced.
    c = g.mix((0.003, 0.011, 0.013), (0.022, 0.059, 0.06), patch)
    bs = g.princ(c, rough, 0, normal)
    bs.inputs['IOR'].default_value = 1.333
    g.end(bs.outputs[0])
    return m


def build():
    nx, ny = 711, 377
    x, y = np.meshgrid(np.linspace(-190, 125, nx, dtype='f'), np.linspace(-210, -45, ny, dtype='f'))
    p = np.column_stack([x.ravel(), y.ravel(), np.zeros(nx * ny, 'f')])
    s = (np.arange(ny - 1)[:, None] * nx + np.arange(nx - 1)).ravel()
    f = np.stack((s, s + 1, s + nx + 1, s + nx), axis=-1)
    water = surface()
    o = obj('水脉 · 低频重力波', mesh('福海 · 水面', p, f, [water], True), '08 · 湖水')
    o.shape_key_add(name='Basis')
    for j, (angle, L, height, phase) in enumerate(
        [(63, 6.32, 0.0123, 0.1), (94, 3.4, 0.0085, 1.5), (121, 2.21, 0.0055, 4.6), (15, 8.8, 0.0069, 3)]
    ):
        a = radians(angle)
        k = 2 * pi / L
        omega = sqrt(9.81 * k)
        u = k * (p[:, 0] * cos(a) + p[:, 1] * sin(a)) + phase
        for idx, (v, fn) in enumerate(((np.sin(u), cos), (-np.cos(u), sin))):
            keyname = '潮 %02d · %s' % (j + 1, ('sin', 'cos')[idx])
            s = o.shape_key_add(name=keyname, from_mix=False)
            s.slider_min = -1
            s.slider_max = 1
            verts = p.copy()
            verts[:, 2] += height * v
            s.data.foreach_set('co', verts.ravel())
            for t in range(-4, 173, 4):
                key(s, 'value', t, fn(omega * t / 24))
    base = np.array([[-900, -650, -0.11], [600, -650, -0.11], [600, 600, -0.11], [-900, 600, -0.11]])
    obj('远水', mesh('远水', base, [[0, 1, 2, 3]], [water]), '08 · 湖水')
