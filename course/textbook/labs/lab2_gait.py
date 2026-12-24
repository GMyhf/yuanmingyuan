"""实验 2　走路：硬翻的脚掌与会弯折的脚掌（第 8 章）。直接调用本项目的步态代码。
python lab2_gait.py   需要 numpy；输出 out/gait.svg"""
import math, sys
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).resolve().parents[3] / 'tools'))
import v140_gait as gait
from plot import lines

OUT = Path(__file__).parent / 'out'


def rigid(p, u, second):
    """对照组：关掉脚趾弯折，其余不变。"""
    keep, gait.CURL = gait.CURL, ((0, 0), (1, 0))
    try:
        return gait.sole(p, u, second)
    finally:
        gait.CURL = keep


def main():
    OUT.mkdir(exist_ok=True)
    marks = np.array([(0, gait.HEEL, 0), (0, gait.BALL, 0), (0, gait.TIP, 0)], float)       # 脚跟、前掌、脚尖
    us = np.arange(0, 1, .005)
    world = {}
    for name, fn in (('弯折', gait.sole), ('硬翻', rigid)):
        world[name] = np.array([fn(marks, u, 0) + (0, u * gait.STRIDE[0], 0) for u in us])
    lines(OUT / 'gait.svg', [('脚跟', us, world['弯折'][:, 0, 2] * 100), ('脚尖', us, world['弯折'][:, 2, 2] * 100), ('脚尖（不弯折）', us, world['硬翻'][:, 2, 2] * 100)],
          '一个步态周期里脚底三点的离地高度', '周期进度（0 为脚跟着地）', '厘米')
    push = (us > .40) & (us < .60)
    for name, w in world.items():
        print(f'{name}：蹬地时脚尖最低 {w[push][:, 2, 2].min() * 100:+.1f} 厘米，脚跟最高 {w[push][:, 0, 2].max() * 100:.1f} 厘米，前掌滑动 {np.ptp(w[push][:, 1, 1]) * 1000:.1f} 毫米')
    print('负数表示脚尖扎进了地面。')
    print('第 21 镜两人的脚跟着地时刻（秒）：', *(gait.contacts(s, 156, 5).round(2) for s in (0, 1)))


if __name__ == '__main__':
    main()
