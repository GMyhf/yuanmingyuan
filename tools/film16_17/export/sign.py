"""Bake just the three visible characters as an object for the facade."""

import bpy
import sys
import json
import numpy as np
import hashlib
from pathlib import Path

root, face = sys.argv[sys.argv.index('--') + 1 :]
root = Path(root)
font = bpy.data.fonts.load(face)
s = json.loads((root / 'site.json').read_text(encoding='utf8'))['slots']['plaque'][0]

points = []
faces = []
count = 0
for j, letter in enumerate(s['text']):
    c = bpy.data.curves.new('ink', type='FONT')
    c.font = font
    c.body = letter
    c.align_x = 'CENTER'
    c.align_y = 'CENTER'
    c.resolution_u = 5
    c.extrude = 0.008
    c.bevel_depth = 0.001
    c.bevel_resolution = 1
    c.fill_mode = 'BOTH'
    o = bpy.data.objects.new('type', c)
    bpy.context.collection.objects.link(o)
    bpy.context.view_layer.update()
    d = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    d.calc_loop_triangles()
    p = np.array([v.co[:] for v in d.vertices])
    f = np.array([v.vertices[:] for v in d.loop_triangles])
    if not len(p) or not len(f):
        raise ValueError('Missing glyph ' + letter)
    low = p.min(0)
    h = p.max(0)
    print(letter, len(p), len(f), low, h)
    p = (p - 0.5 * (h + low)) * (0.428 / max(h - low))
    p = p[:, [0, 2, 1]]
    p[:, 1] *= -1
    points.append(p + [0.532 * (1 - j), 0, 0])
    faces.append(f + count)
    count += len(p)
    o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh_clear()
path = root / 'inscription.npz'
if path.exists():
    raise FileExistsError(path)
np.savez_compressed(path, p=np.concatenate(points).astype('f'), f=np.concatenate(faces).astype('i'))
print('3D', path.stat().st_size, hashlib.sha256(path.read_bytes()).hexdigest())
