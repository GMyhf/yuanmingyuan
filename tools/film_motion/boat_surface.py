"""Composite the original oarsman and existing reflection after reposing."""

import numpy as np
from actors import s
from boat_motion import influence, rig
from boat_skin import contacts, model
from reproject import Projection, blendfields, putback, raster, uncurl
from scipy import ndimage as ndi


class BoatPass:
    def __init__(self, plate):
        self.p = plate
        self.n = plate.n

    def resolve(self, t, gain=1.0):
        n = self.n
        p = self.p
        data = rig(n, t, gain)
        layers = []
        for mirror in [False, True] if n == 22 else [False]:
            box, d, light, margin, ppm = model(n, t, data, mirror)
            d = uncurl(d)
            x, y, i, j = box
            if not (p.x <= x < i <= p.xmax and p.y <= y < j <= p.ymax):
                raise ValueError(("projection out of frame", n, t, p.box, box))
            spread = 1.4 if mirror else 0.99
            m = ndi.gaussian_filter(margin, spread) + (0.038 if mirror else 0.012) * ppm
            l, r = np.full(j - y, x), np.full(j - y, i)
            z = Projection(p, box, d, light, l, r, [y, j, ppm], shape=m)
            layers.append(z)
        return layers, data

    def render(self, t, gain=1.0, extras=False):
        n = self.n
        p = self.p
        src = p.get(t)
        if influence(n, t) * gain == 0.0:
            return (src, (0, 0, 4, 4), np.zeros((3, 4, 4), "f4"), []) if extras else src
        layers, data = self.resolve(t, gain)
        box, d, D, U = blendfields(layers)
        x, y, i, j = box
        Y, X = np.mgrid[y:j, x:i].astype("f4")
        X += p.x
        Y += p.y
        ppm = layers[0].metre
        lock = contacts(n, t, X, Y, ppm, data[0])
        if n == 22:
            lock = np.maximum(lock, contacts(n, t, X, Y, ppm, data[0], True))
        d *= s(0.005, 0.24, lock)
        d[:2] = uncurl(d[:2])
        buff = raster(src, box, d)
        from boat_plate import plate

        plate(self, t, box, d, D, U, src, buff)
        out = putback(src, box, buff)
        if extras:
            return out, box, d, layers
        return out
