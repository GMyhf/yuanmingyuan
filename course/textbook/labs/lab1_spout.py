"""实验 1　喷泉水柱：抛物线、水滴大小与快门拖影（第 7 章）。
python lab1_spout.py   输出 out/spout.svg，并打印几组数字"""
import math, random
from pathlib import Path
from plot import lines

G, FPS, SHUTTER = 9.81, 24, .5                    # 重力；每秒帧数；180 度快门 = 半帧
OUT = Path(__file__).parent / 'out'


def arc(speed, slope, drop, n=60):
    """从高 drop 米的喷口射出，直到落回水面。slope 为初始坡度（竖直 / 水平）。"""
    a = math.atan(slope)
    vx, vz = speed * math.cos(a), speed * math.sin(a)
    end = (vz + math.sqrt(vz * vz + 2 * G * drop)) / G
    ts = [end * i / (n - 1) for i in range(n)]
    return [vx * t for t in ts], [drop + vz * t - G * t * t / 2 for t in ts]


def main():
    OUT.mkdir(exist_ok=True)
    rows = [(f'坡度 {s:+.1f}', *arc(3.2, s, 1.5)) for s in (0, .2, .6)]
    lines(OUT / 'spout.svg', rows, '出口速度 3.2 米/秒，不同的初始坡度', '水平距离（米）', '离水面高度，米')
    for name, x, z in rows:
        print(f'{name}：射程 {x[-1]:.2f} 米，比喷口高出 {max(z) - 1.5:.3f} 米')
    fall = math.sqrt(2 * G * 1.5)
    print(f'落水时竖直速度 {fall:.2f} 米/秒，180 度快门内移动 {fall * SHUTTER / FPS * 100:.1f} 厘米：真实镜头里它是一道短线，不是圆点')
    rng = random.Random(1744)
    even = [rng.uniform(.8, 1.2) for _ in range(5000)]
    real = [rng.lognormvariate(0, .55) for _ in range(5000)]
    spread = lambda a: sorted(a)[int(.95 * len(a))] / sorted(a)[int(.05 * len(a))]
    print(f'第 95 与第 5 百分位的水滴大小之比：均匀分布 {spread(even):.1f} 倍，对数正态分布 {spread(real):.1f} 倍')


if __name__ == '__main__':
    main()
