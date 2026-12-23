"""V14.1 行走步态：脚跟先着地、全掌踩实、脚尖离地，支撑脚不滑；渲染、布料解算和脚步声共用。只依赖 numpy。
矮个（second）步子略短略快。局部坐标：+y 向前，地面 z=0；cycle 整数时 +x 侧脚跟着地，差半个周期为另一侧。"""
import math
import numpy as np

PERIOD, STRIDE, SHIFT = (1.30, 1.23), (.94, .87), (0, .32)         # 一个周期两步；步长约 47、43 厘米，缓步
STAND, HEEL, TOE = .61, -.095, .135                                # 支撑相占比；前后支点到踝的距离
PITCH = ((0, .28), (.10, 0), (.36, 0), (.61, -.52), (.73, -.40), (.90, .20), (1, .28))      # 脚掌俯仰，正为脚尖抬起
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
    """脚掌刚体：p 相对踝点（y）和地面（z）。支撑相绕脚跟或脚尖转，支点在地上不动。"""
    s = STRIDE[second]
    if u < STAND:
        at, lift = s * (STAND / 2 - u), 0
    else:
        x, h, d = (u - STAND) / (1 - STAND), STAND / 2, -(1 - STAND)
        at = s * (-h + 2 * h * (3 * x * x - 2 * x ** 3) + d * (x - 2 * x * x + x ** 3) + d * (x ** 3 - x * x))
        lift = .030 * math.sin(math.pi * x) ** 2
    a = ease(PITCH, u)
    pivot = HEEL if a > 0 else TOE
    q, y = p.copy(), p[:, 1] - pivot
    q[:, 1] = at + pivot + y * math.cos(a) - p[:, 2] * math.sin(a)
    q[:, 2] = y * math.sin(a) + p[:, 2] * math.cos(a) + lift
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
        shoe = np.array([(0, y, z) for y in np.linspace(-.095, .135, 24) for z in (0, .05)])
        track = np.array([sole(shoe, u, second) for u in np.arange(0, 1, .002)])
        us = np.arange(0, 1, .002)
        world = track[:, :, 1] + us[:, None] * STRIDE[second]
        flat = (us > .11) & (us < .35)
        roll = (us > .37) & (us < .6)
        toe = np.argmax(shoe[:, 1] - shoe[:, 2])
        heel = np.argmin(shoe[:, 1] + shoe[:, 2])
        print(second, '最低', track[..., 2].min().round(4), '平踩滑动', np.ptp(world[flat], 0).max().round(5), '蹬地支点滑动', np.ptp(world[roll][:, toe]).round(5), '着地支点滑动', np.ptp(world[us < .1][:, heel]).round(5),
              '逐步最大跳', abs(np.diff(track, axis=0)).max().round(4), '首尾', abs(sole(shoe, .99999, second) - sole(shoe, 0, second)).max().round(4), '步速', round(speed(second), 2), '着地', contacts(second, 156, 5).round(2))
