"""V17.6：第 4、19、22 镜桨真正提出水面、船夫都换宽裤，第 20 镜头一盏灯照亮亭柱，第 21 镜高个背手、两人一前一后。套在 v175_fix 外，用法相同；V176_OFF=oar,lamp,pair 可逐项关闭。
第 4、19、22 镜的褂子按新动作重新解算：python v176_fix.py bake <生.npz>，再 python v176_fix.py iron <生.npz> <熨平.npz>，渲染时 V152_ROWER 指过去。
第 21 镜高个的袍子：V176_BEHIND=0 python v152_robe.py …。背手、抬头看灯、灯光强弱均为艺术处理；桨的提起高度为示意。自检：python tools/v176_fix.py check"""
import math, os, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import numpy as np

OFF = os.environ.get('V176_OFF', '').split(',')
LAMP = dict(power=float(os.environ.get('V176_LAMP', 3000)), color=(1, .36, .10))
FILL = float(os.environ.get('V176_FILL', .40))         # 第 20 镜天光：.62 → .40，暮色沉一点，灯才显
LEAD = 3.4                                       # 第 21 镜矮个在前多少米（原来 .9）
LOOK = ((203, 222, 262, 288), -.30, .34)         # 第 21 镜高个：近处一对灯亮起时侧头、抬头；步态帧、弧度


UP, REST, STOOP, GRIP = (-.075, .06, -.19), .055, (.122, .25, 0), .145      # 提桨时柄端移动、推桨时柄端整体压低（吃水浅些）、屈膝俯身、下手握位


def swell(rower, early=.30, late=.10):
    """每桨一条平缓的提桨曲线：推桨末段就开始压柄，收桨中段最高，入水前缓缓放下。
    先前接在原来的 lift 上，七帧里压下二十多厘米，看着像往下一栽。"""
    t = rower.TIME
    k = np.zeros(len(t))
    for a, push, back, rest, *_ in rower.strokes():
        x = np.clip((t - (a + push - early)) / (early + back + rest + late), 0, 1)
        k += np.sin(math.pi * x) ** 2
    return k


def lift():
    """收桨时桨叶出水。第 5 镜手在画外，柄端压得很低；这几镜看得见手，提得小些，人跟着屈膝俯身，胳膊才够得着。"""
    import v174_fix, v152_rower as rower
    rower.TABLE['lift'], rower.EASE = swell(rower), lambda x: x
    rower.oar, rower.STOOP, rower.GRIP = v174_fix.lifted(rower.oar, UP, REST), STOOP, GRIP
    return rower


def spots(scene):
    """两人起步的位置（越小越靠前）：高个不动，矮个往前挪。"""
    roots = sorted((o for o in scene.objects if o.get('actor_root')), key=lambda o: o.name)
    where = [-22.6 - (LEAD if o.scale.x < .99 else 0) for o in roots]
    print('PAIR', [(o.name, round(o.scale.x, 2), x) for o, x in zip(roots, where)], flush=True)
    return where


def splash(n):
    import v174_fix, v172_fix
    plain = v172_fix.splash
    if n == 22:                                  # 夜里远景，看不见水珠
        return
    far = dict(shot=n, boat='V14 far boat' if n == 19 else 'V14 rower boat', sheet='V172 wake', fat=2.4 if n == 19 else 1.7)
    v172_fix.splash = lambda *a: v174_fix.spill(*a, **far)


def near_side(scene):
    """第 22 镜船往左走，桨原在远侧，被船身挡住：船夫和桨左右镜像，换到靠镜头一侧。"""
    names = ('V14 rower', 'V160 oar')
    keep = ('hull lining', 'shed', 'awning', 'post', 'mooring')
    seen = [o for o in scene.objects if o.type == 'MESH' and o.name.startswith(names) and not any(k in o.name for k in keep)]
    for o in seen:
        o.scale.y *= -1
    print('MIRROR', len(seen), sorted({o.name for o in seen}), flush=True)


def shade(scene):
    """第 20 镜：灯一亮，天花的绿漆比亭柱还抢眼。从灯位向上找到这层漆，压暗、压灰，不动灯。"""
    import bpy
    from mathutils import Vector
    bpy.context.view_layer.update()
    dg, found = bpy.context.evaluated_depsgraph_get(), {}
    balls = [o for o in scene.objects if o.name.startswith('V14 pavilion lantern')]
    for o in balls:
        o.hide_viewport = True
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    for lamp in [o for o in scene.objects if o.name.startswith('V140 lamp')]:
        for a in np.linspace(0, math.tau, 24, endpoint=False):
            for slope in (.6, 1.2, 4.):
                way = Vector((math.cos(a), math.sin(a), slope)).normalized()
                ok, _, _, face, o, _ = scene.ray_cast(dg, lamp.location + way * .45, way, distance=9)
                if ok and o.data.materials:
                    m = o.data.materials[min(o.data.polygons[face].material_index, len(o.data.materials) - 1)] if face < len(o.data.polygons) else o.data.materials[0]
                    found[m.name] = found.get(m.name, 0) + 1
    for o in balls:
        o.hide_viewport = False
    for name in found:
        m = bpy.data.materials[name]
        t = m.node_tree
        bs = next((k for k in t.nodes if k.type == 'BSDF_PRINCIPLED'), None)
        if not bs or m.get('family') not in ('paint', 'glaze', 'wood', 'lacquer', None):
            continue
        into = bs.inputs['Base Color']
        mix = t.nodes.new('ShaderNodeSeparateColor')     # 只压绿：绿比红多出的部分收掉
        if not into.links:
            r, g, b, a = into.default_value
            print('CEILING 纯色', name, m.get('family'), round(r, 3), round(g, 3), round(b, 3), flush=True)
            if g > r * 1.2:
                into.default_value = (r * .8 + .010, r * .8 + .012, r * .8 + .008, a)
            continue
        source = into.links[0].from_socket
        t.links.new(source, mix.inputs[0])
        cap = t.nodes.new('ShaderNodeMath')
        cap.operation = 'MINIMUM'
        lim = t.nodes.new('ShaderNodeMath')
        lim.operation, lim.inputs[1].default_value, lim.inputs[2].default_value = 'MULTIPLY_ADD', 1.05, .012
        t.links.new(mix.outputs[0], lim.inputs[0])
        t.links.new(mix.outputs[1], cap.inputs[0]); t.links.new(lim.outputs[0], cap.inputs[1])
        back = t.nodes.new('ShaderNodeCombineColor')
        t.links.new(mix.outputs[0], back.inputs[0]); t.links.new(cap.outputs[0], back.inputs[1]); t.links.new(mix.outputs[2], back.inputs[2])
        t.links.new(back.outputs[0], into)
        print('CEILING', name, m.get('family'), found[name], flush=True)


def first(work):
    """在本镜原有的 setup 之前先做一件事。"""
    import v140_previs as previs
    old = previs.setup

    def setup(n, scene):
        work(scene)
        return old(n, scene)
    previs.setup = setup


def check():
    rower = lift()
    import v174_fix
    base = rower.use()
    f = np.arange(0, 208, .5)
    z = np.array([v174_fix.tip(base, rower.oar, k)[2] for k in f])
    print('叶尖离水 %.3f–%.3f，出水占比 %.2f' % (z.min(), z.max(), (z > 0).mean()))
    rower.check()


def main():
    n = int(sys.argv[4])
    if n in (4, 19, 22) and 'oar' not in OFF:
        lift()
        splash(n)
    if n == 20 and 'lamp' not in OFF:
        import v140_test as still, v160_summer
        still.SHOTS[20][1].update(lamp_power=LAMP['power'], lamp_color=LAMP['color'])
        name, _, turn = v160_summer.SKY[20]
        v160_summer.SKY[20] = name, FILL, turn
        first(shade)
    if n == 22 and 'oar' not in OFF:
        import v172_fix, v170_look as look
        blade, dress = v172_fix.blade, look.dress
        v172_fix.blade = lambda base, tip: (lambda p: (p[0], -p[1]))(blade(base, tip))

        def mirrored(k, scene):
            near_side(scene)
            return dress(k, scene)
        look.dress = mirrored
    if n == 21:                                  # 这一镜沿用 V15 的暮色，不走后来的晴天
        import v152_motion, v140_previs as previs, v152_walk
        if 'pair' not in OFF:
            v152_walk.BEHIND.add(False)
            run, walkers = previs.main, previs.walkers

            def go():                            # v152_motion 装好步态以后再改
                v152_walk.GLANCE = {False: LOOK}
                previs.walkers = lambda scene: walkers(scene, spots(scene))
                run()
            previs.main = go
        return v152_motion.main()
    import v175_fix
    v175_fix.main()


if __name__ == '__main__':
    a = sys.argv[1:]
    if a == ['check']:
        check()
    elif a[0] == 'bake':
        lift().use().bake(a[1])
    elif a[0] == 'iron':
        lift().iron(a[1], a[2])
    else:
        main()
