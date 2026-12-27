"""Three camera moves share one 24 fps timeline. The reference eye is measured in site space."""

import bpy
import numpy as np
from studio import key, mix1, obj
from mathutils import Vector

SHOTS = {
    'A': ((71.5, -145.5, 1.7), (65, -139.5, 1.85), (-1.2, -58, 10.65), (-3, -58, 10.65), 38, 90),
    'B': ((39.5, -159.0, 3.24), (55.0, -151.0, 2.78), (-27.0, -70, 7.83), (-22.75, -71.5, 9.7), 37.5, 84),
    'C': ((89, -139, 1.12), (78, -135, 1.6), (-5, -79, 7.45), (-3.5, -78, 8.26), 54, 98),
}


def cam(code):
    eye, end, aim, point, lens, focus = SHOTS[code]
    d = bpy.data.cameras.new('Fanghu · ' + code)
    o = obj('17 · ' + code, d, '00 · 摄影与天光')
    d.sensor_fit = 'HORIZONTAL'
    d.sensor_width = 36.0
    d.lens = lens
    d.clip_start = 0.1
    d.clip_end = 4200
    d.dof.use_dof = True
    d.dof.aperture_fstop = 5.6
    d.dof.aperture_blades = 9
    d.passepartout_alpha = 1.0
    for t in range(-4, 172):
        u = t / 167
        v = 0.8 * u + 0.2 * (3 - 2 * u) * u * u
        a = mix1(eye, end, v)
        b = mix1(aim, point, v)
        r = Vector(b - a).to_track_quat('-Z', 'Y').to_euler()
        key(o, 'location', t, a)
        key(o, 'rotation_euler', t, r)
        key(d.dof, 'focus_distance', t, float(np.linalg.norm(a - [0, -89, 9])))
    return o
