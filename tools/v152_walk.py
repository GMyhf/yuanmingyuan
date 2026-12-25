"""V15.2 行走：上身、骨盆、落脚取自真人慢走的动作捕捉（CMU 动作库，动作表 v152_walk.npz），替换 v140_gait 的正弦步态。
接口与 v140_gait 相同（speed、boot、foot、leg、body、contacts），另有 travel、cloth、braid。只依赖 numpy。
局部坐标：+y 向前，地面 z=0，+x 为右侧；frame 为步态时钟（24 fps）。"""
import math
from functools import lru_cache
from pathlib import Path
import numpy as np
from v140_gait import BALL, HEEL, STAND, TIP, ease

DATA = {k: v for k, v in np.load(Path(__file__).with_name('v152_walk.npz')).items()}
FIRST = int(DATA['first'])
HIP, ANKLE, KNEE, HALF = .86, .075, .455, .075                     # 静止时胯、踝、膝的高度和半胯宽
PITCH = ((0, .28), (.10, 0), (.30, 0), (.48, -.40), (.61, -1.12), (.70, -1.05), (.90, .16), (1, .28))      # 脚跟着地、放平、提踵、脚尖离地
CURL = ((0, 0), (.30, 0), (.48, .40), (.61, .62), (.74, .12), (.86, 0), (1, 0))                           # 前掌弯折，蹬地末段改以脚尖为支点
KNOTS = np.array((.86, 1.03, 1.25, 1.44, 1.54))                    # 骨盆、腰、胸、颈、头
GAIN = np.array((1., 1., 1., 1., 1.))
LINE = np.linspace(.0, 1.9, 96)                                    # 躯干中线的取样高度
GLANCE = {True: ((205, 222, 262, 284), .42)}                       # 矮个中途侧头看同伴：起、到位、回、复原，弧度（正为向左）。艺术处理


def matrix(v):
    a = np.linalg.norm(v, axis=-1)[..., None, None] + 1e-12
    x, y, z = np.moveaxis(v, -1, 0)
    o = np.zeros_like(x)
    k = np.stack((o, -z, y, z, o, -x, -y, x, o), -1).reshape(*v.shape[:-1], 3, 3)
    return np.eye(3) + np.sin(a) / a * k + (1 - np.cos(a)) / a ** 2 * (k @ k)


def speed(second):
    return float(DATA[f'speed{int(second)}'])


def row(name, frame, second):
    d = DATA[f'{name}{int(second)}']
    t = np.clip(frame - FIRST, 0, len(d) - 1.001)
    i = int(t)
    return d[i] + (d[i + 1] - d[i]) * (t - i)


@lru_cache(4096)
def feet(frame, second):
    """两脚：{侧: (踝的局部 y、x，步态相位 u，抬高)}。支撑脚在世界里不动，摆动脚前移。"""
    s, out = DATA[f'steps{int(second)}'], {}
    for side in (-1, 1):
        k = s[s[:, 2] == side]
        i = int(np.clip(np.searchsorted(k[:, 0], frame, 'right') - 1, 0, len(k) - 2))
        (a, off, _, y, x), (b, _, _, y1, x1) = k[i], k[i + 1]
        if frame < off:
            u = STAND * (frame - a) / (off - a)
        else:
            q = (frame - off) / (b - off)
            u, e = STAND + (1 - STAND) * q, (q * q * (3 - 2 * q)) ** .82
            y, x = y + (y1 - y) * e, x + (x1 - x) * e
        out[side] = y - speed(second) * (frame - FIRST) / 24, x, u
    return out


def sole(p, u, at):
    """脚掌绕脚跟着地、绕前掌蹬地，前掌弯折；算法同 v140_gait.sole，前后位置改由 at 给出。"""
    a, curl = ease(PITCH, u), ease(CURL, u)
    lift = (TIP - BALL) * math.sin(max(0, -a - curl))
    if u >= STAND:
        q = (u - STAND) / (1 - STAND)
        lift += .036 * math.sin(math.pi * q) ** 2 * (1.4 - .8 * q)
    q, y, z = p.copy(), p[:, 1], p[:, 2]
    if curl:
        line = np.linspace(-.15, .25, 401)
        t = np.clip((line - BALL + .022) / .044, 0, 1)
        t = curl * t * t * (3 - 2 * t)
        step = line[1] - line[0]
        fy = np.concatenate(((0,), np.cumsum((np.cos(t[1:]) + np.cos(t[:-1])) / 2 * step))) + line[0]
        fz = np.concatenate(((0,), np.cumsum((np.sin(t[1:]) + np.sin(t[:-1])) / 2 * step)))
        k = np.interp(y, line, t)
        y, z = np.interp(y, line, fy) - z * np.sin(k), np.interp(y, line, fz) + z * np.cos(k)
    pivot = HEEL if a > 0 else BALL
    y = y - pivot
    q[:, 1], q[:, 2] = at + pivot + y * math.cos(a) - z * math.sin(a), y * math.sin(a) + z * math.cos(a) + lift
    return q


def foot(p, side, ankle, frame, second):
    y, x, u = feet(float(frame), bool(second))[side]
    q = p.copy()
    q[:, 1] -= ankle[1]
    q[:, 0] += x - ankle[0]
    return sole(q, u, y)


def heel(side, frame, second):
    """踝点的位置。"""
    return foot(np.array(((side * HALF, 0., ANKLE),)), side, (side * HALF, 0, ANKLE), frame, second)[0]


@lru_cache(4096)
def pelvis(frame, second):
    """骨盆中心：左右、前后取捕捉值；高度取捕捉起伏，但不让支撑腿被拉长。"""
    x, y, z = row('hip', frame, second)
    c = np.array((x, y, HIP - .016 + .85 * z))
    r = matrix(row('rot', frame, second)[0])
    reach = (HIP - ANKLE) * .998
    for _ in range(3):
        for side in (-1, 1):
            h, a = c + r @ np.array((side * HALF, 0, 0)), heel(side, frame, second)
            flat = min(reach ** 2 - .0004, float(((h - a)[:2] ** 2).sum()))
            top = a[2] + math.sqrt(reach ** 2 - flat)
            over = h[2] - top
            c[2] -= .5 * (over + math.sqrt(over * over + 1.6e-5))  # 平滑取小，免得膝盖忽然锁直
    return c, r


def leg(p, side, ankle, frame, second):
    """大腿、小腿两段骨骼，胯随骨盆走，踝随脚走，膝向前弯。"""
    c, r = pelvis(float(frame), bool(second))
    h, a = c + r @ np.array((side * HALF, 0, 0)), heel(side, frame, second)
    up, low = HIP - KNEE, KNEE - ANKLE
    d = a - h
    n = np.linalg.norm(d)
    d = d / n
    n = min(n, up + low - 1e-4)
    along = (up * up - low * low + n * n) / (2 * n)
    front = np.array((side * .10, 1., 0))
    front -= d * (front @ d)
    k = h + d * along + front / np.linalg.norm(front) * math.sqrt(max(0, up * up - along * along))

    def bone(u, v):                              # 骨头竖直向上为 z 轴，保持朝前
        z = (u - v) / np.linalg.norm(u - v)
        x = np.cross((0, 1, 0), z)
        x /= np.linalg.norm(x)
        return np.stack((x, np.cross(z, x), z), 1)
    q = p - np.array((ankle[0], ankle[1], 0))
    thigh = k + (q - (0, 0, KNEE)) @ bone(h, k).T
    shin = a + (q - (0, 0, ANKLE)) @ bone(k, a).T
    w = np.clip((p[:, 2:] - KNEE + .07) / .14, 0, 1)
    w = w * w * (3 - 2 * w)
    return shin * (1 - w) + thigh * w


def boot(p, side, ankle, frame, second):
    """布靴：脚面随脚掌，靴筒随小腿，踝部平滑过渡。"""
    w = np.clip((p[:, 2:] - .075) / .085, 0, 1)
    w = w * w * (3 - 2 * w)
    return foot(p, side, ankle, frame, second) * (1 - w) + leg(p, side, ankle, frame, second) * w


@lru_cache(4096)
def spine(frame, second):
    """躯干中线：各高度的转动，以及中线上各点的位置。"""
    v = row('rot', frame, second) * GAIN[:, None]
    v = v + np.array(((0, 0, 0), (-.01, 0, 0), (-.035, 0, 0), (-.05, 0, 0), (-.01, 0, 0)))             # 缓步时略含胸
    if bool(second) in GLANCE:
        (a, b, c, d), turn = GLANCE[bool(second)]
        e = np.interp(frame, (a, b, c, d), (0, 1, 1, 0))
        v = v + (e * e * (3 - 2 * e) * turn) * np.array((0, 0, .12, .60, 1.))[:, None] * np.array((0, 0, 1))
    r = matrix(np.stack([np.interp(LINE, KNOTS, v[:, i]) for i in range(3)], 1))
    c, _ = pelvis(frame, second)
    seg = (r[1:, :, 2] + r[:-1, :, 2]) / 2 * np.diff(LINE)[:, None]
    at = np.vstack((np.zeros(3), np.cumsum(seg, 0)))
    at += c - np.array([np.interp(HIP, LINE, at[:, i]) for i in range(3)])
    return r, at


def anchors(rest):
    """每点跟随中线上的哪个高度：躯干跟自身高度，两臂、拢着的手和袖子整体跟胸。"""
    x, y, z = np.moveaxis(rest, -1, 0)
    ease3 = lambda t: np.clip(t, 0, 1) ** 2 * (3 - 2 * np.clip(t, 0, 1))
    arm = np.maximum(ease3((abs(x) - .165) / .05), ease3((y - .125) / .06)) * ease3((z - .90) / .08) * ease3((1.36 - z) / .08)
    return z + (1.25 - z) * arm, arm * ease3((y - .02) / .15)


def frames(rest, frame, second):
    h, hand = anchors(rest)
    r, at = spine(float(frame), bool(second))
    i = np.clip(np.searchsorted(LINE, h) - 1, 0, len(LINE) - 2)
    t = (h - LINE[i]) / (LINE[1] - LINE[0])
    R = r[i] + (r[i + 1] - r[i]) * t[..., None, None]
    C = at[i] + (at[i + 1] - at[i]) * t[..., None]
    late = [spine(float(frame) - k, bool(second))[1] for k in (0, 3)]                                  # 前臂比胸慢八分之一秒
    k = np.searchsorted(LINE, 1.2)
    drag = (late[1][k] - late[0][k]) * np.array((.45, 0, .6))
    return R, C + drag * hand[..., None], np.stack((np.zeros_like(h), np.full_like(h, .02), h), -1)


def body(p, frame, second, strength=1):
    R, C, o = frames(p, frame, second)
    q = C + np.einsum('...ij,...j->...i', R, p - o)
    return p + (q - p) * strength


def cloth(p, rest, frame, second):
    """袍子：缓存里存的是去掉身体转动后的形状，锚点按静止位置取，与 loosen 互逆。"""
    R, C, o = frames(rest, frame, second)
    return C + np.einsum('...ij,...j->...i', R, p - o)


def loosen(q, rest, frame, second):
    R, C, o = frames(rest, frame, second)
    return np.linalg.solve(R, (q - C)[..., None])[..., 0] + o


@lru_cache(4)
def _braid(second):
    """辫梢：挂在后颈的摆，由胸背的左右移动和转动带着走。"""
    n, sub = len(DATA['rot0']), 8
    at = np.array([(lambda s: s[1][60, 0] - .12 * s[0][60][0, 1])(spine(float(FIRST + i), second)) for i in range(n)])
    drive = np.interp(np.arange(n * sub) / sub, np.arange(n), at)
    x = v = 0.
    out, dt = [], 1 / 24 / sub
    x = drive[0]
    for i, d in enumerate(drive):
        v += (-14.7 * (x - d) - 2.6 * v) * dt
        x += v * dt
        if i % sub == 0:
            out.append(x - d)
    return np.array(out)


def braid(frame, second):
    d = _braid(bool(second))
    return float(np.interp(frame - FIRST, np.arange(len(d)), d))


def contacts(second, clock, seconds):
    t = (DATA[f'steps{int(second)}'][:, 0] - clock) / 24
    return t[(t >= 0) & (t <= seconds)]


if __name__ == '__main__':                       # 自检
    for second in (False, True):
        fr = np.arange(110, 346, .5)
        ys = np.linspace(HEEL, TIP, 40)
        shoe = np.array([(HALF, y, z) for y in ys for z in (0, .05)])
        s = DATA[f'steps{int(second)}']
        for side in (-1, 1):
            tr = np.array([foot(shoe * (side, 1, 1), side, (side * HALF, 0, .055), f, second) for f in fr])
            w = tr[:, ::2, 1] + speed(second) * (fr[:, None] - FIRST) / 24
            slip = [np.ptp(w[(fr > a + .12 * (b - a)) & (fr < a + .55 * (b - a))][:, 18]) for a, b, q, *_ in s if q == side and a > 112 and b < 344]
            ank = np.array([heel(side, f, second) for f in fr])
            hip = np.array([(lambda c, r: c + r @ np.array((side * HALF, 0, 0)))(*pelvis(float(f), second)) for f in fr])
            L = np.linalg.norm(ank - hip, axis=1)
            bend = np.degrees(np.pi - np.arccos(np.clip(((HIP - KNEE) ** 2 + (KNEE - ANKLE) ** 2 - L ** 2) / (2 * (HIP - KNEE) * (KNEE - ANKLE)), -1, 1)))
            print('矮个' if second else '高个', side, '最低 %.4f 支撑滑动 %.4f 腿最长 %.3f/%.3f 膝弯 %.0f–%.0f° 膝角逐帧最大变 %.1f°' % (tr[..., 2].min(), max(slip), L.max(), HIP - ANKLE, bend.min(), bend.max(), 2 * abs(np.diff(bend)).max()))
        z = np.array([pelvis(float(f), second)[0] for f in fr])
        pts = np.random.default_rng(1).uniform((-.25, -.2, .1), (.25, .25, 1.7), (500, 3))
        print('   骨盆高 %.3f–%.3f 左右 ±%.3f 逐帧最大变 %.4f' % (z[:, 2].min(), z[:, 2].max(), np.ptp(z[:, 0]) / 2, 2 * abs(np.diff(z, axis=0)).max()), '互逆误差 %.1e' % abs(loosen(cloth(pts, pts, 200, second), pts, 200, second) - pts).max(),
              '辫梢 ±%.3f' % (np.ptp(_braid(second)) / 2), '步速 %.2f' % speed(second), '着地', contacts(second, 148, 7).round(2))
