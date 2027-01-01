"""海晏堂西面 · 夏庭。可选外层脚本，不覆盖任一旧场景或原脚本。

python tools/v180_courtyard.py out/court 640 16 10 72
python tools/v180_courtyard.py --blend out/court/夏庭.blend
V179_OFF=hy_courses,hy_bronze,hy_collars,hy_clear,hy_depth,hy_herbs,hy_bird,hy_blue,hy_dew
逗号分隔。只列要关掉的项目，原有开关仍有效。
另有 hy_landing,hy_sky,hy_grove,hy_near。导出默认仅保留镜头附近园区，
HY10_LOCAL=0 可保留全部外围模型。用原版队列渲染时远景默认不裁。
"""
from pathlib import Path
import os
import sys
import bpy
sys.path.insert(0,str(Path(__file__).resolve().parent))
import v179_fix
import v180_fix
import v179_haiyan as previous
from yuan_garden import courtyard, masonry, daylight


def depth(scene):
    """主流末端沉入水面 7.5 厘米。沿程九次渐入，只影响入水段。"""
    if 'HY10_nozzles' in scene:
        scene['HY10_depth'] = .075


ACTS = {10: (('hy_courses', masonry.roof_courses),
             ('hy_bronze', masonry.oxide),
             ('hy_collars', masonry.collars),
             ('hy_clear', masonry.clear_outlet),
             ('hy_depth', depth),
             ('hy_herbs', courtyard.planting),
             ('hy_bird', courtyard.bird),
             ('hy_blue', courtyard.damselfly),
             ('hy_dew', courtyard.wet_grain),
             ('hy_sky', daylight.sky),
             ('hy_grove', daylight.grove),
             ('hy_near', daylight.near_only))}


def main():
    n = 10 if sys.argv[1:2] == ['--blend'] else int(sys.argv[4])
    # In particular, shots 11 and 12 must bypass even the older shot10
    # candidate's shared stone and pool changes when using this entry point.
    if n not in ACTS:
        return v180_fix.main()
    if 'all' in previous.candidate.OFF:
        return previous.main()
    if sys.argv[1:2] == ['--blend']:
        os.environ.setdefault('HY10_LOCAL','1')
    # Register *last*. This way the entire V17.9 chain and the independent
    # camera, canopy, masonry and water adjustments have already run.
    original = v179_fix.main

    def dispatch():
        old = v179_fix.ACTS.get(n, ())
        try:
            v179_fix.ACTS[n] = (*old, *ACTS[n])
            return original()
        finally:
            v179_fix.ACTS[n] = old
    v179_fix.main = dispatch
    try:
        return previous.main()
    finally:
        v179_fix.main = original


if __name__ == '__main__':
    main()
