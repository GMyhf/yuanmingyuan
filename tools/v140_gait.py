"""V14.1 行走步态：脚跟先着地、全掌踩实、脚尖离地，支撑脚不滑；渲染、布料解算和脚步声共用。只依赖 numpy。
矮个（second）步子略短略快。局部坐标：+y 向前，地面 z=0；cycle 整数时 +x 侧脚跟着地，差半个周期为另一侧。"""
import math
import numpy as np

PERIOD, STRIDE, SHIFT = (1.30, 1.23), (.94, .87), (0, .32)         # 一个周期两步；步长约 47、43 厘米，缓步
STAND, HEEL, BALL, TIP = .61, -.082, .082, .172                    # 支撑相占比；脚跟、前掌弯折处、脚尖到踝的距离
PITCH = ((0, .28), (.10, 0), (.34, 0), (.61, -.66), (.71, -.62), (.90, .18), (1, .28))      # 后脚俯仰，正为脚尖抬起
CURL = ((0, 0), (.34, 0), (.61, .66), (.76, .10), (.86, 0), (1, 0))                         # 脚趾相对后脚上翘；蹬地时与俯仰相抵，前掌贴地
KNEE = ((0, .010), (.12, .035), (.36, .008), (.61, .075), (.74, .125), (.95, .012), (1, .010))


def ease(keys, u):
    for (a, p), (b, q) in zip(keys, keys[1:]):
        if u <= b:
            x = (u - a) / (b - a)
            return p + (q - p) * x * x * (3 - 2 * x)


def cycle(frame, second):
    return frame / 24 / PERIOD[second] + SHIFT[second]


def speed(second):
    return STRIDE[second] / PERIOD[second]


def sole(p, u, second):
    """脚掌：p 相对踝点（y）和地面（z）。着地绕脚跟转，蹬地时脚跟抬起、前掌弯折贴地，支点在地上不动。"""
    s = STRIDE[second]
    a, curl = ease(PITCH, u), ease(CURL, u)
    if u < STAND:
        at, lift = s * (STAND / 2 - u), 0
    else:
        x, h, d = (u - STAND) / (1 - STAND), STAND / 2, -(1 - STAND)
        at = s * (-h + 2 * h * (3 * x * x - 2 * x ** 3) + d * (x - 2 * x * x + x ** 3) + d * (x ** 3 - x * x))
        lift = .026 * math.sin(math.pi * x) ** 2 + (TIP - BALL) * math.sin(max(0, -a - curl))
    q, y = p.copy(), p[:, 1]
    if curl:                                     # 弯折在前掌前后各 2.2 厘米内过渡，沿脚底中线积分
        line = np.linspace(-.15, .25, 401)
        t = np.clip((line - BALL + .022) / .044, 0, 1)
        t = curl * t * t * (3 - 2 * t)
        step = line[1] - line[0]
        fy = np.concatenate(((0,), np.cumsum((np.cos(t[1:]) + np.cos(t[:-1])) / 2 * step))) + line[0]
        fz = np.concatenate(((0,), np.cumsum((np.sin(t[1:]) + np.sin(t[:-1])) / 2 * step)))
        k = np.interp(y, line, t)
        y, z = np.interp(y, line, fy) - p[:, 2] * np.sin(k), np.interp(y, line, fz) + p[:, 2] * np.cos(k)
    else:
        z = p[:, 2]
    pivot = HEEL if a > 0 else BALL
    y = y - pivot
    q[:, 1] = at + pivot + y * math.cos(a) - z * math.sin(a)
    q[:, 2] = y * math.sin(a) + z * math.cos(a) + lift
    return q


def foot(p, side, ankle, frame, second):
    q = p.copy()
    q[:, 1] -= ankle[1]
    return sole(q, (cycle(frame, second) + (.5 if side < 0 else 0)) % 1, second)


def leg(p, side, ankle, frame, second, hip=.80):
    """腿：踝随脚走，胯不动，膝向前弯；不跟脚掌一起翻。"""
    u = (cycle(frame, second) + (.5 if side < 0 else 0)) % 1
    end = sole(np.array(((0., 0., ankle[2]),)), u, second)[0]
    w = np.clip((hip - p[:, 2]) / (hip - ankle[2]), 0, 1)
    q = p.copy()
    q[:, 1] += (end[1] - ankle[1]) * w + ease(KNEE, u) * np.exp(-((p[:, 2] - .44) / .17) ** 2)
    q[:, 2] += (end[2] - ankle[2]) * w
    return q


def boot(p, side, ankle, frame, second):
    """布靴：脚面随脚掌，靴筒随小腿，踝部平滑过渡。"""
    w = np.clip((p[:, 2:] - .075) / .085, 0, 1)
    w = w * w * (3 - 2 * w)
    return foot(p, side, ankle, frame, second) * (1 - w) + leg(p, side, ankle, frame, second) * w


def body(p, frame, second, strength=1):
    """上身：重心移向支撑脚，双脚着地时最低；胯随前脚转，肩反向。"""
    phase = math.tau * cycle(frame, second)
    z = p[..., 2]
    w = np.clip((z - .15) / .8, 0, 1) * strength
    hips = .075 * np.clip((1.06 - z) / .2, 0, 1) * np.clip((z - .2) / .5, 0, 1)
    twist = (hips - .055 * np.clip((z - 1.06) / .22, 0, 1)) * math.cos(phase) * strength
    twist = twist * np.clip(1 - (z - 1.40) / .08, .12, 1)                 # 头部基本朝前
    q, y = p.copy(), p[..., 1] - .02
    q[..., 0] = p[..., 0] * np.cos(twist) - y * np.sin(twist) + .019 * math.sin(phase - .25) * w
    q[..., 1] = .02 + p[..., 0] * np.sin(twist) + y * np.cos(twist) + .035 * np.clip(z - .9, 0, 1) * strength
    q[..., 2] = z + (.012 * (1 - math.cos(2 * phase - .5)) - .012) * w
    return q


def contacts(second, clock, seconds):
    """本镜内脚跟着地的时刻（秒）。clock 为第 0 帧的步态帧号。"""
    p, c = PERIOD[second], cycle(clock, second)
    k = np.arange(math.ceil(c * 2), math.floor((c + seconds / p) * 2) + 1)
    return (k / 2 - c) * p


if __name__ == '__main__':                       # 自检：不穿地、支撑脚不滑、连续
    for second in (False, True):
        ys = np.linspace(HEEL, TIP, 40)
        shoe = np.array([(0, y, z) for y in ys for z in (0, .05)])
        us = np.arange(0, 1, .002)
        track = np.array([sole(shoe, u, second) for u in us])
        world = (track[:, :, 1] + us[:, None] * STRIDE[second])[:, ::2]       # 只看鞋底
        flat, push, land = (us > .11) & (us < .33), (us > .36) & (us < .60), us < .09
        slide = lambda pick, y: np.ptp(world[pick][:, np.argmin(abs(ys - y))]).round(4)
        print(second, '最低', track[..., 2].min().round(4), '滑动：平踩', slide(flat, 0), '蹬地前掌', slide(push, .12), '着地脚跟', slide(land, HEEL),
              '蹬地末脚跟高', track[us < STAND][-1, 0, 2].round(3), '逐步最大跳', abs(np.diff(track, axis=0)).max().round(4), '首尾', abs(sole(shoe, .99999, second) - sole(shoe, 0, second)).max().round(4),
              '步速', round(speed(second), 2), '着地', contacts(second, 156, 5).round(2))
