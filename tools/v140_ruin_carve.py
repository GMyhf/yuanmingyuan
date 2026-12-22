"""雕刻大水法遗址石件（万同学 tools/ruins90 的轮廓和风化），摆位与 tools/film9 的完整门面一致。只用 CPU。
python v140_ruin_carve.py <输出目录>   每件一个 .npz：顶点、四边面、背面环、积垢值"""
import sys, time
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
import numpy as np
sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent / 'ruins90'))
import carve, ornament

# 名称、雕刻函数、点距；点距按 1080p 近景需要取，比 film9 略密
PIECES = {'top': (carve.top, .58), 'shoulder': (carve.shoulder, .59), 'shaft': (carve.shaft, .70), 'apron': (ornament.apron, .80),
          'shell': (ornament.shell, .73), 'wing': (ornament.wing, .72), 'fluted': (ornament.fluted, .72), 'remnant': (ornament.remnant, .60)}
SCALE, SHIFT = np.array((1.565, 1.57, 1.80)), np.array((0, 52.92, -6.720))


def lattice(p, scale, seed):
    """三维平滑噪声，约 -1 到 1。"""
    g = np.random.default_rng(seed).uniform(-1, 1, (32, 32, 32)).astype('f4')
    q = p / scale
    i = np.floor(q).astype(int)
    f = q - i
    f = f * f * (3 - 2 * f)
    out = 0
    for c in np.ndindex(2, 2, 2):
        w = np.prod(np.where(np.array(c) == 1, f, 1 - f), axis=-1)
        out = out + w * g[tuple(((i + c) % 32)[..., k] for k in range(3))]
    return out


def resurface(v, q, b, d, seed):
    """侧壁原是正面轮廓直接向后拉伸，锯齿成了横向拉丝。按深度抹平锯齿，加密并补凿面起伏；正面不动。"""
    count = len(b)
    layers = max(n for n in range(1, 30) if len(q) > n * count and q[:len(q) - n * count].max() == len(v) - n * count - 1)
    assert layers >= 8, layers
    start = len(v) - layers * count
    side = q[len(q) - layers * count:].reshape(layers, count, 4)
    flip = side[0, 0].max() < start or side[0, 0, 0] >= start
    ring = side[0, :, 3 if flip else 0]
    assert ring.max() < start
    rings = np.concatenate([v[ring][None], v[start:].reshape(layers, count, 3)]).astype('f8')
    dirt = np.concatenate([d[ring][None], d[start:].reshape(layers, count)])
    depth = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(rings, axis=0), axis=2).mean(1))])
    want = np.unique(np.concatenate([[0, .008, .018, .032], np.arange(.05, depth[-1], .024), [depth[-1]]]))
    freq = np.fft.rfftfreq(count)
    step = np.linalg.norm(np.diff(rings[0], axis=0), axis=1).mean()
    out, shade = [], []
    for z in want[1:]:
        k = min(np.searchsorted(depth, z), layers)
        u = (z - depth[k - 1]) / (depth[k] - depth[k - 1])
        p, c = rings[k - 1] + (rings[k] - rings[k - 1]) * u, dirt[k - 1] + (dirt[k] - dirt[k - 1]) * u
        sigma = np.interp(z, (0, .02, .10, .35), (.002, .008, .022, .032)) / step          # 米换算成点数
        low = np.exp(-2 * (np.pi * freq * sigma) ** 2)
        p = np.fft.irfft(np.fft.rfft(p, axis=0) * low[:, None], count, axis=0)
        c = np.fft.irfft(np.fft.rfft(c) * np.exp(-2 * (np.pi * freq * sigma * 2) ** 2), count)
        t = np.roll(p, -4, 0) - np.roll(p, 4, 0)
        n = np.stack([t[:, 2], np.zeros(count), -t[:, 0]], 1) / np.maximum(np.linalg.norm(t[:, [0, 2]], axis=1), 1e-6)[:, None]
        area = (p[:, 0] * np.roll(p[:, 2], -1) - np.roll(p[:, 0], -1) * p[:, 2]).sum()
        n *= np.sign(area)
        bump = .011 * lattice(p, .23, seed) + .006 * lattice(p, .075, seed + 1) + .0028 * lattice(p, .024, seed + 2)
        bump -= .010 * np.clip(lattice(p, .13, seed + 3) - .35, 0, 1)                      # 少量崩口
        last = z == want[-1]
        out.append(p + n * (0 if last else bump * np.interp(z, (0, .06), (0, 1)))[:, None] if not last else p)
        shade.append(np.clip(c + .16 * lattice(p, .11, seed + 4) + .07 * lattice(p, .03, seed + 5), -.2, 1))
    first = np.arange(start)
    quads, prev = [q[:len(q) - layers * count]], ring
    for i in range(len(out)):
        follow = start + i * count + np.arange(count)
        x = np.column_stack([prev, follow, np.roll(follow, -1), np.roll(prev, -1)])
        quads.append(x[:, ::-1] if flip else x)
        prev = follow
    old = b - (start + (layers - 1) * count)
    return (np.concatenate([v[first], *out]), np.concatenate(quads).astype('i'), (start + (len(out) - 1) * count + old).astype('i'), np.concatenate([d[first], *shade]))


def cut(job):
    out, name, side = job
    start = time.time()
    fn, h = PIECES[name]
    v, q, b, d = fn(side, h)
    v = v * SCALE + SHIFT
    v, q, b, d = resurface(v, q, b, d, 100 + 10 * list(PIECES).index(name) + side)
    assert q.max() == len(v) - 1 and b.max() == len(v) - 1
    assert np.isfinite(v).all() and np.isfinite(d).all()
    np.savez(Path(out) / f'{name}_{side}.npz', v=v.astype('f4'), q=q, b=b, d=d)
    return f'{name} {side} {len(v)} {v.min(0).round(2)} {v.max(0).round(2)} {time.time() - start:.0f}s'


if __name__ == '__main__':
    out = Path(sys.argv[1])
    out.mkdir(parents=True, exist_ok=True)
    with ProcessPoolExecutor(6) as pool:
        for row in pool.map(cut, [(str(out), n, s) for n in PIECES for s in (-1, 1)]):
            print(row, flush=True)
