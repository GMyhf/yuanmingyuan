"""V18.1：海晏堂三镜。第 10 镜用万同学 PR #29 第一版的正面远景和石色（提交 e05527e），第 11、12 镜跟上同一套石色和池水。
改动三处：瓦面改回绿釉；没有依据的团花、卷草、高瓶不加；阳光由西北翻到西南（海晏堂左右对称，西北方 36 度高处不会有太阳），与第 11、12 镜同向。
用法同 v180_courtyard.py；V181_OFF=sun,green,match 可逐项关闭。石色、光线、植栽均为艺术处理，**待核**。"""
import os, sys
from importlib.util import spec_from_file_location
from pathlib import Path
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
FIRST = {p.stem: p for p in (HERE / 'v181_shot10').glob('*.py')}


class First:
    """PR #29 第一版的模块与 tools/ 现行版同名；各脚本导入时都会改 sys.path，靠目录顺序不可靠，按名字指定。"""
    @staticmethod
    def find_spec(name, path=None, target=None):
        return spec_from_file_location(name, FIRST[name]) if name in FIRST else None


sys.meta_path.insert(0, First)
import bpy                                       # 须先于 mathutils
import numpy as np
from mathutils import Vector

OFF = os.environ.get('V181_OFF', '').split(',')
AWAY = 'shot10_relief,hy_bird,hy_blue,hy_dew'    # 远景里看不见的小动物一并不加


def sunny(scene):
    sun = next(o for o in scene.objects if o.type == 'LIGHT' and o.data.type == 'SUN')
    sun.rotation_euler = Vector((-.57, -.78, .70)).to_track_quat('Z', 'Y').to_euler()


def green(scene):
    """屋面底色和筒瓦由孔雀蓝改回绿釉，深浅关系不变。"""
    roof = scene.objects['Garden.057'].data
    c = roof.color_attributes['Tint'].data
    v = np.empty(len(c) * 4, 'f')
    c.foreach_get('color', v)
    v = v.reshape(-1, 4)
    blue = np.abs(v[:, :3] - (.042, .136, .154)).max(1) < .002
    v[blue, :3] = .050, .132, .072
    c.foreach_set('color', v.ravel())
    roof.update()
    tile = scene.objects.get('HY10 barrel tiles')
    n = 0
    for m in tile.data.materials if tile else ():
        s = next(k for k in m.node_tree.nodes if k.type == 'BSDF_PRINCIPLED').inputs['Base Color']
        mix = m.node_tree.nodes.new('ShaderNodeMix')
        mix.data_type, mix.blend_type = 'RGBA', 'MULTIPLY'
        mix.inputs[0].default_value = 1
        if m is not scene.objects['Garden.057'].data.materials[0]:
            if s.is_linked:
                m.node_tree.links.new(s.links[0].from_socket, mix.inputs[6])
            else:
                mix.inputs[6].default_value = s.default_value
            mix.inputs[7].default_value = 1.20, .96, .50, 1
            m.node_tree.links.new(mix.outputs[2], s)
            n += 1
    print('V181 绿釉', int(blue.sum()), '筒瓦材质', n, flush=True)


def match(scene):
    import v179_shot10 as west
    west.stone(scene)
    west.pool(scene)
    for o in scene.objects:
        if o.type == 'LIGHT' and o.data.type == 'SUN':
            o.data.color = 1., .845, .68


def main():
    n = int(sys.argv[4])
    if n == 10:
        os.environ['V179_OFF'] = ','.join(filter(None, (os.environ.get('V179_OFF', ''), AWAY)))
    import v180_courtyard, v140_previs as previs
    todo = {10: (('sun', sunny), ('green', green)), 11: (('match', match),), 12: (('match', match),)}.get(n, ())
    run = previs.main

    def go():                                    # 等各层都装好自己的 setup，再套在最外面
        old = previs.setup

        def setup(k, scene):
            updates = old(k, scene)
            for key, act in todo:
                if key not in OFF:
                    act(scene)
            return updates
        previs.setup = setup
        run()
    previs.main = go
    v180_courtyard.main()


if __name__ == '__main__':
    main()
