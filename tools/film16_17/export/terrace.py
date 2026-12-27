"""Offline packing step. Make the profile offsets join at terrace corners.
Patches only a private staging copy. Copy from the untouched Fanghu source each invocation.
"""

from pathlib import Path
import sys

here = Path(sys.argv[1]).resolve()
js = here / 'src/sites/fuhai/masonry.js'
original = Path(__file__).resolve().parents[3] / 'src/sites/fuhai/masonry.js'
if js.resolve() == original:
    raise ValueError('Expected a private copy')
s = original.read_text(encoding='utf8')
i = s.index('export function terrace(')
j = s.index('  return inner;', i)
sub = s[i:j]
a = sub.index('  for (let i = 0; i < n; i++) {')
sub = (
    sub[:a]
    + """  // Shot 17: adjacent faces must share their exact corner at every height.
  const ring = prof.map(([d,h])=>offsetPoly(pts,d).map(([x,z])=>[x,yBot+h,z]));
"""
    + sub[a:]
)
a = sub.index('      const p0 = [a[0] + nn[0]')
b = sub.index('      const dirY', a)
sub = (
    sub[:a]
    + """      const j = (i + 1) % n;
      const p0=ring[k][i], p1=ring[k][j], p2=ring[k+1][j], p3=ring[k+1][i];
"""
    + sub[b:]
)
a = sub.index('    const p0 = [pts[i]')
b = sub.index('    const aux = [0, 0.3', a)
sub = (
    sub[:a]
    + """    const a = ring.at(-1)[i], b = ring.at(-1)[j], ia=inner[i], ib=inner[j];
"""
    + sub[b:]
)
if sub.count('quadOut(Mb, [a[0], yTop, a[1]], [b[0], yTop, b[1]],') != 1:
    raise ValueError('Terrace shape changed')
sub = sub.replace('quadOut(Mb, [a[0], yTop, a[1]], [b[0], yTop, b[1]],', 'quadOut(Mb, a, b,')
js.write_text(s[:i] + sub + s[j:], encoding='utf8', newline='\n')
