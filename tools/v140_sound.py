"""V14 预演用的临时环境声：风、水、篙、脚步、鸟、虫、远钟，全部由噪声和正弦合成，只供定剪参考，成片须换实录。
python v140_sound.py <输出.wav>"""
import sys, wave
import numpy as np

SR = 48000
# 第 9 镜现有样片只有 3 秒，分镜定为 4 秒，正式渲染时补足
CUTS = {1: 6, 2: 4, 3: 7, 4: 7, 5: 4, 6: 6, 7: 3.5, 8: 3, 9: 4, 10: 6, 11: 5, 12: 4, 13: 7, 14: 2.75, 15: 6, 16: 5, 17: 7, 18: 4, 19: 6, 20: 5, 21: 5, 22: 4.5, 23: 8, 24: 11.5}
AT, _t = {}, 0
for _n, _d in CUTS.items():
    AT[_n] = (_t, _t + _d)
    _t += _d
TOTAL = _t
N = int(TOTAL * SR)
rng = np.random.default_rng(1744)
time = np.arange(N) / SR


def noise(lo, hi, tilt=0.):
    """频带噪声，双声道略有差别。"""
    f = np.fft.rfftfreq(N, 1 / SR)
    shape = 1 / (1 + (lo / np.maximum(f, 1)) ** 4) / (1 + (f / hi) ** 4) * np.maximum(f, 20) ** tilt
    common = np.fft.rfft(rng.normal(size=N))
    out = np.stack([np.fft.irfft((common * .6 + np.fft.rfft(rng.normal(size=N)) * .8) * shape, N) for _ in range(2)])
    return out / out.std()


def slow(period, low, high):
    k = np.arange(0, TOTAL + 2 * period, period)
    return np.interp(time, k, rng.uniform(low, high, len(k)))


def span(first, last, lead=1.2, tail=1.2):
    a, b = AT[first][0], AT[last][1]
    x = np.clip((time - a + lead) / (lead + .6), 0, 1) * np.clip((b + tail - time) / (tail + .6), 0, 1)
    return np.sin(x * np.pi / 2) ** 2


def put(out, at, sound, pan=0., gain=1.):
    i = int(at * SR)
    if i >= N or i < 0:
        return
    m = min(len(sound), N - i)
    out[0, i:i + m] += sound[:m] * gain * np.cos((pan + 1) * np.pi / 4)
    out[1, i:i + m] += sound[:m] * gain * np.sin((pan + 1) * np.pi / 4)


def bell(f0=98, length=9):
    t = np.arange(int(length * SR)) / SR
    return sum(a * np.sin(2 * np.pi * f0 * r * t + p) * np.exp(-t / d) for r, a, d, p in ((.5, .5, 5, 0), (1, 1, 3.6, .4), (1.19, .55, 2.6, 1), (1.56, .35, 1.8, 2), (2.0, .4, 1.4, .3), (2.66, .2, .8, 1.1), (3.01, .12, .5, 0))) * np.minimum(1, t / .006)


def bird(kind):
    n = rng.integers(2, 6)
    out = np.zeros(int(1.4 * SR))
    for j in range(n):
        d = rng.uniform(.05, .12)
        t = np.arange(int(d * SR)) / SR
        f = rng.uniform(2600, 4200) * (1 + kind * np.sin(np.pi * t / d) * .22)
        s = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.sin(np.pi * t / d) ** 2
        i = int(j * rng.uniform(.12, .22) * SR)
        out[i:i + len(s)] += s[:max(0, len(out) - i)]
    return out


def plop(big=1.):
    d = .5 * big
    t = np.arange(int(d * SR)) / SR
    drop = np.sin(2 * np.pi * (380 / big * t + 500 * t * t)) * np.exp(-t / .06)
    hiss = np.convolve(rng.normal(size=len(t)), np.ones(10) / 10, 'same') * np.exp(-t / (.13 * big)) * np.minimum(1, t / .015)
    return .35 * drop + .9 * hiss


def step():
    t = np.arange(int(.16 * SR)) / SR
    return np.convolve(rng.normal(size=len(t)), np.ones(24) / 24, 'same') * np.exp(-t / .028) * np.minimum(1, t / .003) + .25 * np.sin(2 * np.pi * 95 * t) * np.exp(-t / .03)


def main():
    out = np.zeros((2, N))
    wind = noise(90, 520, -.4) * slow(2.7, .35, 1.)
    out += .060 * wind * (span(1, 3) + .30 * span(4, 6) + .35 * span(17, 19) + .30 * span(22, 23) + .85 * span(24, 24, 2))
    out += .010 * noise(900, 2600) * slow(1.3, .1, 1.) * (span(1, 2) + span(24, 24, 2))
    lap = noise(180, 1500, -.3) * (.35 + .65 * np.clip(np.sin(2 * np.pi * time / 3.1 + slow(4, -1, 1)), 0, 1) ** 2)
    out += .034 * lap * (span(4, 6) + .55 * span(17, 20) + .75 * span(22, 22))
    fall = .7 * noise(450, 7500, -.35) + .4 * noise(150, 900)
    a, b = AT[3]
    lead = np.clip((time - (b - 3.2)) / 3.2, 0, 1) ** 2 * (time < b)      # 水声先于门冠出现，进船段前收掉
    out += .058 * fall * (lead + .62 * span(7, 9, 1.6, .2) + .55 * span(10, 10, .5, .2) + .85 * span(11, 11, .1, .1) + .75 * span(12, 12, .1, 1.0))
    out += .009 * noise(2500, 6500) * slow(.9, .3, 1.) * (span(13, 14) + .5 * span(15, 16))
    for x in np.arange(AT[4][0] + .9, AT[5][1] - .4, 2.708):
        put(out, x, plop(1.2), -.1, .10)
        put(out, x + .9, plop(.7), .2, .045)
    for first, last, every, gain in ((4, 6, 1.7, .016), (10, 10, 2.2, .010), (13, 16, 2.4, .012), (17, 18, 2.0, .010)):
        x = AT[first][0] + .5
        while x < AT[last][1] - 1:
            put(out, x, bird(rng.uniform(-1, 1)), rng.uniform(-.9, .9), gain * rng.uniform(.4, 1))
            x += rng.exponential(every) + .4
    for x in AT[12][0] + np.cumsum(rng.exponential(.14, 24)):
        if x < AT[12][1]:
            put(out, x, plop(rng.uniform(.35, .7)), rng.uniform(-.6, .6), .05)
    for n, gain in ((13, .085), (21, .060)):                                # 两人步频不同
        for period, shift, pan in ((.66, .0, -.2), (.62, .31, .2)):
            for x in np.arange(AT[n][0] + shift, AT[n][1] - .1, period):
                put(out, x, step(), pan, gain * rng.uniform(.75, 1))
    t = np.arange(N) / SR
    chirp = np.sin(2 * np.pi * 4350 * t) * np.clip(np.sin(2 * np.pi * 28 * t), 0, 1) * (np.sin(2 * np.pi * t / 1.15) > .25)
    other = np.sin(2 * np.pi * 3820 * t) * np.clip(np.sin(2 * np.pi * 23 * t + 1), 0, 1) * (np.sin(2 * np.pi * t / 1.63 + 2) > .4)
    out += np.stack((.0050 * chirp + .0018 * other, .0016 * chirp + .0045 * other)) * (span(20, 21) + .5 * span(22, 23))
    for x, g in ((AT[1][0] + 1.6, .035), (AT[17][0] + 1.0, .060), (AT[20][0] + .5, .050), (AT[23][0] + 2.5, .040)):
        put(out, x, bell(), -.15, g)
    put(out, AT[24][0] + 3.5, bell(82, 11), .1, .035)
    out *= np.clip(time / 1.5, 0, 1) * np.clip((TOTAL - time) / 2.8, 0, 1)
    out = np.tanh(out * 1.6) / 1.6
    out *= .5 / abs(out).max()
    with wave.open(sys.argv[1], 'wb') as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes((out.T * 32767).astype('<i2').tobytes())
    print('SOUND', TOTAL, 'rms', round(float(out.std()), 4), {n: round(float(20 * np.log10(out[:, int(a * SR):int(b * SR)].std() + 1e-9)), 1) for n, (a, b) in AT.items()})


if __name__ == '__main__':
    main()
