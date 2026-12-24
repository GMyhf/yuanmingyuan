"""实验 4　暗部闪动与时间平均（第 10 章）。权重与 tools/v140_full_film.py 的 steady 相同。
python lab4_flicker.py   需要 numpy；输出 out/flicker.svg"""
from pathlib import Path
import numpy as np
from plot import lines

OUT = Path(__file__).parent / 'out'


def steady(x, back=6, width=3.2):
    out = np.empty_like(x)
    for f in range(len(x)):
        g = np.arange(max(0, f - back), min(len(x), f + back + 1))
        k = np.exp(-((g - f) / width) ** 2)
        out[f] = np.tensordot(k / k.sum(), x[g], 1)
    return out


def flicker(x):
    """相邻两帧之差的平均绝对值（8 位灰阶）。"""
    return float(np.abs(np.diff(x, axis=0)).mean())


def main():
    OUT.mkdir(exist_ok=True)
    rng = np.random.default_rng(1744)
    t = np.arange(144)
    lamp = 20 + 22 / (1 + np.exp(-(t - 60) / 6))                    # 灯在 2.5 秒前后渐亮
    raw = lamp[:, None] + rng.normal(0, 3, (144, 400))              # 400 个暗部小块，各自的采样误差
    calm = steady(raw)
    lines(OUT / 'flicker.svg', [('原始', t, raw[:, 0]), ('时间平均', t, calm[:, 0])], '同一小块檐下暗部的亮度', '帧', '灰阶')
    print(f'逐帧跳动：原始 {flicker(raw):.2f}，平均后 {flicker(calm):.2f}，降到 {flicker(calm) / flicker(raw):.0%}')
    rise = lambda x: int(np.argmax(x > 40) - np.argmax(x > 22))
    print(f'灯由 22 升到 40 灰阶用时：原始 {rise(lamp)} 帧，平均后 {rise(steady(lamp[:, None])[:, 0])} 帧')
    move = np.zeros((40, 60))
    move[np.arange(40), np.arange(40) + 10] = 200                   # 一个每帧移动一格的亮点
    print(f'移动的亮点：原始峰值 200，平均后 {steady(move)[20].max():.0f}：所以画面里有东西在动时不能这样做')


if __name__ == '__main__':
    main()
