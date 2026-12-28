"""V14 实录环境声混音，替换 v140_sound 的合成声。素材来自 Freesound，来源与授权见 docs/V140_SOUND.md。
在 Mac Studio 运行：uv run --no-project --with numpy python tools/v140_mix.py <原始音效目录> <输出.wav>"""
import subprocess as sp, sys, wave
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).resolve().parent))
import v152_rower
import v152_walk
from v140_sound import AT, TOTAL

SR = 48000
N = round(TOTAL * SR)
clock = np.arange(N) / SR
# 编号：取用起止秒、低切、高切。起止段按频谱挑：避开说话声、汽车和飞机
TAKE = {637566: (3.5, 32.5, 70, 9000), 568819: (4, 130, 90, 14000), 700576: (3, 44, 110, 9000), 234361: (105, 140, 130, 7000), 466242: (182, 250, 350, 15000),
        863058: (1, 43, 90, 16000), 457615: (1, 64, 90, 16000), 460559: (4, 118, 110, 14000), 205817: (0, 39.5, 90, 7000), 451015: (1, 38, 900, 12000),
        717439: (102, 134, 350, 9000), 353432: (0, 58, 350, 6500), 139950: (1, 61, 1500, 12000), 857163: (20, 200, 500, 12000), 668647: (0, 13, 50, 4500)}


def load(folder, i):
    a, b, lo, hi = TAKE[i]
    f = next(Path(folder).glob(f'{i}__*'))
    raw = sp.run(['ffmpeg', '-nostdin', '-v', 'error', '-ss', str(a), '-t', str(b - a), '-i', str(f), '-ac', '2', '-ar', str(SR), '-f', 'f32le', '-'], stdout=sp.PIPE, check=True).stdout
    return i, band(np.frombuffer(raw, 'f4').reshape(-1, 2).T.astype(float), lo, hi)


def band(x, lo, hi):
    f = np.fft.rfftfreq(x.shape[1], 1 / SR)
    return np.fft.irfft(np.fft.rfft(x) / (1 + (lo / np.maximum(f, 1)) ** 4) / (1 + (f / hi) ** 4), x.shape[1])


def db(v):
    return 10 ** (v / 20)


def lay(x, first, last, level, lead=.5, tail=.5, skip=0.):
    """把一段铺在第 first–last 镜：不够长就交叉叠化循环，按 RMS 定电平，两端淡入淡出。"""
    a, b = max(0, AT[first][0] - lead), min(TOTAL, AT[last][1] + tail)
    n, fade, x = round((b - a) * SR), round(1.5 * SR), x[:, round(skip * SR):]
    y = x[:, :n].copy()
    while y.shape[1] < n:
        k = np.linspace(0, np.pi / 2, fade)
        y = np.concatenate((y[:, :-fade], y[:, -fade:] * np.cos(k) + x[:, :fade] * np.sin(k), x[:, fade:]), 1)[:, :max(n, 0)]
    y *= db(level) / np.sqrt((y ** 2).mean())
    t = np.arange(n) / SR
    up = np.clip(t / (2 * lead), 0, 1) if lead else 1
    y *= np.sin(up * np.pi / 2) * np.sin(np.clip((b - a - t) / (2 * tail), 0, 1) * np.pi / 2)
    out = np.zeros((2, N))
    i = round(a * SR)
    out[:, i:i + n] = y[:, :N - i]
    return out


def even(x, k=.7, window=.12):
    """压平忽大忽小的录音：按短时包络收动态，静处不抬。湖水录音每 1.7 秒一阵涌浪，第 6 镜曾因此有两声突响。"""
    m = round(window * SR)
    e = np.sqrt(np.convolve((x ** 2).mean(0), np.hanning(m) / np.hanning(m).sum(), 'same')) + 1e-9
    return x * np.minimum(1, (np.median(e) / e) ** k)


def rowing(x, n, second, calm=.28):
    """水声跟桨走：先抹平录音自身的起伏，再按 v152_rower 每桨的发力曲线涌起、回落。桨叶不出水，故不加入水声。second 同 v140_previs.aboard。"""
    k = round(.18 * SR)
    e = np.sqrt(np.convolve((x ** 2).mean(0), np.ones(k) / k, 'same')) + 1e-6
    x = x / np.maximum(e, .05 * e.max()) ** .75
    a, b = (round(v * SR) for v in AT[n])
    load = np.interp(clock - AT[n][0] + second - .08, v152_rower.TIME, v152_rower.TABLE['load'])     # 水声比发力晚一点
    env = calm + np.clip(load, 0, None)
    loud = lambda y: np.sqrt((y[:, a:b] ** 2).mean() + 1e-15)
    return x * env, loud


def oars(x, n, level, lead, tail, skip=0., second=.5, calm=.28):
    y, loud = rowing(lay(x, n, n, level, lead, tail, skip), n, second, calm)
    return y * db(level) / loud(y)                # 整镜电平与原来一致


def hall(x, seconds, wet, seed):
    """指数衰减噪声混响，给远钟和长廊脚步一点空间。"""
    rng = np.random.default_rng(seed)
    m = round(seconds * SR)
    ir = rng.normal(size=(2, m)) * np.exp(-6.9 * np.arange(m) / m)
    ir /= np.sqrt((ir ** 2).sum(1, keepdims=True))
    size = x.shape[1] + m
    return np.concatenate((x, np.zeros((2, m))), 1) * (1 - wet) + wet * np.fft.irfft(np.fft.rfft(x, size) * np.fft.rfft(ir, size), size)


def put(out, at, x, gain, pan=0.):
    i = round(at * SR)
    m = min(x.shape[1], N - i)
    out[:, i:i + m] += x[:, :m] * gain * np.array([[np.cos((pan + 1) * np.pi / 4)], [np.sin((pan + 1) * np.pi / 4)]]) * 2 ** .5


def steps(x):
    """从连续走路录音里切出单个脚步。"""
    e = np.sqrt(np.convolve((x ** 2).mean(0), np.ones(480) / 480, 'same'))
    picks, i = [], round(.1 * SR)
    while i < len(e) - SR // 2:
        w = e[i:i + round(.45 * SR)]
        k = i + int(w.argmax())
        if e[k] > 3.5 * np.median(e):
            s = x[:, max(0, k - round(.035 * SR)):k + round(.24 * SR)].copy()
            s *= np.minimum(1, np.arange(s.shape[1]) / 240) * np.clip((s.shape[1] - np.arange(s.shape[1])) / (.12 * SR), 0, 1)
            picks.append(s / np.sqrt((s ** 2).mean()))
            i = k + round(.4 * SR)
        else:
            i += round(.45 * SR)
    return picks


def cloth_shoe(x):
    n = x.shape[1]
    f = np.fft.rfftfreq(n * 2, 1 / SR)
    y = np.fft.irfft(np.fft.rfft(x, n * 2) * (1 / (1 + (f / 520) ** 4)) * (f > 60), n * 2)[:, :n]
    y = y * np.minimum(1, np.arange(n) / (.028 * SR)) ** 1.5 * np.exp(-np.maximum(0, np.arange(n) / SR - .06) / .05)
    return y / np.sqrt((y ** 2).mean() + 1e-12)


def main():
    with ThreadPoolExecutor(6) as pool:
        S = dict(pool.map(lambda i: load(sys.argv[1], i), TAKE))
    rng = np.random.default_rng(1744)
    out = np.zeros((2, N))
    wind = S[637566]
    out += lay(wind, 1, 3, -31, .01, .8) + lay(wind, 24, 24, -31, 1.2, .01, 12)
    breeze = band(even(wind, .6, .5), 450, 5200)      # 园中是盛夏：滤掉冬风的低沉呼啸，只留枝叶轻响
    out += lay(breeze, 4, 6, -45, 1., .6, 3) + lay(breeze, 10, 23, -44, 1., 1., 3)      # 也免得换镜时一下全空
    lake = even(S[568819], .75, .25)              # 桨声另有同步的一条，湖水只作平稳的底
    # 舟行：湖水、撑篙、木船吱呀
    out += lay(lake, 4, 6, -31, .6, .6) + lay(lake, 17, 17, -40, .5, .5, 40) + lay(lake, 19, 20, -36, .5, .6, 60) + lay(lake, 22, 22, -33, .4, .6, 90)
    out += oars(S[700576], 4, -38, .3, .2) + oars(S[700576], 5, -31, .1, .2, 8, 2.05) + oars(S[700576], 19, -40, .3, .3, 15) + oars(S[700576], 22, -39, .3, .3, 22)
    out += oars(S[234361], 4, -40, .3, .1, calm=.45) + oars(S[234361], 5, -40, .1, .3, 7, 2.05, .45) + oars(S[234361], 22, -44, .3, .3, 12, calm=.45)
    out += lay(S[466242], 4, 5, -38, 1., .4) + lay(even(S[466242]), 6, 6, -36, .8, .8, 34.75) + lay(S[466242], 10, 10, -42, .3, .3, 30)
    # 喷泉：水声先于门冠出现，随画面化进晨雾里的船（v140_full_film 的 HOLD、MIST：先停 0.75 秒，再化 1.25 秒）
    a, b = AT[3]
    lead = np.clip((clock - (b - 3.2)) / 3.2, 0, 1) ** 2 * np.cos(np.clip((clock - b - .65) / 1.3, 0, 1) * np.pi / 2)
    out += lay(S[457615], 3, 3, -26, 0.01, 2.05) * lead
    out += lay(S[457615], 7, 8, -25, .7, .1, 10) + lay(S[457615], 9, 9, -27, .1, .2, 24) + lay(S[460559], 9, 10, -29, .2, .3)
    out += lay(S[863058], 11, 11, -26, .12, .1) + lay(S[457615], 11, 11, -31, .12, .1, 40) + lay(S[863058], 12, 12, -23.5, .1, .9, 14)
    # 午后：蝉、脚步；书屋隔窗听见
    out += lay(S[451015], 10, 12, -39, 1.2, .6, 14) + lay(S[451015], 17, 17, -43, .8, 1.2, 4)      # 蝉声正午起，日落前渐歇
    out += lay(S[451015], 13, 14, -34, .7, .3) + lay(band(S[451015], 900, 2600), 15, 16, -46, .3, .6, 15)
    out += lay(S[717439], 15, 16, -39, .4, .5) + lay(S[466242], 15, 16, -44, .4, .5, 44)
    walk = steps(S[205817])
    print('STEPS', len(walk), flush=True)
    assert len(walk) >= 12
    # 布鞋踩砖：原录音是皮鞋，去掉鞋跟的脆响，起音放缓；时刻取步态里脚跟着地的一刻
    walk = [cloth_shoe(x) for x in walk]
    for n, clock0, level, wet in ((13, 148, -45, .5), (21, 156, -41, .3)):
        foot = np.zeros((2, N))
        for second, pan in ((False, -.22), (True, .22)):
            for x in v152_walk.contacts(second, clock0, AT[n][1] - AT[n][0]):
                if .05 < x < AT[n][1] - AT[n][0] - .15:
                    put(foot, AT[n][0] + x - .012, walk[rng.integers(len(walk))], db(level - 2 * second) * rng.uniform(.7, 1.1), pan)
        out += hall(foot, .7, wet, n)[:, :N] * (clock < AT[n][1] + .5)
    # 落日归鸟、掌灯夜虫
    out += lay(S[353432], 17, 17, -44, .5, .1) + lay(S[353432], 18, 18, -34, .2, .6, 20)
    out += lay(S[857163], 19, 19, -45, 3., .3) + lay(S[857163], 20, 23, -37, 1., 1.) + lay(S[139950], 20, 21, -41, .6, .5) + lay(S[139950], 23, 23, -46, .5, .8, 25)
    bell = hall(S[668647] / abs(S[668647]).max() * np.clip((13 - np.arange(S[668647].shape[1]) / SR) / 4, 0, 1), 4, .35, 5)
    far = band(bell, 50, 1500)
    for x, g in ((AT[1][0] + 1.6, -27), (AT[17][0] + 1, -20), (AT[20][0] + .5, -22), (AT[23][0] + 2.5, -25), (AT[24][0] + 3.5, -20)):
        put(out, x, far, db(g) / abs(far).max(), -.12)
    out *= np.clip(clock / 1.2, 0, 1) * np.cos(np.clip((clock - TOTAL + 2) / 1.9, 0, 1) * np.pi / 2)      # 片尾随画面一起淡出
    path = Path(sys.argv[2])
    peak = abs(out).max()
    wav(path, out * min(1, .9 / peak))
    text = sp.run(['ffmpeg', '-nostdin', '-hide_banner', '-i', str(path), '-af', 'ebur128', '-f', 'null', '-'], capture_output=True, text=True).stderr
    loud = float(text.split('Integrated loudness:')[1].split('I:')[1].split('LUFS')[0])
    gain = db(-23 - loud) * min(1, .9 / peak)
    out = out * gain
    knee = .40                                   # 只压超过 −8 dBFS 的尖峰
    big = abs(out) > knee
    out[big] = np.sign(out[big]) * (knee + (.56 - knee) * np.tanh((abs(out[big]) - knee) / (.56 - knee)))
    wav(path, out)
    print('MIX', TOTAL, '原响度', loud, '峰值', round(float(20 * np.log10(abs(out).max())), 1), {n: round(float(20 * np.log10(out[:, int(a * SR):int(b * SR)].std() + 1e-9)), 1) for n, (a, b) in AT.items()})


def wav(path, x):
    with wave.open(str(path), 'wb') as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes((np.clip(x, -1, 1).T * 32767).astype('<i2').tobytes())


if __name__ == '__main__':
    main()
