"""Small modeling primitives. All generated assets are editable Blender meshes.
Coordinates are metres. Pigment is a linear, per-vertex colour layer.
"""
from math import sin, cos, tau, pi, sqrt
from functools import lru_cache
from mathutils import Vector as V, Matrix
import bpy
import numpy as np

ORIGIN = V((0, 0, 0))
X = V((1, 0, 0))
Y = V((0, 1, 0))
Z = V((0, 0, 1))
GOLD = 2.399963229728653
LUT = tuple(c / 12.92 if c <= .04045 else ((c + .055) / 1.055) ** 2.4
            for c in (i / 255. for i in range(256)))


def rgb(s):
    """Convert an sRGB hex string. Make a new vector, as callers may tint it."""
    if isinstance(s, str):
        return V(tuple(LUT[j] for j in bytes.fromhex(s.lstrip('#'))))
    return V(s)


def az(a):
    return V((cos(a), sin(a), 0.))


def clamp(x, lo=0., hi=1.):
    return max(lo, min(hi, x))


def smooth(f):
    f = clamp(f)
    return f * f * (3 - 2 * f)


def frame(axis):
    a = axis.normalized()
    u = (Z if abs(a.z) < .90 else Y).cross(a).normalized()
    return u, a.cross(u), a


def bez(p, q, r, t):
    a = 1 - t
    return p * (a * a) + q * (2 * a * t) + r * (t * t)


def cubic(p, q, r, s, t):
    a = 1 - t
    return p * a ** 3 + q * (3 * a * a * t) + r * (3 * a * t * t) + s * t ** 3


def catmull(pts, n=4):
    v = [pts[0], *pts, pts[-1]]
    out = []
    for a, b, c, d in zip(v, v[1:], v[2:], v[3:]):
        out.extend(cubic(b, b + (c - a) / 6, c - (d - b) / 6, c, i/n) for i in range(n))
    out.append(pts[-1])
    return out


@lru_cache(None)
def circle(n):
    return tuple((cos(i * tau / n), sin(i * tau / n)) for i in range(n))


def collection(parent, name, color=4):
    c = bpy.data.collections.new(name)
    (parent.collection if isinstance(parent, bpy.types.Scene) else parent).children.link(c)
    c.color_tag = 'COLOR_%02d' % color
    return c


def empty(c, name, pos=ORIGIN, rot=0., size=.035, parent=None):
    obj = bpy.data.objects.new(name, None)
    c.objects.link(obj)
    obj.parent = parent
    obj.location = pos
    obj.rotation_euler.z = rot
    obj.empty_display_type = 'PLAIN_AXES'
    obj.empty_display_size = size
    return obj


def instance(c, src, name, pos, scale=1., rot=0., parent=None):
    obj = empty(c, name, pos, rot, .04, parent)
    obj.instance_type = 'COLLECTION'
    obj.instance_collection = src
    obj.scale = (scale,) * 3
    return obj


def asset(c, about, tags):
    c.asset_mark()
    c.asset_data.description = about
    for tag in ['圆明园', '生境', *tags]:
        c.asset_data.tags.new(tag)
    return c


class Mesh:
    """Batch all repeated elements of one anatomical part into one mesh."""
    def __init__(self):
        self.v = []
        self.c = []
        self.faces = []

    def point(self, p, col):
        i = len(self.v)
        self.v.append(tuple(p))
        self.c.append((*col, 1.))
        return i

    def bridge(self, start, width, closed=True, flip=False):
        r = start + width
        f = self.faces
        if flip:
            f.extend((i, i+width, i+width+1, i+1) for i in range(start, r-1))
            if closed:
                f.append((r-1, r+width-1, r, start))
        else:
            f.extend((i, i+1, i+width+1, i+width) for i in range(start, r-1))
            if closed:
                f.append((r-1, start, r, r+width-1))

    def patch(self, length, width, sample, flip=False, wrap=False):
        """Rows along the midrib. sample(t, s) returns a vector and a linear colour."""
        w = width if wrap else width + 1
        for i in range(length + 1):
            j0 = len(self.v)
            for j in range(w):
                self.point(*sample(i / length, j / width))
            if i:
                self.bridge(j0 - w, w, wrap, flip)

    def tube(self, pts, radius, col, sides=6, cap=True, start=None, groove=None):
        """Parallel-transported rings. Radius and colour may vary per section."""
        var_r = isinstance(radius, (list, tuple))
        var_c = isinstance(col, list)
        q = start
        offset = len(self.v)
        for i, p in enumerate(pts):
            normal = (pts[min(i + 1, len(pts)-1)] - pts[max(0, i-1)]).normalized()
            if not normal.length_squared:
                raise ValueError('Coincident stroke points')
            if q is None or abs(q.dot(normal)) > .998:
                q = frame(normal)[0]
            else:
                q = (q - normal * q.dot(normal)).normalized()
            r = normal.cross(q)
            rad = radius[i] if var_r else radius
            tint = col[i] if var_c else col
            rad = max(1.e-7, rad)
            if groove:
                for j, (x, y) in enumerate(circle(sides)):
                    scale, brightness = groove(i, j, i/(len(pts)-1), tau*j/sides)
                    self.point(p + (q*x + r*y) * (rad*scale), tint * brightness)
            else:
                for x, y in circle(sides):
                    self.point(p + q * (x * rad) + r * (y * rad), tint)
            if i:
                self.bridge(len(self.v) - sides * 2, sides)
        if cap:
            self.faces.append(tuple(reversed(range(offset, offset + sides))))
            self.faces.append(tuple(range(len(self.v)-sides, len(self.v))))

    def ellipsoid(self, center, radii, tint, rings=9, sides=14, axes=None, point=None):
        """Local axes X,Y,Z form a right-handed frame. Optional per-vertex deformation."""
        u, v, a = axes or (X, Y, Z)
        rx, ry, rz = radii
        fun = callable(tint)
        def emit(x, y, z):
            if point is None:
                p = center + u*(x*rx) + v*(y*ry) + a*(z*rz)
            else:
                p = point(x, y, z)
            return self.point(p, tint(x, y, z) if fun else tint)
        bot = emit(0, 0, -1)
        for i in range(1, rings):
            b = pi * (i/rings - .5)
            cb, sb = cos(b), sin(b)
            for x, y in circle(sides):
                emit(x*cb, y*cb, sb)
            if i > 1:
                self.bridge(len(self.v) - 2*sides, sides)
        top = emit(0, 0, 1)
        for j in range(sides):
            k = (j+1) % sides
            self.faces.append((bot, bot+1+k, bot+1+j))
            self.faces.append((top, top-sides+j, top-sides+k))

    def finish(self, c, name, mat, parent=None, *, smooth_faces=True, pos=ORIGIN):
        if not self.v:
            return None
        mesh = bpy.data.meshes.new(name)
        obj = bpy.data.objects.new(name, mesh)
        c.objects.link(obj)
        obj.parent = parent
        obj.location = pos
        mesh.from_pydata(self.v, [], self.faces, shade_flat=not smooth_faces)
        mesh.update()
        layer = mesh.color_attributes.new(name='Pigment', type='FLOAT_COLOR', domain='POINT')
        arr = np.asarray(self.c, dtype='f')
        layer.data.foreach_set('color', arr.ravel())
        mesh.materials.append(mat)
        obj.color = np.clip(np.mean(arr, axis=0), 0, 1).tolist()
        self.v.clear()
        self.c.clear()
        self.faces.clear()
        return obj
