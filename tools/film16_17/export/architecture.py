"""Freeze the project geometry into an offline, camera-independent Blender import.
Fanghu JS under src/ and v141 tools in the working copy. No Blender required.
"""

from pathlib import Path
import numpy as np
import math
import json
import sys

geo = Path(sys.argv[1]).resolve()
dest = Path(sys.argv[2]).resolve()
sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import v141_fanghu as v  # noqa: E402

raw = geo / 'raw'
data = (raw / 'geom.bin').read_bytes()
records = json.loads((raw / 'map.json').read_text(encoding='utf8'))


def geom(t):
    p = np.frombuffer(data, 'f', 3 * t['n'], t['xyz']).reshape(-1, 3)
    f = np.frombuffer(data, 'i', 3 * t['F'], t['index']).reshape(-1, 3)
    return p, f


def parts(p, f):
    L = v.loose(p, f)
    ix = np.argsort(L, kind='stable')
    return np.split(ix, np.flatnonzero(np.diff(L[ix])) + 1)


out = {}
lst = []
figs = []
# Map v141_fanghu's gallery coordinate frame to the level frame of the site.
centers = [(0, -89), (-50, -77), (50, -77)]


def save(i, name, key, p, f, uv=None, trim=None):
    first = 'g%03d' % len(lst)
    p = np.asarray(p, 'f')
    f = np.asarray(f, 'i')
    # Triangles smaller than source coordinate precision may be zero-area.
    a, b, c = p[f].transpose(1, 0, 2)
    keep = np.sum(np.cross(b - a, c - a) ** 2, axis=1) > 1.0e-18
    if not keep.any():
        return
    idx = f[keep]
    if not keep.all():
        used = np.zeros(len(p), bool)
        used[idx] = 1
        index = np.cumsum(used, dtype='i') - 1
        p = p[used]
        idx = index[idx]
        if uv is not None:
            uv = uv[used]
    if not np.isfinite(p).all():
        raise ValueError(key)
    out[first + 'p'] = p
    out[first + 'f'] = idx
    if trim is not None:
        out[first + 'e'] = trim[keep]
    if uv is not None:
        out[first + 'u'] = uv.astype('f')
    lst.append(dict(id=i, group=name, key=key, ref=first, n=len(idx)))


def tri(f):
    return [[q[0], q[i], q[i + 1]] for q in f for i in range(1, len(q) - 1)]


def crown(i):
    k = 1 if i == 0 else 0.85
    z = (14.72, 13.25, 13.24)[i]
    S = 80
    a = np.linspace(0, 2 * math.pi, S, endpoint=False)
    V = np.concatenate(
        [np.c_[r * k * np.cos(a), r * k * np.sin(a), np.full(S, z + h * k)] for r, h in v.bead()]
    ) + [*centers[i], 0]
    u = S * np.arange(len(v.bead()) - 1)[:, None] + np.arange(S)
    w = S * np.arange(len(v.bead()) - 1)[:, None] + (np.arange(S) + 1) % S
    F = np.stack([u, w, w + S, u + S], -1).reshape(-1, 4)
    save(i, 'finial', 'gold', V, tri(F))


def roofs(i, p, f, t):
    off = np.array([*centers[i], 0])
    k = 1 if not i else 0.85
    p = p - off
    old = []
    tiny = []
    for j in parts(p, f):
        m = p[j].mean(0)
        s = np.ptp(p[j], axis=0)
        d = abs(abs(m[0]) - abs(m[1]))
        if len(j) == 240 and d < 0.1 and s[:2].min() > 2 and s.max() < 6:
            old.append((j, *np.sign(m[:2])))
        elif d < 0.16 and s.max() < 0.32:
            tiny.append((j, m))
    if len(old) != 8:
        raise ValueError('Unexpected pavilion ridges')
    gone = np.zeros(len(p), bool)
    V = []
    F = []

    def add(p, f):
        F.extend(np.array(tri(f)) + len(V))
        V.extend(p)

    for j, sx, sy in old:
        P, faces, crest, tip, chui = v.ridge(p[j], sx, sy, k)
        gone[j] = 1
        main = np.array([sx, sy, 0]) / math.sqrt(2)
        side = np.array([sy, -sx, 0]) * sx * sy / math.sqrt(2)
        for q, m in tiny:
            d = m @ main
            if (
                m[0] * sx > 0
                and m[1] * sy > 0
                and P[:, 0].min() + 0.4 < d < tip - 0.22
                and -0.12 < m[2] - crest(d) < 0.5
            ):
                gone[q] = True

        def world(a):
            return a[:, :1] * main + a[:, 1:2] * side + a[:, 2:] * [0, 0, 1] + off

        add(world(P), faces)
        mid = P[60:70, 1].mean()
        spots = (
            [('xianren', tip - k * v.FIRST)]
            + [(q, tip - k * (v.FIRST + 0.02 + v.STEP * (a + 1))) for a, q in enumerate(v.ORDER)]
            + [('chuishou', chui)]
        )
        for tag, d in spots:
            h = v.TALL.get(tag, 0.27) * k
            base = crest(d) - 0.012
            tilt = math.atan2(crest(d + 0.1) - crest(d - 0.1), 0.2)
            ca, sa = math.cos(tilt), math.sin(tilt)

            def place(a):
                x, y, z = a.T
                return world(np.c_[d + y * ca - z * sa * 0.5, mid + x, base + z + y * sa])

            if tag != 'chuishou':
                b, bf = v.block(h)
                add(place(b), bf)
            # Instances use a rigid orientation and scale on the slopes.
            pos = place(np.array([[0, 0 if tag == 'chuishou' else 0.1 * h, 0]]))[0]
            figs.append(
                dict(
                    tag=tag,
                    slot=i,
                    at=pos.tolist(),
                    scale=h * (1 if tag == 'chuishou' else 0.92),
                    angle=math.atan2(sy, sx),
                    tilt=tilt,
                )
            )
    save(i, 'ridge', 'tile:yellow:yellow', V, F)
    mask = ~gone[f].any(1)
    print('pavilion', i, 'hip count', len(old), 'retired triangles', int((~mask).sum()))
    return f[mask], t[mask]


def lay_down(i, p, f):
    pos = p.copy()
    off = [*centers[i], 0]
    w = pos - off
    k = 1 if i == 0 else 0.85
    tint = np.zeros(len(pos), bool)
    hidden = 0
    s = next(x for x in records if x['id'] == i and x['key'].startswith('tile:'))
    pp, ff = geom(s)
    pp = pp - off
    hip = []
    for j in parts(pp, ff):
        mm = pp[j].mean(0)
        if len(j) == 240 and abs(abs(mm[0]) - abs(mm[1])) < 0.1 and np.ptp(pp[j], axis=0)[:2].min() > 2:
            sx, sy = np.sign(mm[:2])
            P, _, crest, tip, chui = v.ridge(pp[j], sx, sy, k)
            hip.append((sx, sy, crest, tip, chui, P[:, 0].min()))
    if len(hip) != 8:
        raise ValueError('Expected eight hips')
    for c in parts(w, f):
        m = w[c].mean(0)
        if len(c) > 24 or not 0.25 < abs(abs(m[0]) - abs(m[1])) < 0.55:
            continue
        for sx, sy, crest, tip, chui, end in hip:
            d = (w[c][:, 0] * sx + w[c][:, 1] * sy) / 2**0.5
            if (
                m[0] * sx > 0
                and m[1] * sy > 0
                and end < d.mean() < tip + 0.1
                and (-0.33 if d.mean() > chui else -0.50) < m[2] - crest(d.mean()) < 0.1
            ):
                if d.mean() < tip - 1.6 * k:
                    pos[c, 2] -= 0.38
                    hidden += 1
                elif d.mean() < tip + 0.02:
                    tint[c] = True
    replacement = tint[f].any(1)
    print('recessed', i, hidden, 'glaze triangles', replacement.sum())
    return pos, replacement


for r in records:
    i = r['id']
    key = r['key']
    if i in (29, 30, 31, 37, 38):
        continue
    # Small unseen rooms at the back, never exposed by any of the three moves.
    if (i in (21, 22, 23, 24, 25, 26, 27)) and key.startswith('painted'):
        continue
    if i < 3 and key == 'gold':
        crown(i)
        continue
    p, f = geom(r)
    t = None
    uv = None
    if 'edge' in r:
        t = np.frombuffer(data, 'B', r['F'], r['edge'])
        if i < 3:
            f, t = roofs(i, p, f, t)
    if 'uv' in r:
        uv = np.frombuffer(data, 'f', 2 * r['n'], r['uv']).reshape(-1, 2)
    if i < 3 and key == 'painted':
        p, trim = lay_down(i, p, f)
        if trim.any():
            save(i, 'projecting-hip', 'tile:yellow:yellow', p, f[trim])
        f = f[~trim]
    save(i, r['group'], key, p, f, uv, t)
for tag in ['xianren', *v.ORDER, 'chuishou']:
    xyz = np.fromfile(raw / f'beast/set-{tag}-v.f32', 'f').reshape(-1, 3)
    faces = np.fromfile(raw / f'beast/set-{tag}-f.u32', 'i').reshape(-1, 3)
    # The source looks along +Z with +Y up. +X forward, +Z up in the insert.
    save(901, tag, 'tile:yellow:yellow', xyz[:, [2, 0, 1]], faces)
if len(figs) != 168:
    raise ValueError('Expected 168 ridge figures')
print('parts', len(lst), 'tris', sum(o['n'] for o in lst), 'ridge figures', len(figs), flush=True)
slots = json.loads((geo / 'sites.json').read_text(encoding='utf-8'))
for d in slots.values():
    for row in d:
        x, y, z = row['pos']
        row['pos'] = [round(x - 900, 5), round(-430 - z, 5), round(y, 5)]
(dest / 'site.json').write_text(
    json.dumps(dict(records=lst, figures=figs, slots=slots), ensure_ascii=False, separators=(',', ':')),
    encoding='utf8',
)
np.savez_compressed(dest / 'architecture.npz', **out)
print('offline', (dest / 'architecture.npz').stat().st_size, flush=True)
