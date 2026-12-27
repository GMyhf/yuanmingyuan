"""Replace only the triangles of two balustrades and seven stairs.
Match by matrix-transformed vertex triples; reject changes elsewhere."""

from pathlib import Path
import numpy as np
import hashlib
import sys

g = Path(sys.argv[1]).resolve()
dest = Path(sys.argv[2]).resolve()


def read(kind):
    p = np.fromfile(g / f'raw/stones-{kind}.xyz', dtype='<f4').reshape(-1, 3)
    f = np.fromfile(g / f'raw/stones-{kind}.tri', dtype='<i4').reshape(-1, 3)
    a, b, c = p[f].transpose(1, 0, 2)
    ok = np.sum(np.cross(b - a, c - a) ** 2, axis=1) > 1.0e-18
    f = f[ok]
    used = np.zeros(len(p), bool)
    used[f] = True
    return p[used], (np.cumsum(used, dtype='i') - 1)[f]


def keys(p, f):
    return np.round(p[f].reshape(-1, 9) * 10000).astype('i').view('V36').ravel()


with np.load(dest / 'architecture.npz') as z:
    import json

    records = json.loads((dest / 'site.json').read_text(encoding='utf8'))['records']
    [key] = [row['ref'] for row in records if row['group'] == 'masonry' and row['key'] == 'marble']
    p = z[key + 'p']
    f = z[key + 'f']
a, b = read('simple')
print('old bounding boxes', a.min(0), a.max(0))
src = keys(p, f)
query = keys(a, b)
index = np.where(np.isin(src, query))[0]
print('matched', len(index), len(query))
if len(index) != 30604 or not np.array_equal(np.sort(src[index]), np.sort(query)):
    raise ValueError('Stonework does not fit the source mesh')
p, f = read('fine')
print('new', len(p), len(f), p.min(0), p.max(0))
if (
    len(f) != 855088
    or np.max(np.abs(p.min(0) - a.min(0))) >= 0.22
    or np.max(np.abs(p.max(0) - a.max(0))) >= 0.22
):
    raise ValueError('Unexpected stair count or placement')
filename = dest / 'stonework.npz'
if filename.exists():
    raise FileExistsError(filename)
np.savez_compressed(filename, p=p, f=f, replace=index.astype('i'))
print('snapshot', filename.stat().st_size, hashlib.sha256(filename.read_bytes()).hexdigest())
