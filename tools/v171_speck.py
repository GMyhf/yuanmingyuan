"""修只亮一帧的小亮点（第 13 镜：日光漏过树叶落在柱边）。只动查出来的小块：亮度不得超过前后两帧同处附近的最亮值；其余像素不变，没有亮点的帧直接硬链接。
python v171_speck.py <源帧目录> <新目录>        新目录须不存在；没有亮点的首尾帧照抄"""
import os, sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter

SIZES = (8, 25), (4, 30)                         # 块边长（像素）、比前后帧各亮多少才算


def box(g, k):
    h, w = g.shape[0] // k * k, g.shape[1] // k * k
    return g[:h, :w].reshape(h // k, k, w // k, k).mean((1, 3))


def one(job):
    a, b, c, out = job
    gray = lambda p: np.asarray(Image.open(p).convert('L'), 'f4')
    if a and c:
        g = [gray(p) for p in (a, b, c)]
        mask, n = np.zeros(g[1].shape, 'u1'), 0
        for k, least in SIZES:
            x, y, z = (box(q, k) for q in g)
            hot = np.minimum(y - x, y - z) > least
            n += int(hot.sum())
            for i, j in zip(*np.nonzero(hot)):
                mask[max(0, i * k - 6):(i + 1) * k + 6, max(0, j * k - 6):(j + 1) * k + 6] = 255
        if n:
            soft = np.asarray(Image.fromarray(mask).filter(ImageFilter.GaussianBlur(2.5)), 'f4')[..., None] / 255
            now = np.asarray(Image.open(b).convert('RGB'), 'f4')
            top = np.maximum(*(np.asarray(Image.open(p).convert('RGB').filter(ImageFilter.MaxFilter(7)), 'f4') for p in (a, c)))
            new = now * (1 - soft) + np.minimum(now, top) * soft
            Image.fromarray((new + .5).clip(0, 255).astype('u1')).save(out)
            return int(b.stem), n, int((mask > 0).sum())
    os.link(os.path.realpath(b), out)


if __name__ == '__main__':
    src, dst = Path(sys.argv[1]), Path(sys.argv[2])
    dst.mkdir(parents=True)
    P = sorted(src.glob('[0-9]*.png'))
    jobs = [(P[i - 1] if i else None, p, P[i + 1] if i + 1 < len(P) else None, dst / p.name) for i, p in enumerate(P)]
    with ThreadPoolExecutor(5) as pool:
        done = [r for r in pool.map(one, jobs) if r]
    print(len(P), '帧，修', len(done), '帧，块', sum(r[1] for r in done), '；每帧最多动', max((r[2] for r in done), default=0), '像素', done)
