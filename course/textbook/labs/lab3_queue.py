"""实验 3　三台快慢不同的机器怎样分帧（第 9 章）。
python lab3_queue.py   输出 out/queue.svg"""
from pathlib import Path
from plot import bars

OUT = Path(__file__).parent / 'out'
FRAMES = 576                                       # V14.2 实际补渲帧数
SPEED = {'甲': 20, '乙': 31, '丙': 45}             # 每帧秒数，示意值


def static(share, stall=None):
    """开工前就分好段。stall=(机器, 秒)：该机器中途停顿。"""
    return max(n * SPEED[m] + (stall[1] if stall and stall[0] == m else 0) for m, n in share.items())


def pull(stall=None):
    """每台机器渲完一帧再领下一帧。停顿从第 1 小时开始。"""
    clock, count, waited = dict.fromkeys(SPEED, 0), dict.fromkeys(SPEED, 0), False
    for _ in range(FRAMES):
        m = min(SPEED, key=lambda k: clock[k] + SPEED[k])
        if stall and m == stall[0] and not waited and clock[m] >= 3600:
            clock[m], waited = clock[m] + stall[1], True
            m = min(SPEED, key=lambda k: clock[k] + SPEED[k])
        clock[m] += SPEED[m]
        count[m] += 1
    return max(clock[m] for m in SPEED if count[m]), count


def main():
    OUT.mkdir(exist_ok=True)
    even = {m: FRAMES // 3 for m in SPEED}
    total = sum(1 / v for v in SPEED.values())
    fair = {m: round(FRAMES / v / total) for m, v in SPEED.items()}
    fair['甲'] += FRAMES - sum(fair.values())
    stall = ('甲', 3600)
    rows = [('平均分段', static(even)), ('按速度分段', static(fair)), ('一次领一帧', pull()[0]),
            ('按速度分段，甲停 1 小时', static(fair, stall)), ('一次领一帧，甲停 1 小时', pull(stall)[0])]
    bars(OUT / 'queue.svg', [(n, round(s / 60)) for n, s in rows], f'{FRAMES} 帧的完工时间', '分钟')
    for n, s in rows:
        print(f'{n}：{s / 60:.0f} 分钟')
    print('一次领一帧时各机完成', pull()[1], '；甲停顿时', pull(stall)[1])


if __name__ == '__main__':
    main()
