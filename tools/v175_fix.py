"""V17.5：船夫的裤子。原来是贴腿的直筒，像现代长裤；改为宽松的本白布裤，垂到小腿下部扎住，下接灰蓝裹腿。套在 v174_fix 外，用法相同；V175_FIX_OFF=trousers 可关闭。
参照：William Alexander《Picturesque Representations of the Dress and Manners of the Chinese》（1814，据 1793 年随使团所见）图版 46 纤夫、图版 8 拾粪孩童（宽裤、裤脚收束）、图版 35 船夫（白裤外加套裤、扎带）。
起初照图版 35 扎在膝下，但第 5 镜成片只取到膝盖以下，看见的仍是两根直筒，所以改扎在小腿下部。
画的是运河船工，不是园中驾船人；园中驾船人衣着未见记载，仍为示意，**待核**。行人的步态与袍子见 v152_walk、v152_robe。自检：python tools/v175_fix.py check"""
import math, os, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import numpy as np

OFF = os.environ.get('V175_FIX_OFF', '').split(',')
TIE = .785                                       # 扎带在腿上的位置：0 胯，约 .5 膝，1 踝
M = 96                                           # 每圈点数
LOOSE, WRAP, BAND, TAIL = 110, 70, 9, 14         # 裤、套裤、扎带、带梢各多少圈
COLOR = dict(loose=(.40, .375, .32), wrap=(.080, .100, .112), band=(.045, .052, .066))
bump = lambda x, a, w: np.exp(-((x - a) / w) ** 2)
ridge = lambda x: 1 - 2 * np.abs(np.sin(x / 2)) ** .8     # 褶：脊圆、谷窄


def line(base, joints, count=160):
    """腿的中线与逐点方向，膝处略圆。"""
    hip, knee, ankle = joints[:3]
    t = np.linspace(0, 1, count)[:, None]
    cut = base.THIGH / (base.THIGH + base.SHIN)
    c = np.where(t < cut, hip + (knee - hip) * t / cut, knee + (ankle + (0, 0, .02) - knee) * (t - cut) / (1 - cut))
    for _ in range(60):
        c[1:-1] = (c[:-2] + 2 * c[1:-1] + c[2:]) / 4
    return t[:, 0], c


def tube(t, c, at, radius, hang=None):
    """沿中线的管：at 各圈位置，radius(圈, 角) 半径，hang 各圈往下坠多少。角 0 朝外侧，90 度朝前。"""
    p = np.stack([np.interp(at, t, c[:, i]) for i in range(3)], 1)
    d = np.stack([np.interp(at, t, np.gradient(c[:, i], t)) for i in range(3)], 1)
    d /= np.linalg.norm(d, axis=1, keepdims=True)
    x = np.cross(d, (0, 1, 0))
    x /= np.linalg.norm(x, axis=1, keepdims=True)
    y = np.cross(x, d)
    y *= np.sign(y[:, 1:2])
    if hang is not None:                         # 布搭在腿的上沿，多出来的坠在下沿：只取垂直于腿的那一份
        g = np.array((0, 0, -1.)) - d * -d[:, 2:]
        p = p + g * hang[:, None]
    a = np.arange(M) * math.tau / M
    r = radius(at[:, None], a[None])
    return (p[:, None] + r[..., None] * (np.cos(a)[None, :, None] * x[:, None] + np.sin(a)[None, :, None] * y[:, None])).reshape(-1, 3)


def loose(side):
    s = side * 1.7
    def r(t, a):
        body = np.interp(t, (0, .22, .36, .45, .55, .63, .69, TIE - .035, TIE - .012, TIE, TIE + .012), (.066, .064, .062, .074, .096, .101, .103, .098, .080, .056, .053))
        low = np.clip((t - .44) / .12, 0, 1)             # 褂子盖住的一段不加褶、不放宽，免得戳出来
        pleat = .0100 * bump(t, TIE - .030, .060) * ridge(11 * a + 1.3 * np.sin(2 * a + s))                       # 扎口处攒出的竖褶
        slant = .0085 * low * (bump(t, .50, .09) + .8 * bump(t, .70, .07)) * ridge(2 * a + 38 * t + 1.2 * np.sin(a - s) + s)      # 膝弯牵出的、堆在扎口上方的斜褶
        long = .0060 * low * (1 - bump(t, .50, .05) * .5) * ridge(5 * a + 6 * t + .9 * np.sin(2 * a + 11 * t + s))   # 顺腿的长褶
        return body + pleat + slant + long + .004 * low * np.sin(2 * a + 19 * t + s)
    return r


def wrap(side):
    s = side * 2.3
    def r(t, a):
        u = (t - TIE) / (1 - TIE)
        body = np.interp(u, (-.03, 0, .06, .25, .5, .8, .93, 1), (.052, .054, .058, .060, .058, .056, .054, .050))
        ring = .0032 * (bump(u, .16, .11) + 1.3 * bump(u, .84, .14)) * ridge(34 * u + 1.6 * np.sin(a + s) + .8 * np.sin(2 * a - s))    # 上口和踝处堆的横褶
        fall = .0030 * np.clip(u * 4, 0, 1) * ridge(4 * a + 5 * u + np.sin(a + s))
        return body + ring + fall + .0045 * bump(u, .03, .035) * ridge(9 * a + s)
    return r


def parts(base, p, side):
    """一条腿：裤、套裤、扎带、两根带梢，点数固定。"""
    t, c = line(base, p['leg', side])
    at = np.concatenate((np.linspace(0, .30, 20, endpoint=False), np.linspace(.30, TIE + .012, LOOSE - 20)))
    out = [tube(t, c, at, loose(side), .024 * np.interp(at, (0, .44, .58, TIE - .04, TIE), (0, 0, .8, 1, 0)))]
    at = np.linspace(TIE - .012, 1, WRAP)
    out.append(tube(t, c, at, wrap(side), .006 * np.interp(at, (TIE, .75, 1), (0, 1, 0))))
    at = np.linspace(TIE - .012, TIE + .014, BAND)
    out.append(tube(t, c, at, lambda q, a: .0590 + .0025 * np.sin(np.clip((q - TIE + .012) / .026, 0, 1) * math.pi) + .0008 * np.sin(23 * a)))
    k = np.array([np.interp(TIE, t, c[:, i]) for i in range(3)])
    for turn, length in ((.35, .085), (.62, .065)):             # 带梢从外侧偏前的结上垂下
        way = np.array((side * math.cos(turn), math.sin(turn), 0))
        flat, u = np.array((-way[1], way[0], 0)), np.linspace(0, 1, TAIL)[:, None]
        mid = k + way * (.060 + .012 * np.sin(u * math.pi * .8)) - np.array((0, 0, 1)) * length * u + flat * .008 * np.sin(3 * u + turn)
        w = .0065 * np.interp(u, (0, .15, 1), (.6, 1, 1.15))
        out.append(np.stack((mid - flat * w, mid + flat * w, mid + flat * w + way * .0015, mid - flat * w + way * .0015), 1).reshape(-1, 3))
    return out


def legs(base):
    def make(p, scale=1.):
        v, f, at = [], [], 0
        for side in (-1, 1):
            for i, q in enumerate(parts(base, p, side)):
                n, m = (len(q) // M, M) if i < 3 else (TAIL, 4)
                f += [(at + r * m + j, at + r * m + (j + 1) % m, at + (r + 1) * m + (j + 1) % m, at + (r + 1) * m + j) for r in range(n - 1) for j in range(m)]
                at += len(q)
                v.append(q)
        return np.concatenate(v), f
    return make


def slots():
    """每个面用哪种料子：0 裤，1 套裤，2 带子。"""
    one = [0] * ((LOOSE - 1) * M) + [1] * ((WRAP - 1) * M) + [2] * ((BAND - 1) * M + 2 * (TAIL - 1) * 4)
    return one * 2


def use(base):
    base.legs = legs(base)
    install = base.install

    def dressed(scene, *a, **k):
        import v140_robe as robe
        r = install(scene, *a, **k)
        o = next(o for o in scene.objects if o.name.startswith('V14 rower trousers'))
        o.data.materials.clear()
        for i, name in enumerate(('loose', 'wrap', 'band')):
            o.data.materials.append(robe.fabric(COLOR[name], 175 + i))
        o.data.polygons.foreach_set('material_index', slots())
        o.data.update()
        print('TROUSERS', len(o.data.vertices), flush=True)
        return r
    base.install = dressed


def check():
    """褂子盖住的裤面（高于就近的褂边 3 厘米）不得戳到褂外：向外碰不到褂子、向里碰得到，就是戳出来了。旧裤一并查，作对照。须用带 bpy 的 python。"""
    import bpy
    from mathutils import Vector
    from mathutils.bvhtree import BVHTree
    import v152_rower as rower
    base = rower.use()
    data, plain = np.load(base.OUT), base.legs
    faces = data['faces'].tolist()
    e = np.sort(np.concatenate([data['faces'][:, (i, (i + 1) % 4)] for i in range(4)]), 1)
    e, n = np.unique(e, axis=0, return_counts=True)
    rim = np.unique(e[n == 1])
    rim = rim[data['rest'][rim, 2] < .75]
    for name, make in (('旧', plain), ('新', legs(base))):
        deep, bad, high = 0, 0, []
        for f in range(12, 184, 4):
            p, coat = base.pose(f), data['points'][f]
            tree, v, edge = BVHTree.FromPolygons(coat.tolist(), faces), make(p)[0], coat[rim]
            mid = p['pelvis'][:2]
            v = v[(v[:, 2] > edge[:, 2].min() + .03) & (v[:, 2] < .80)][::7]
            for x in v:
                if x[2] < edge[np.argsort(((edge[:, :2] - x[:2]) ** 2).sum(1))[:6], 2].max() + .03:
                    continue
                out = Vector((*(x[:2] - mid), 0)).normalized()
                if tree.ray_cast(Vector(x), out, .6)[0]:
                    continue
                hit = tree.ray_cast(Vector(x), -out, .3)
                if hit[0]:
                    deep, bad = max(deep, hit[3]), bad + 1
                    high.append((f, round(float(x[2]), 2)))
        print(name, '戳出 %d 点' % bad, '（帧, 高度）', sorted(set(high))[:40], flush=True)
    v, f = legs(base)(base.pose(40))
    assert len(f) == len(slots()) and max(map(max, f)) == len(v) - 1


def main():
    if 'trousers' not in OFF and int(sys.argv[4]) in (4, 5, 19, 22):
        import bpy                               # 须先于 mathutils
        import v140_rower
        use(v140_rower)
    import v174_fix
    v174_fix.main()


if __name__ == '__main__':
    check() if sys.argv[1:] == ['check'] else main()
