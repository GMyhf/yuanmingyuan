"""V15.2 行走：上身、骨盆、落脚取自真人慢走的动作捕捉（CMU 动作库，动作表 v152_walk.npz），替换 v140_gait 的正弦步态。
接口与 v140_gait 相同（speed、boot、foot、leg、body、contacts），另有 travel、cloth、braid。只依赖 numpy。
局部坐标：+y 向前，地面 z=0，+x 为右侧；frame 为步态时钟（24 fps）。"""
import json, math, os
from functools import lru_cache
from pathlib import Path
import numpy as np
from v140_gait import BALL, HEEL, STAND, TIP

STRIDE, SWAY = .92, .55                            # V15.3：步幅、左右摇摆相对动作表收小；落脚时刻不变
# V17.5：矮个那段动作捕捉骨盆左右侧倾 ±11 度，袍子系在腰上，整条裙摆跟着像钟摆一样甩；重心又偏前，后腿每步都把后摆顶出去再弹回。
# TILT 高个、矮个上身与骨盆的侧倾，TWIST 骨盆扭转，均相对动作表；BACK 骨盆后移（米）；STRIDE 步幅再乘。落脚时刻不变，脚步声不用重做。V175_OFF=1 退回 V17.4
MILD = dict(TILT=(.5, .36), TWIST=(.6, 1), BACK=(0, .06), STRIDE=.92) if os.environ.get('V175_OFF') != '1' else dict(TILT=(1, 1), TWIST=(1, 1), BACK=(0, 0), STRIDE=1)
MILD.update(json.loads(os.environ.get('V175_WALK', '{}')))
STRIDE *= MILD['STRIDE']
DATA = {k: v.copy() for k, v in np.load(Path(__file__).with_name('v152_walk.npz')).items()}
FIRST = int(DATA['first'])


def hann(x, n):
    k = np.hanning(2 * n + 3)[1:-1]
    return np.convolve(np.pad(x, n, 'edge'), k / k.sum(), 'valid')


for _i in '01':
    DATA['speed' + _i] = DATA['speed' + _i] * STRIDE
    DATA['steps' + _i][:, 3] *= STRIDE
    DATA['hip' + _i][:, 1] = hann(DATA['hip' + _i][:, 1], 3) * STRIDE - MILD['BACK'][int(_i)]
    DATA['hip' + _i][:, 0] *= SWAY
    DATA['rot' + _i][:, :, 1] *= MILD['TILT'][int(_i)]
    DATA['rot' + _i][:, 0, 2] *= MILD['TWIST'][int(_i)]
    for _j in np.ndindex(5, 3):                    # 片段拼接处的小顿挫
        DATA['rot' + _i][(slice(None), *_j)] = hann(DATA['rot' + _i][(slice(None), *_j)], 4)
HIP, ANKLE, KNEE, HALF = .86, .075, .455, .075                     # 静止时胯、踝、膝的高度和半胯宽
PITCH = ((0, .28), (.09, .02), (.16, 0), (.33, 0), (.48, -.31), (.56, -.62), (.62, -.86), (.68, -.90), (.80, -.36), (.90, .12), (1, .28))      # 脚跟着地、放平、提踵、脚尖离地
CURL = ((0, 0), (.33, 0), (.48, .29), (.56, .47), (.62, .50), (.70, .18), (.78, 0), (1, 0))                                                # 前掌弯折，蹬地末段改以脚尖为支点
KNOTS = np.array((.86, 1.03, 1.25, 1.44, 1.54))                    # 骨盆、腰、胸、颈、头
GAIN = np.array((1., 1., 1., 1., 1.))
LINE = np.linspace(.0, 1.9, 96)                                    # 躯干中线的取样高度
BEHIND = set()                                     # V17.6：背着手走的人（False 高个，True 矮个）；袖、手跟胸，袍子须另行解算
GLANCE = {True: ((205, 222, 262, 284), .42)}                       # 矮个中途侧头看同伴：起、到位、回、复原，弧度（正为向左）。艺术处理


@lru_cache(8)
def curve(keys):
    """保单调的三次曲线：转折处不停顿（v140_gait.ease 每个关键点都会停一下，提踵看着一顿一顿）。"""
    x, y = np.array(keys).T
    h, d = np.diff(x), np.diff(y) / np.diff(x)
    m = np.zeros(len(x))
    same = d[1:] * d[:-1] > 0
    w1, w2 = 2 * h[1:] + h[:-1], h[1:] + 2 * h[:-1]
    m[1:-1][same] = (w1 + w2)[same] / (w1[same] / d[:-1][same] + w2[same] / d[1:][same])
    u = np.linspace(0, 1, 1001)
    i = np.clip(np.searchsorted(x, u, 'right') - 1, 0, len(h) - 1)
    t = (u - x[i]) / h[i]
    return u, y[i] * (1 + 2 * t) * (1 - t) ** 2 + m[i] * h[i] * t * (1 - t) ** 2 + y[i + 1] * t * t * (3 - 2 * t) + m[i + 1] * h[i] * t * t * (t - 1)


def ease(keys, u):
    return float(np.interp(u, *curve(keys)))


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
            u, e = STAND + (1 - STAND) * q, (q * q * (3 - 2 * q)) ** .92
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


@lru_cache(2)
def height(second):
    """骨盆高度表（每半帧）：两腿够得着的上限，先取前后 3 帧的最低，再平滑，始终不高过上限。
    V15.2 逐帧硬限高，脚一落地身体就在一两帧里沉下又弹起三四厘米，看着像跳着走。"""
    f = FIRST + np.arange(2 * len(DATA[f'hip{int(second)}']) - 1) / 2
    reach, top = (HIP - ANKLE) * .998, np.full(len(f), 9.)
    for i, t in enumerate(f):
        hip, r = row('hip', t, second), matrix(row('rot', t, second)[0])
        for side in (-1, 1):
            o, a = r @ np.array((side * HALF, 0, 0)), heel(side, t, second)
            flat = min(reach ** 2 - .0004, float(((hip[:2] + o[:2] - a[:2]) ** 2).sum()))
            top[i] = min(top[i], a[2] + math.sqrt(reach ** 2 - flat) - o[2])
    low = np.pad(top, 6, 'edge')
    return f, hann(np.array([low[i:i + 13].min() for i in range(len(f))]), 9)


@lru_cache(4096)
def pelvis(frame, second):
    """骨盆中心：左右、前后取捕捉值，高度取 height。"""
    x, y, _ = row('hip', frame, second)
    return np.array((x, y, np.interp(frame, *height(bool(second))))), matrix(row('rot', frame, second)[0])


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
        (a, b, c, d), turn, *up = GLANCE[bool(second)]              # 可加第三项：抬头，弧度
        e = np.interp(frame, (a, b, c, d), (0, 1, 1, 0))
        v = v + (e * e * (3 - 2 * e) * turn) * np.array((0, 0, .12, .60, 1.))[:, None] * np.array((0, 0, 1))
        if up:
            v = v + (e * e * (3 - 2 * e) * up[0]) * np.array((0, 0, .10, .55, 1.))[:, None] * np.array((1, 0, 0))
    r = matrix(np.stack([np.interp(LINE, KNOTS, v[:, i]) for i in range(3)], 1))
    c, _ = pelvis(frame, second)
    seg = (r[1:, :, 2] + r[:-1, :, 2]) / 2 * np.diff(LINE)[:, None]
    at = np.vstack((np.zeros(3), np.cumsum(seg, 0)))
    at += c - np.array([np.interp(HIP, LINE, at[:, i]) for i in range(3)])
    return r, at


def anchors(rest, second=None):
    """每点跟随中线上的哪个高度：躯干跟自身高度，两臂、拢着的手和袖子整体跟胸。"""
    x, y, z = np.moveaxis(rest, -1, 0)
    ease3 = lambda t: np.clip(t, 0, 1) ** 2 * (3 - 2 * np.clip(t, 0, 1))
    fore = -y - .015 if second in BEHIND else y
    arm = np.maximum(ease3((abs(x) - .165) / .05), ease3((fore - .125) / .06)) * ease3((z - .90) / .08) * ease3((1.36 - z) / .08)
    return z + (1.25 - z) * arm, arm * ease3((fore - .02) / .15)


def frames(rest, frame, second):
    h, hand = anchors(rest, bool(second))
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
              '竖直 速度峰 %.0f cm/s 加速度峰 %.1f m/s²' % (4800 * abs(np.diff(z[:, 2])).max(), 2304 * abs(np.diff(z[:, 2], 2)).max()), '辫梢 ±%.3f' % (np.ptp(_braid(second)) / 2), '步速 %.2f' % speed(second), '着地', contacts(second, 148, 7).round(2))
