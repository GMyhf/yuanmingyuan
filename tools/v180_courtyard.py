"""Optional shot 10 details on top of V18.0.

python tools/v180_courtyard.py out/hy-test 640 16 10 72
python tools/v180_courtyard.py --blend out/hy/hall.blend
V179_OFF disables individual steps. HY10_ON=relief,vase opts in to studies.
"""
import os
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
import bpy  # register mathutils before importing the geometry helpers
import v179_fix
import v180_fix
import v179_shot10 as facade
import v179_haiyan as water
from haiyan_tiles import roof_courses


ACTS = {10: (
    ('shot10_joinery', facade.joinery),
    ('hy_courses', roof_courses),
    ('hy_landing', water.landing),
    ('hy_depth', water.depth),
    ('hy_clear', water.clear_outlet),
    ('hy_near', facade.near_only),
)}
STUDIES = {'relief': facade.relief, 'vase': facade.vase}


def steps(enabled, off):
    """V179_OFF always wins, including when reviewing optional ornaments."""
    extra = [('shot10_' + k, fn) for k, fn in STUDIES.items() if k in enabled]
    for key, fn in (*ACTS[10], *extra):
        if key in off or (key == 'hy_courses' and 'shot10_roof' in off):
            continue
        if key == 'hy_depth' and 'hy_landing' in off:
            continue
        yield key, fn


def main():
    export = sys.argv[1:2] == ['--blend']
    if not export and sys.argv[1:2] == ['bake']:
        return v180_fix.bake(sys.argv[2])
    if not export and int(sys.argv[4]) != 10:
        return v180_fix.main()

    import v140_previs as p
    off = set(v179_fix.OFF)
    enabled = set(os.getenv('HY10_ON', '').split(','))
    edits = tuple(steps(enabled, off))
    cpu = os.getenv('SHOT10_CPU')
    if export:
        from haiyan_blend import options, build
        args = options(sys.argv[2:])
        os.environ.setdefault('HY10_LOCAL', '1')
        sys.argv = [sys.argv[0], str(args.file.parent), '1920', '16', '10', '72']
        p.main = lambda: build(p, args, 'hy_landing' not in off)
    elif cpu:
        p.main = lambda: facade.cpu_preview(p, int(cpu), 10)
    if sys.platform == 'win32':
        import v140_rower
        v140_rower.ASSET = str(Path(v140_rower.ASSET).resolve())
    film9 = str(Path(__file__).resolve().parent / 'film9')
    if enabled.intersection(STUDIES) and film9 not in sys.path:
        sys.path.append(film9)
    # Run the stock chain unchanged. Register only the extra shot 10 steps.
    old = v179_fix.ACTS
    v179_fix.ACTS = {**old, 10: (*old.get(10, ()), *edits)}
    try:
        return v180_fix.main()
    finally:
        v179_fix.ACTS = old


if __name__ == '__main__':
    main()
