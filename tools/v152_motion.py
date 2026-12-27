"""V15.2 人物动作：第 21 镜两人换真人步态，第 4、5、19、22 镜船夫换新的推桨。画面其余部分与原镜相同（沿用 v140_previs）。
用法同 v140_previs：python v152_motion.py <输出目录> <宽> <采样> <镜> <帧号...|--queue>；V152_OFF=1 渲旧动作，用来核对其余画面是否一致。"""
import os, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import bpy                                       # 须先于 mathutils
from mathutils import Vector
import v140_previs as previs

BOATS, WALK = (4, 5, 19, 22), 21


def main():
    n = int(sys.argv[4])
    assert n in (*BOATS, WALK)
    if not os.environ.get('V152_OFF'):
        if n == WALK:
            import v140_robe
            import v152_walk
            previs.v140_gait = v140_robe.gaits = v152_walk
            os.environ['V140_ROBE'] = os.environ.get('V152_ROBE', 'out/v152/robe')
            v152_walk.GLANCE = {False: ((196, 214, 246, 268), -.36)}      # 这一镜换高个侧头，两镜不重样
        else:
            import v152_rower
            v152_rower.use()
            old = previs.setup

            def setup(k, scene):
                updates = old(k, scene)
                if k == 5:                       # 特写里船不动
                    return updates
                if k == 4:
                    import v140_motion as vm
                    way = Vector((previs.AWAY[0], previs.AWAY[1], 0)).normalized()
                    parts, second = [o for o, _ in vm.state['boats']] + [o for o in scene.objects if o.name.startswith('Fuhai ')], .5
                elif k == 19:
                    import math
                    root = scene.objects['V14 far boat']
                    way = Vector((math.cos(root.rotation_euler.z), math.sin(root.rotation_euler.z), 0))
                    parts, second = [root], .5
                else:
                    import math
                    import v140_test as still
                    way = Vector((math.cos(still.HEAD22), math.sin(still.HEAD22), 0))
                    parts, second = [o for o in scene.objects if o.name.startswith(('V14 far boat', 'V14 boat l', 'V14 boat post'))], .5
                print('BOAT', k, [o.name for o in parts], [round(x, 2) for x in way], flush=True)

                def surge(t):                    # 接在整船平移之后：随每桨一冲一缓
                    ahead, bob = v152_rower.surge(t + second)
                    for o in parts:
                        o.location += way * ahead + Vector((0, 0, bob))
                return [*updates, surge]
            previs.setup = setup
    previs.main()


if __name__ == '__main__':
    main()
