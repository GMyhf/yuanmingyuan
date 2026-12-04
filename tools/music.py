#!/usr/bin/env python3
# 程序化配乐：与画面一样零外部素材。五声音阶（D 宫）拨弦（Karplus-Strong，近似古琴/古筝）
# + 低音持续音 + 磬声点缀 + 卷积混响。确定性（固定种子）。
# 用法：python3 tools/music.py out/music.wav [时长秒，默认 62]
import sys, wave
import numpy as np

SR = 44100
DUR = float(sys.argv[2]) if len(sys.argv) > 2 else 62.0
rng = np.random.default_rng(1744)  # 《四十景图》成画之年
N = int(SR * DUR)
L = np.zeros(N); R = np.zeros(N)

def hz(midi): return 440.0 * 2 ** ((midi - 69) / 12)

# D 宫五声：宫 商 角 徵 羽 = D E F# A B
SCALE = [0, 2, 4, 7, 9]
def deg(d, base=62):  # d 为五声音级序号（可跨八度）
    o, i = divmod(d, 5)
    return base + 12 * o + SCALE[i]

def pluck(freq, dur, amp=0.3, bright=0.5, decay=0.996):
    """Karplus-Strong 拨弦，按周期分块向量化。"""
    n = int(dur * SR); P = max(2, int(round(SR / freq)))
    buf = rng.uniform(-1, 1, P)
    buf -= buf.mean()  # 去直流：KS 的平均滤波对直流增益为 1，不去会留下慢衰减的次声偏移
    # 拨弦位置与亮度：先低通一次初始噪声
    for _ in range(int((1 - bright) * 4)): buf = 0.5 * (buf + np.roll(buf, 1))
    out = np.empty(n + P); out[:P] = buf
    i = P
    while i < n + P:
        seg = out[i - P:i]
        nxt = decay * 0.5 * (seg + np.concatenate(([out[i - P - 1] if i - P - 1 >= 0 else 0.0], seg[:-1])))
        k = min(P, n + P - i); out[i:i + k] = nxt[:k]; i += k
    y = out[P:]
    env = np.minimum(1, np.arange(n) / (0.004 * SR))
    return amp * y * env

def bell(freq, dur, amp=0.12):
    t = np.arange(int(dur * SR)) / SR
    parts = [(1, 1), (2.76, 0.5), (5.4, 0.25), (8.93, 0.12)]
    y = sum(a * np.sin(2 * np.pi * freq * r * t) * np.exp(-t * (1.2 + r * 0.6)) for r, a in parts)
    return amp * y * np.minimum(1, t / 0.003)

def add(sig, t0, pan=0.0):
    s = int(t0 * SR); e = min(N, s + len(sig))
    if s >= N: return
    gl = np.cos((pan + 1) * np.pi / 4); gr = np.sin((pan + 1) * np.pi / 4)
    L[s:e] += sig[:e - s] * gl; R[s:e] += sig[:e - s] * gr

# —— 持续音（宫、徵），缓慢起伏 ——
# v2：原版用 D2/A2（73/110 Hz），60–120 Hz 占全曲能量约 76%，在手机/耳机上低频轰鸣。
# 改为 D3/A3/D4（147/220/294 Hz）并整体降约 14 dB，只作衬底；旋律成为主体。
t = np.arange(N) / SR
swell = 0.5 - 0.5 * np.cos(2 * np.pi * t / 16.0)
drone = (np.sin(2 * np.pi * hz(50) * t) * 0.010 + np.sin(2 * np.pi * hz(57) * t + 1.3) * 0.007
         + np.sin(2 * np.pi * hz(62) * t * 1.0015) * 0.004) * (0.55 + 0.45 * swell)
fade = np.minimum(1, t / 4.0) * np.minimum(1, (DUR - t) / 5.0)
L += drone * fade; R += drone * fade

# —— 旋律：四个乐句，每句 8 拍，♩=66，句间留白 ——
BEAT = 60 / 66
PHRASES = [
    [(4, 1), (3, 1), (2, 2), (3, 1), (4, 1), (5, 2)],
    [(7, 1.5), (6, 0.5), (5, 1), (4, 1), (3, 2), (2, 2)],
    [(2, 1), (3, 1), (5, 1), (4, 1), (3, 1), (2, 1), (1, 2)],
    [(5, 1), (7, 1), (6, 2), (5, 1), (3, 1), (4, 1), (2, 1), (0, 4)],
]
tcur = 3.0
for rep in range(3):
    for pi, ph in enumerate(PHRASES):
        for d, b in ph:
            if tcur > DUR - 6: break
            f = hz(deg(d))
            add(pluck(f, min(6.0, b * BEAT + 3.5), amp=0.26, bright=0.55, decay=0.9965), tcur, pan=-0.25)
            # 偶尔加八度泛音式的轻拨（右声道）
            if (d + pi + rep) % 4 == 0:
                add(pluck(f * 2, 3.0, amp=0.08, bright=0.8, decay=0.995), tcur + 0.02, pan=0.35)
            tcur += b * BEAT
        # 句尾磬声
        if tcur < DUR - 4: add(bell(hz(deg(0, 74)), 6.0), tcur, pan=0.2)
        tcur += 2 * BEAT
    if tcur > DUR - 6: break

# —— 卷积混响（指数衰减噪声脉冲，FFT 卷积）——
def reverb(x, seed, t60=3.2, mix=0.32):
    r = np.random.default_rng(seed)
    n = int(t60 * SR); tt = np.arange(n) / SR
    ir = r.standard_normal(n) * np.exp(-6.9 * tt / t60)
    ir[: int(0.02 * SR)] = 0  # 预延迟
    ir /= np.sqrt(np.sum(ir ** 2))
    m = 1 << int(np.ceil(np.log2(len(x) + n)))
    wet = np.fft.irfft(np.fft.rfft(x, m) * np.fft.rfft(ir, m), m)[: len(x)]
    return (1 - mix) * x + mix * wet

L = reverb(L, 1); R = reverb(R, 2)

# —— 高通（约 40 Hz，频域平滑过渡）：去掉次声与残余直流 ——
def highpass(x, fc=40.0):
    m = 1 << int(np.ceil(np.log2(len(x))))
    X = np.fft.rfft(x, m); f = np.fft.rfftfreq(m, 1 / SR)
    g = 1 / np.sqrt(1 + (fc / np.maximum(f, 1e-3)) ** 8)  # 4 阶巴特沃斯幅频
    return np.fft.irfft(X * g, m)[: len(x)]
L = highpass(L); R = highpass(R)
peak = max(np.abs(L).max(), np.abs(R).max())
L, R = L / peak * 0.89, R / peak * 0.89
pcm = (np.stack([L, R], 1) * 32767).astype('<i2')
out = sys.argv[1] if len(sys.argv) > 1 else 'out/music.wav'
with wave.open(out, 'wb') as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes(pcm.tobytes())
print(f'[music] {out} {DUR:.1f}s')
