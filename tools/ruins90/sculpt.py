"""在立面局部坐标下雕刻石面，按轮廓切边并封闭侧背面。"""

import itertools
import math

import numpy as np

F = np.float32


def sat(x):
    return np.clip(x, 0.0, 1.0)


def ease(a, b, v):
    w = sat((v - a) / (b - a))
    return w * w * (3 - 2 * w)


def mix(a, b, t):
    return a + (b - a) * t


def spline(points, n=8):
    p = np.asarray(points, dtype=np.float64)
    if len(p) < 3:
        return p
    pts = [p[0]]
    for i in range(len(p) - 1):
        a, b, c, d = p[max(0, i - 1)], p[i], p[i + 1], p[min(len(p) - 1, i + 2)]
        m = (c - a) * 0.5
        r = (d - b) * 0.5
        for t in np.arange(1, n + 1) / n:
            pts.append(b + t * (m + t * (3 * (c - b) - 2 * m - r + t * (2 * (b - c) + m + r))))
    return np.asarray(pts)


def curve(*a):
    out = [a[0]]
    for s in a[1:]:
        if len(s) == 2:
            out.append(s)
            continue
        ctrl = np.array([out[-1]] + [s[j : j + 2] for j in range(0, len(s), 2)])
        for t in np.arange(1, 19) / 18:
            q = ctrl
            while len(q) > 1:
                q = q[1:] * t + q[:-1] * (1 - t)
            out.append(tuple(q[0]))
    return out


def smooth(a, n=1):
    for i in range(n):
        z = np.pad(a, 1, mode="edge")
        a = 0.25 * (
            z[1:-1, 1:-1]
            + 0.5 * (z[1:-1, :-2] + z[1:-1, 2:] + z[2:, 1:-1] + z[:-2, 1:-1])
            + 0.25 * (z[2:, 2:] + z[2:, :-2] + z[:-2, 2:] + z[:-2, :-2])
        )
    return a


def meanbox(a, k):
    for ax in [0, 1]:
        pad = [(0, 0), (0, 0)]
        pad[ax] = (k + 1, k)
        s = np.pad(a, pad, mode="edge").cumsum(axis=ax, dtype=np.float64)
        r = k * 2 + 1
        a = ((s[r:] - s[:-r] if ax == 0 else s[:, r:] - s[:, :-r]) / r).astype(F)
    return a


def noise(x, y, scale, rng, stretch=1.0):
    # 在石面尺度上连续变化的噪声。
    i = (x - x.min()) / scale
    j = (y - y.min()) / (scale * stretch)
    a = rng.normal(size=(int(j.max()) + 3, int(i.max()) + 3)).astype(F)
    k = i.astype("i")
    l = j.astype("i")
    u = ease(0, 1, i - k)
    v = ease(0, 1, j - l)
    return mix(mix(a[l, k], a[l, k + 1], u), mix(a[l + 1, k], a[l + 1, k + 1], u), v).astype(F)


def face_inside(x, y, path):
    v = np.asarray(path)
    grid = np.zeros(x.shape, dtype=bool)
    for (x1, y1), (x2, y2) in zip(v, np.roll(v, 1, axis=0)):
        if abs(y2 - y1) < 1.0e-7:
            continue
        i = np.flatnonzero((y.min(axis=1) < max(y1, y2)) & (y.max(axis=1) >= min(y1, y2)))
        if not len(i):
            continue
        r = slice(int(i[0]), int(i[-1]) + 1)
        grid[r] ^= ((y[r] > y1) != (y[r] > y2)) & (x[r] < x1 + (y[r] - y1) * (x2 - x1) / (y2 - y1))
    for j in range(4):
        # 防止缺角尖端出现仅对角接触的网格。
        p, q, r, s = grid[:-1, :-1], grid[1:, :-1], grid[:-1, 1:], grid[1:, 1:]
        bad = (p == s) & (q == r) & (p != q)
        if not bad.any():
            break
        p[bad] = True
        q[bad] = True
    return grid


class Stone:
    def __init__(self, path, h, seed, warp=1.0):
        self.h = h
        self.rng = np.random.default_rng(seed)
        a, b = np.min(path, axis=0) - 12
        c, d = np.max(path, axis=0) + 12
        self.left, self.top = a, b
        x, y = self.X, self.Y = np.meshgrid(np.arange(a, c, h, dtype=F), np.arange(b, d, h, dtype=F))
        self.warp = warp
        self.z = np.zeros_like(x)
        self.dark = np.zeros_like(x)
        self.damage = np.zeros_like(x)
        dx = self.grain(21) * 0.56 + self.grain(5.8) * 0.26 + self.grain(1.8) * 0.13
        dy = self.grain(26) * 0.46 + self.grain(4.5) * 0.23 + self.grain(1.6) * 0.13
        self.x = x + warp * dx
        self.y = y + warp * dy
        qx = (self.x[:-1, :-1] + self.x[1:, 1:]) * 0.5
        qy = (self.y[:-1, :-1] + self.y[1:, 1:]) * 0.5
        self.mask = face_inside(qx, qy, path)

    def grain(self, s, stretch=1.0):
        return noise(self.X, self.Y, s, self.rng, stretch)

    def patch(self, a, b, c, d, m=0):
        return (
            slice(
                max(0, math.floor((b - m - self.top) / self.h)),
                max(0, math.ceil((d + m - self.top) / self.h) + 1),
            ),
            slice(
                max(0, math.floor((a - m - self.left) / self.h)),
                max(0, math.ceil((c + m - self.left) / self.h) + 1),
            ),
        )

    def field(self, points, r):
        p = np.array(points, dtype=F)
        lengths = np.hypot(*np.diff(p, axis=0).T)
        lens = np.r_[0.0, lengths.cumsum()]
        left, top = p.min(axis=0)
        right, bot = p.max(axis=0)
        key = self.patch(left, top, right, bot, r + 5)
        x, y = self.x[key], self.y[key]
        d2 = np.full(x.shape, 1.0e8, dtype=F)
        prog = np.zeros_like(d2)
        sign = prog.copy()
        for i, ((x0, y0), (x1, y1)) in enumerate(itertools.pairwise(p)):
            a, b = x1 - x0, y1 - y0
            L = lengths[i]
            if L < 0.0001:
                continue
            j = self.patch(min(x0, x1), min(y0, y1), max(x0, x1), max(y0, y1), r + 4)
            e = tuple(
                slice(max(0, f.start - base.start), max(0, f.stop - base.start)) for f, base in zip(j, key)
            )
            dx, dy = x[e] - x0, y[e] - y0
            t = sat((dx * a + dy * b) / (L**2))
            ds = (dx - t * a) ** 2 + (dy - t * b) ** 2
            g = ds < d2[e]
            sign[e][g] = (dx * b - dy * a)[g]
            prog[e][g] = (lens[i] + t * L)[g]
            d2[e][g] = ds[g]
        return key, np.sqrt(d2), np.copysign(np.sqrt(d2), sign), prog / max(0.0001, lens[-1])

    def profile(self, points, prof, fade=None, mode="max"):
        a, b = np.asarray(prof).T
        key, _d, sd, t = self.field(points, max(abs(a)))
        v = np.interp(sd, a, b, left=0, right=0).astype(F)
        if fade:
            v *= fade(self.x[key], self.y[key], t)
        if mode == "add":
            self.z[key] += v
        elif mode == "cut":
            self.z[key] -= v
        else:
            self.z[key] = np.maximum(self.z[key], v)

    def stroke(self, points, width, rise, base=0.0, style="round", curve_n=5):
        # 沿曲线扫掠变宽、起槽、逐渐收拢的轮廓。
        seq = spline(points, curve_n) if curve_n else points
        ws = np.atleast_1d(width)
        key, _d, s, t = self.field(seq, float(max(ws)) + 1)

        def vary(v):
            a = np.atleast_1d(v)
            return v if len(a) == 1 else np.interp(t, np.linspace(0, 1, len(a)), a).astype(F)

        w = np.maximum(0.05, vary(width))
        u = s / w
        r = sat(1 - u * u)
        core = r**0.47
        if style == "leaf":
            flutes = (
                1
                - 0.20 * np.exp(-(((np.abs(u) - 0.28) / 0.097) ** 2))
                - 0.13 * np.exp(-(((np.abs(u) - 0.69) / 0.135) ** 2))
            )
            core = (r**0.62) * flutes * (0.64 + 0.36 * np.sqrt(sat(np.sin(t * np.pi))))
        elif style == "petal":
            core = (r**0.40) * (0.88 - 0.18 * np.cos(u * 4.3)) * (0.72 + 0.28 * np.sin(t * np.pi))
        elif style == "stem":
            core = r**0.63
        elif style == "cut":
            self.z[key] -= core * vary(rise)
            return
        elif style == "add":
            self.z[key] += core * vary(rise)
            return
        elif style == "groove":
            core = r**0.45 * (1 - 0.47 * np.exp(-((u / 0.14) ** 2)))
        elif style == "palm":
            core = r**0.50 * (1 - 0.54 * np.exp(-((u / 0.27) ** 2)))
        elif style == "border":
            core = ease(0, 0.5, r)
        v = vary(base) * ease(0.0, 0.16, r) + core * vary(rise)
        self.z[key] = np.maximum(self.z[key], v)

    def oval(self, x, y, a, b, h, base=0.0, angle=0.0, power=0.62, chisel=False):
        r = max(a, b) * 1.1 + 3
        k = self.patch(x, y, x, y, r)
        u, v = self.x[k] - x, self.y[k] - y
        dx = (u * math.cos(angle) + v * math.sin(angle)) / a
        dy = (-u * math.sin(angle) + v * math.cos(angle)) / b
        p = sat(1 - dx * dx - dy * dy)
        if chisel:
            self.z[k] -= p**power * h
        else:
            self.z[k] = np.maximum(self.z[k], ease(0, 0.14, p) * base + h * p**power)

    def chip(self, x, y, a, b, depth, angle=0):
        key = self.patch(x, y, x, y, 1.8 * max(a, b) + 3)
        dx, dy = self.x[key] - x, self.y[key] - y
        u = abs((dx * math.cos(angle) + dy * math.sin(angle)) / a)
        v = abs((dy * math.cos(angle) - dx * math.sin(angle)) / b)
        d = np.maximum(np.maximum(u, v), u * 0.65 + v * 0.78)
        self.damage[key] = np.maximum(self.damage[key], ease(1.3, 0.3, d) * depth)

    def weather(self, factor=1.0):
        z = self.z
        # 从细小麻点到较大的层状剥落。
        chips = self.damage
        inclusions = ease(0.9, 2.1, self.grain(5) + self.grain(1.5) * 0.5)
        chips += factor * (0.53 * inclusions + 0.32 * ease(1.2, 2.3, self.grain(1.9)))
        rough = ease(0.34, 2.0, chips)
        z -= chips * (0.85 + 0.17 * self.grain(3.1) + 0.09 * self.grain(1.3))
        z += self.grain(26) * 0.54 + self.grain(7.5) * 0.30
        z += self.grain(3.0) * (0.106 + rough * 0.23) + self.grain(1.14) * (0.062 + rough * 0.19)
        z[:] = mix(z, smooth(z, 2), 0.35)
        # 凹处积垢，外露棱线按有符号曲率标识。
        q = meanbox(z, max(1, int(3.4 / self.h))) - z
        s = meanbox(z, max(2, int(11 / self.h))) - z
        self.dark += 0.026 * q + 0.015 * s + 0.09 * rough
        self.dark += 0.085 * self.grain(15, 4) + 0.028 * self.grain(4, 10)
        self.dark += 0.20 * ease(0.7, 1.85, self.grain(8, 5.7) + self.grain(1.3) * 0.13)

    def solid(self, sign, back=296, offset=0, anchor=(552, 979), scale=228.6, base_z=1.733):
        # 按真实外缘裁切正面点阵，柔化边缘后生成破损侧壁和封闭背板。

        mask = self.mask
        h, w = self.X.shape
        rows, cols = np.nonzero(mask)
        ix = (rows * w + cols).astype("i")
        face = ix[:, None] + np.array([0, w, w + 1, 1], dtype="i")
        use = np.zeros(h * w, bool)
        use[face] = True
        ids = np.flatnonzero(use)
        compact = np.cumsum(use, dtype="i") - 1
        margin = np.pad(mask, 1)
        E = []
        for j, adj in enumerate([margin[1:-1, :-2], margin[2:, 1:-1], margin[1:-1, 2:], margin[:-2, 1:-1]]):
            e = face[~adj[rows, cols]][:, [j, (j + 1) % 4]]
            E.append(e)
        edge = np.concatenate(E)
        ed = compact[edge]
        start = {int(a): int(b) for a, b in ed}
        if len(start) != len(ed):
            raise ValueError("non-manifold contour")
        rings = []
        while start:
            b = next(iter(start))
            loop = []
            while b in start:
                loop.append(b)
                b = start.pop(b)
            if b != loop[0]:
                raise ValueError("open contour")
            rings.append(np.array(loop, "i"))
        if len(rings) != 1:
            raise ValueError(["unexpected contour", list(map(len, rings))])
        ring = rings[0]
        q = lambda a: a.flat[ids].astype(F)
        X, Y, Z = q(self.X), q(self.Y), q(self.z)
        D = q(self.dark)
        # 校正坐标时固定中缝，破除左右对称。
        if sign == 1:
            X += 0.6 * np.sin(Y * 0.033) + 0.35 * np.sin(Y * 0.117)
            Y += 0.012 * (X - anchor[0]) + 0.82 * np.sin(X * 0.022) + 0.56 * np.sin(X * 0.064)
        rng = self.rng
        for ar in [X, Y, Z]:
            p = ar[ring]
            for _ in range(4):
                p = (np.roll(p, 1) + 2 * p + np.roll(p, -1)) * 0.25
            ar[ring] = p
        Z[ring] -= 1.24 + 0.77 * rng.random(len(ring))
        coords = np.stack([X, Y, Z], axis=-1)
        colors = [D]
        loops = [compact[face]]
        verts = [coords]
        count = len(coords)
        prev = ring
        u, v = coords[ring, 0], coords[ring, 1]
        tang = np.stack([np.roll(u, -3) - np.roll(u, 3), np.roll(v, -3) - np.roll(v, 3)], axis=-1)
        norm = (
            np.stack([tang[:, 1], -tang[:, 0]], axis=-1)
            / np.maximum(0.00001, np.linalg.norm(tang, axis=1))[:, None]
        )
        layers = np.r_[2.7, 5.0, 9.0, 15.0, 25.0, 42.0, 67.0, 93.0, 121.0, 148.0, 178.0, 206.0, 237.0, 263.0]
        layers = [d for d in layers if d < back - 7] + [back - 4, back]
        for dep in layers:
            t = dep / back
            m = (
                1.4 * np.sin(0.12 * u + 0.05 * v + 0.05 * dep)
                + 0.46 * np.sin(1.3 * u + 0.35 * dep)
                + 0.24 * rng.standard_normal(len(u))
            )
            a = coords[ring].copy()
            a[:, :2] += norm * np.minimum(0.76, self.h * 0.86) * np.clip(m[:, None], -0.6, 0.6)
            a[:, 2] = (1 - t) * coords[ring, 2] - dep
            # 顶部和外露侧面独立风化。
            colors.append(
                np.clip(D[ring] * 0.38 + 0.07 + 0.09 * m + 0.03 * rng.standard_normal(len(u)), -0.2, 1)
            )
            verts.append(a)
            follow = count + np.arange(len(a), dtype="i")
            loops.append(np.column_stack([prev, follow, np.roll(follow, -1), np.roll(prev, -1)]))
            prev = follow
            count += len(a)
        V = np.concatenate(verts)
        v0 = V.copy()
        V[:, 0] = -sign * (v0[:, 0] - anchor[0]) / scale
        V[:, 1] = (offset - v0[:, 2]) / scale
        V[:, 2] = base_z + (anchor[1] - v0[:, 1]) / scale
        Q = np.concatenate(loops)
        backface = prev[::-1]
        if sign == 1:
            Q = Q[:, ::-1]
            backface = backface[::-1]
        return V.astype(F), Q.astype("i"), backface.astype("i"), np.concatenate(colors).astype(F)
