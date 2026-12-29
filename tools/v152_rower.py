"""V15.2 船夫推桨：换掉 v140_rower 的单一循环。发力次序和躯干幅度参照真人划船的动作捕捉（CMU 79_95：躯干前后约五十度、胯移 13 厘米、手程半米，
胯先动、躯干跟上、手最后）；原动作是向后拉桨，这里改编成面朝船头的推桨，属**示意**。船壳、衣着、桨和手型沿用。
布料：python v152_rower.py bake <缓存.npz>，再 iron <缓存.npz> <熨平.npz>；自检：python v152_rower.py check"""
import math, os, sys
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).resolve().parent))
import v140_rower as base

RATE, LEAD = 96, 4.                              # 预算的取样率；表从第 -4 秒起
SPAN = 13.
OLD_REST = dict(base.REST)                       # 静止袖形仍用旧姿势，手、头素材才对得上


def strokes():
    """每桨：起点（秒）、推的时长、收的时长、停顿、幅度、力度。"""
    rng, t, out = np.random.default_rng(1522), -LEAD - .4, []
    while t < SPAN - LEAD + 4:
        push, back, rest = 1.12 * rng.uniform(.90, 1.14), 1.28 * rng.uniform(.88, 1.12), rng.uniform(.06, .30)
        out.append((t, push, back, rest, rng.uniform(.84, 1.08), rng.uniform(.8, 1.15)))
        t += push + back + rest
    return out


def track(x, hertz, damp):
    """二阶跟随：有惯性，略过冲。"""
    w, y, v, out = math.tau * hertz, x[0], 0., np.empty(len(x))
    for i, a in enumerate(x):
        v += (w * w * (a - y) - 2 * damp * w * v) / RATE
        y += v / RATE
        out[i] = y
    return out


def table():
    t = np.arange(int(SPAN * RATE)) / RATE - LEAD
    S, go, lift, load = strokes(), np.zeros(len(t)), np.zeros(len(t)), np.zeros(len(t))
    smooth = lambda x: x * x * x * (x * (6 * x - 15) + 10)
    for k, (a, push, back, rest, amp, force) in enumerate(S):
        near = S[k + 1][4] if k + 1 < len(S) else amp
        d = (t >= a) & (t < a + push)
        x = (t[d] - a) / push
        go[d] = amp * (-1 + 2 * smooth(x ** 1.12))                 # 吃上水时慢，推开后快
        load[d] = force * np.sin(math.pi * x ** .8) ** 1.5
        r = (t >= a + push) & (t < a + push + back)
        x = (t[r] - a - push) / back
        go[r] = amp - (amp + near) * smooth(x ** .94)
        lift[r] = np.sin(math.pi * np.clip(x * 1.04, 0, 1) ** .84) ** .75
        h = (t >= a + push + back) & (t < a + push + back + rest)
        go[h] = -near
    phase = track(np.where(np.gradient(go) > 1e-6, 1., 0.), 2.5, 1.)                               # 推时身体领先，收时手先回、身体随后
    late = lambda x, s: np.interp(t - s * (.25 + .75 * phase) + .07 * (1 - phase) * -1, t, x)
    slow = lambda *k: sum(a * np.sin(math.tau * f * t + p) for f, a, p in k)
    q = dict(go=go, lift=track(lift, 5, 1.), load=track(load, 4, 1.), hip=track(late(go, -.23), 2.3, .85), trunk=track(late(go, -.17), 2.0, .75),
             turn=track(late(go, -.11), 1.7, .65), head=track(late(go, -.04), 1.5, .6), braid=track(late(go, 0), .9, .22),
             drift=slow((.13, .6, .4), (.31, .35, 2.), (.53, .2, 4.4)), gaze=track(np.where((t % 6.3 > 2.1) & (t % 6.3 < 4.0), 1., 0.), .9, .9))
    pull = q['load'] - np.convolve(np.pad(q['load'], 192, 'edge'), np.ones(385) / 385, 'valid')      # 船速随每桨起落
    speed = track(pull, .45, 1.)
    q['surge'] = np.cumsum(speed - speed.mean()) / RATE * .42
    q['surge'] -= np.polyval(np.polyfit(t, q['surge'], 1), t)
    return t, q


TIME, TABLE = table()


def at(f):
    return {k: float(np.interp(f / 24, TIME, v)) for k, v in TABLE.items()}


def surge(t):
    """船沿船头方向的快慢起伏（米），以及随推桨的微微点头（米，竖直）。"""
    q = at(t * 24)
    return q['surge'], -.006 * q['load'] + .004 * q['hip']


def oar(f):
    q = at(f)
    go, lift = q['go'], q['lift']
    top = np.array((.035 - .012 * go, .330 + .165 * go + .045 * q['turn'], .995 - .098 * lift - .035 * go * go + .012 * q['load']))
    axis = (base.THOLE - top) / np.linalg.norm(base.THOLE - top)
    return top, axis, go, lift


GRIP = .200                                      # 下手（右手）握在离柄端多远
def quick(lift):
    """提桨程度 0–1，起落较急（V17.4 第 5 镜）。"""
    k = min(1, max(0, (lift - .10) / .75))
    return k * k * (3 - 2 * k)


EASE = quick
STOOP = (0, 0, 0)                                # V17.6：提桨出水时屈膝下沉（米）、前俯（弧度）、胯后移（米）；0 即旧动作


def pose(f):
    turn, q = base.turn, at(f)
    top, axis, go, lift = oar(f)
    hip, trunk, tw, load, sway = q['hip'], q['trunk'], q['turn'], q['load'], q['drift']
    lean = .185 + .195 * trunk + .05 * load + .010 * sway                                            # 近乎直立到前俯约 25 度
    k = EASE(lift)
    lean += STOOP[1] * k
    pelvis = np.array((.006 - .024 * hip + .006 * sway, -.004 + .088 * hip, base.HIP - .030 - .030 * hip * hip - .014 * load)) - np.array((0, STOOP[2], STOOP[0])) * k
    spine = turn('z', .11 * tw - .05) @ turn('x', -lean) @ turn('y', .02 * hip)
    chest = turn('z', .22 * tw - .09 + .02 * sway) @ turn('x', -(lean * 1.10 + .10 * load + .03)) @ turn('y', .045 + .05 * lift - .03 * tw)
    r = dict(f=f, top=top, axis=axis, go=go, lift=lift, pelvis=pelvis, spine=spine, chest=chest, reach=[], braid=.045 * (q['braid'] - go) + .010 * sway)
    # 头：视线大致稳住，低头、抬头比躯干慢半拍，间或望一眼水面
    r['look'] = turn('z', -.06 + .10 * q['head'] + .03 * sway - .38 * q['gaze']) @ turn('x', -(.10 + .13 * q['head'] + .10 * q['gaze'])) @ turn('y', .03 * tw)
    low = base.NECK - base.HIP
    r['neck'] = pelvis + spine @ np.array((0, 0, low - .02)) + chest @ np.array((0, 0, .02))
    for side, along in ((-1, .045), (1, GRIP)):
        grip = top + axis * along
        give = np.array((side * (.150 - .006 * go), .012 + .028 * go, low - .25 - .012 + .012 * lift + .010 * load))                    # 肩胛随手前送、后收
        sh = pelvis + spine @ np.array((0, 0, .25)) + chest @ give
        out = sh + np.array((side * .10, -.30, -.42)) - grip
        out -= axis * (axis @ out)
        wrist = grip + out / np.linalg.norm(out) * base.PALM
        elbow, k = base.joint(sh, wrist, base.UPPER, base.FORE, np.array((side * .55, -.35, -.75)))
        r['reach'].append(k)
        r[side] = (sh, elbow, wrist, grip)
        ankle = base.FEET[side].copy()
        heel = min(1.15, max(0, .42 + .62 * hip)) if side > 0 else 0
        tip = -.50 * heel * heel
        toe = ankle + (0, .13, -.055)
        ankle = toe + turn('x', tip) @ (ankle - toe)
        joint = pelvis + turn('z', .08 * hip) @ np.array((side * .082, 0, -.03))
        knee, k = base.joint(joint, ankle, base.THIGH, base.SHIN, np.array((side * .16, 1, .1)))
        r['reach'].append(k)
        r['leg', side] = (joint, knee, ankle, tip, toe)
    return r


def use():
    """替换旧动作；素材、布棚、船壳处理照旧。"""
    base.oar, base.pose, base.REST = oar, pose, OLD_REST
    base.beat = lambda f: (at(f)['go'], at(f)['lift'])
    base.OUT = os.environ.get('V152_ROWER', 'out/v152/rower.npz')
    return base


def iron(src, dst, rounds=14):
    """衣摆被压短时布料会在网格尺度上起横纹：对每点相对骨架姿势的偏移做保体积平滑，大褶留下，细横纹去掉。"""
    use()
    import v140_robe as robe
    d = dict(np.load(src))
    v, f, p = d['rest'], d['faces'], d['points'].copy()
    e = np.unique(np.sort(np.concatenate([f[:, (i, (i + 1) % 4)] for i in range(4)]), 1), axis=0)
    n = np.bincount(e.ravel(), minlength=len(v))[:, None]
    w = base.skin_weights(v, lambda x: robe.body_sdf(x, .008))
    free = np.clip((1.00 - v[:, 2]) / .06, 0, 1)[:, None] * (np.abs(v[:, :1]) < 2)

    def mean(x):
        out = np.stack([np.bincount(e[:, 0], x[e[:, 1], k], len(v)) + np.bincount(e[:, 1], x[e[:, 0], k], len(v)) for k in range(3)], 1)
        return out / n
    for i in range(len(p)):
        o = base.skin(v, w, pose(i))
        q = p[i] - o
        for _ in range(rounds):
            for step in (.55, -.565):
                q = q + step * free * (mean(q) - q)
        p[i] = o + q
    move = np.linalg.norm(p - d['points'], axis=2)
    d['points'] = p.astype('f4')
    np.savez(dst, **d)
    print('IRON', '改动 均 %.4f 最大 %.4f' % (move.mean(), move.max()), flush=True)


def check():
    use()
    fr = np.arange(-44, 208, .5)
    rows = [pose(f) for f in fr]
    reach = np.array([r['reach'] for r in rows])
    print('伸展比 左臂 左腿 右臂 右腿 最大', reach.max(0).round(3), '最小', reach.min(0).round(3))
    tips = np.array([r['top'] + r['axis'] * 2.36 for r in rows])
    z, lift, go = tips[:, 2] + base.SEAT[2], np.array([r['lift'] for r in rows]), np.array([r['go'] for r in rows])
    print('叶尖 z（相对水面） 推桨时 %.3f–%.3f 收桨最高 %.3f 前后 %.2f' % (z[lift < .05].min(), z[lift < .05].max(), z.max(), np.ptp(tips[:, 1])))
    lean = np.degrees([math.asin(-r['chest'][1, 2]) for r in rows])
    print('胸前俯 %.0f–%.0f°' % (lean.min(), lean.max()), '胯前后 %.3f' % np.ptp([r['pelvis'][1] for r in rows]), '每桨秒', [round(b[0] - a[0], 2) for a, b in zip(strokes(), strokes()[1:])][:6])
    j = np.array([np.r_[r[-1][1], r[1][1], r['leg', -1][1], r['leg', 1][1], r['pelvis']] for r in rows]).reshape(len(rows), -1, 3)
    print('逐帧最大位移 左肘 右肘 左膝 右膝 胯', (2 * np.linalg.norm(np.diff(j, axis=0), axis=2)).max(0).round(3), '二阶', (4 * np.linalg.norm(np.diff(j, 2, axis=0), axis=2)).max(0).round(3))
    s = np.array([surge(t) for t in np.arange(0, 8, .1)])
    print('船身起伏 前后 %.3f 上下 %.3f' % (np.ptp(s[:, 0]), np.ptp(s[:, 1])))
    lead = lambda k: (TIME[np.argmax([np.corrcoef(TABLE['go'][200:-200], np.roll(TABLE[k], s)[200:-200])[0, 1] for s in range(-40, 60)])] - TIME[0]) - 40 / RATE
    print('相对手的时间差（正为领先，秒）', {k: round(lead(k), 2) for k in ('hip', 'trunk', 'turn', 'head')})


if __name__ == '__main__':
    if sys.argv[1] == 'bake':
        use().bake(sys.argv[2])
    elif sys.argv[1] == 'iron':
        iron(sys.argv[2], sys.argv[3])
    else:
        check()
