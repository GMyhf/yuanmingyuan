"""极简 SVG 折线图与条形图，随书实验共用，不依赖绘图库。"""
import math
from html import escape

INK, GRID, FONT = '#2b2a28', '#ddd8cf', "font-family='Noto Sans CJK SC,PingFang SC,Microsoft YaHei,sans-serif'"
COLORS = ['#b4472e', '#2f6f73', '#c08a2b', '#5b5f97']


def label(x, y, s, size=13, anchor='middle', color=INK):
    return f"<text x='{x:.1f}' y='{y:.1f}' font-size='{size}' text-anchor='{anchor}' fill='{color}' {FONT}>{escape(str(s))}</text>"


def ticks(a, b):
    """在 a 到 b 之间取整齐的刻度：1、2、5 乘以 10 的幂。"""
    raw = (b - a) / 5
    unit = 10 ** math.floor(math.log10(raw))
    step = next(k * unit for k in (1, 2, 5, 10) if k * unit >= raw)
    return [i * step for i in range(math.ceil(a / step - 1e-9), math.floor(b / step + 1e-9) + 1)]


def lines(path, series, title, xlabel, ylabel, w=760, h=360):
    """series：[(名称, [x], [y])]。"""
    xs = [x for _, a, _ in series for x in a]
    ys = [y for _, _, b in series for y in b]
    x0, x1 = min(xs), max(xs)
    y0, y1 = min(ys), max(ys)
    left, right, top, bottom = 70, w - 20, 64, h - 52
    px = lambda x: left + (x - x0) / (x1 - x0) * (right - left)
    py = lambda y: bottom - (y - y0) / (y1 - y0) * (bottom - top)
    out = [f"<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 {w} {h}'><rect width='{w}' height='{h}' fill='#fff'/>", label(left, 24, f'{title}（纵轴：{ylabel}）', 16, 'start')]
    for y in ticks(y0, y1):
        out += [f"<path d='M{left} {py(y):.1f}H{right:.1f}' stroke='{GRID}'/>", label(left - 8, py(y) + 4, f'{y:.3g}', 12, 'end')]
    out += [label(px(x), bottom + 18, f'{x:.3g}', 12) for x in ticks(x0, x1)]
    at = left
    for (name, a, b), c in zip(series, COLORS):
        pts = ' '.join(f'{px(x):.1f},{py(y):.1f}' for x, y in zip(a, b))
        out += [f"<polyline points='{pts}' fill='none' stroke='{c}' stroke-width='2'/>", f"<path d='M{at} 44h22' stroke='{c}' stroke-width='3'/>", label(at + 28, 48, name, 13, 'start')]
        at += 48 + 14 * len(name)
    out += [label((left + right) / 2, bottom + 40, xlabel), '</svg>']
    open(path, 'w', encoding='utf-8').write('\n'.join(out))


def bars(path, rows, title, unit, w=760):
    """rows：[(名称, 数值)]，横向条形图。"""
    h, top = 56 + 34 * len(rows), 44
    k = (w - 330) / max(v for _, v in rows)
    out = [f"<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 {w} {h}'><rect width='{w}' height='{h}' fill='#fff'/>", label(20, 26, title, 16, 'start')]
    for i, (name, v) in enumerate(rows):
        y = top + 34 * i
        out += [label(230, y + 17, name, 13, 'end'), f"<rect x='240' y='{y}' width='{v * k:.1f}' height='24' fill='{COLORS[i % 4]}'/>", label(248 + v * k, y + 17, f'{v:g} {unit}', 13, 'start')]
    open(path, 'w', encoding='utf-8').write('\n'.join([*out, '</svg>']))
