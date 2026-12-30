"""V17.8：建筑做旧。套在 v177_fix 外，用法相同；V178_OFF=tile,wood,gold,stone,cornice,window,bronze,bank 可逐项关闭（bank 是第 23 镜的岸草，见 v178_bank）。
尺度按“用了几十年、有人打理”，不是破败：挑檐遮住的地方积灰挂痕，雨淋得到的石面反而干净；琉璃逐片深浅、少数补换；铜件发暗，棱上露亮。
旧化程度没有史料可依，均为艺术处理，**待核**。"""
import os, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import numpy as np

OFF = os.environ.get('V178_OFF', '').split(',')
AGE = float(os.environ.get('V178_AGE', 1))       # 总的旧化程度，0–1
TILE, BRICK = .30, .46                           # 筒瓦、檐口琉璃砖每片长，米（示意）
PX = {4: .015, 6: .050, 20: .050, 18: .006}      # 建筑所在处一个像素合多少米；远处的缝和细点不足一像素会逐帧闪，要放粗、减淡


ROOF = {4: ('Garden.104',), 6: ('Garden.094', 'Garden.095'), 20: ('Garden.071', 'Garden.072', 'Garden.070', 'Garden.020', 'Garden.019', 'Garden.084')}     # 画面里看得见的瓦面


def pieces(o):
    """给每个构件记三个数：随机号、沿自身长向的位置（米）、是不是长条。瓦垄、脊筒、檐口据此分片。"""
    import v141_fanghu as fh
    me = o.data
    if 'Age' in me.attributes:
        return
    n = len(me.vertices)
    v = np.empty(n * 3, 'f')
    me.vertices.foreach_get('co', v)
    M = np.array(o.matrix_world)
    v = v.reshape(-1, 3) @ M[:3, :3].T + M[:3, 3]
    me.calc_loop_triangles()
    f = np.empty(len(me.loop_triangles) * 3, 'i')
    me.loop_triangles.foreach_get('vertices', f)
    lab = fh.loose(v, f.reshape(-1, 3))
    k = lab.max() + 1
    num = np.bincount(lab, minlength=k)[:, None]
    mid = np.stack([np.bincount(lab, v[:, i], k) for i in range(3)], 1) / num
    d = v - mid[lab]
    cov = np.stack([np.bincount(lab, d[:, i] * d[:, j], k) for i in range(3) for j in range(3)], 1).reshape(-1, 3, 3) / num[:, None]
    w, axes = np.linalg.eigh(cov)
    axis = axes[:, :, 2]
    axis *= np.sign(axis @ (1, .31, .13) + 1e-9)[:, None]
    along = (v * axis[lab]).sum(1)
    long = (np.sqrt(w[:, 2]) > .30) & (w[:, 2] > 9 * w[:, 1])
    rand = np.random.default_rng(178).random(k)
    me.attributes.new('Age', 'FLOAT_VECTOR', 'POINT').data.foreach_set('vector', np.stack([rand[lab], along, long[lab]], 1).astype('f').ravel())
    print('AGE', o.name, '构件', k, '长条', int(long.sum()), flush=True)


def skin(mat):
    import v150_real as real
    s = real.Skin(mat)
    s.up = s.split(s.geo.outputs['Normal'])[2]
    return s


def shelter(s, reach, lo=.30, hi=.75):
    """上方有遮挡的程度：朝外偏上的半球里被挑檐、窗楣挡掉多少。1 为雨淋不到。"""
    n = s.node('AmbientOcclusion', samples=8)
    n.inputs['Distance'].default_value = reach
    s.put(n.inputs['Normal'], s.vec('NORMALIZE', s.vec('ADD', s.geo.outputs['Normal'], (0, 0, 1.2))))
    return s.span(n.outputs['AO'], hi, lo)


def cells(s, size, fascia=False):
    """→ 每片两个随机数、片缝遮罩、是不是长条、构件随机号。"""
    a = s.node('Attribute', attribute_name='Age')
    r, v, long = s.split(a.outputs['Vector'])
    if fascia:                                   # 檐口立面和屋面连成一件的：按世界坐标横向分片
        nx, ny, nz = s.split(s.geo.outputs['True Normal'])
        x, y, _ = s.split(s.pos)
        ew = s.math('GREATER_THAN', s.math('ABSOLUTE', nx), s.math('ABSOLUTE', ny))
        flat = s.math('ADD', s.math('MULTIPLY', ew, y), s.math('MULTIPLY', s.math('SUBTRACT', 1., ew), x))
        v = s.math('ADD', s.math('MULTIPLY', long, v), s.math('MULTIPLY', s.math('SUBTRACT', 1., long), flat))
        long = s.math('MAXIMUM', long, s.math('LESS_THAN', s.math('ABSOLUTE', nz), .45))
    q = s.math('DIVIDE', v, size)
    w = s.node('TexWhiteNoise', noise_dimensions='3D')
    s.put(w.inputs['Vector'], s.plane3(s.math('MULTIPLY', r, 917.), s.math('MULTIPLY', s.math('FLOOR', q), long), 0.))
    c = s.split(w.outputs['Color'])
    e = s.math('ABSOLUTE', s.math('SUBTRACT', s.math('FRACT', q), .5))
    return c[0], c[1], s.math('MULTIPLY', s.span(e, .43, .49), long), long, r


def tiles(mat, size=TILE, body=(.30, .19, .12), spread=(.76, 1.34), swap=.94, fascia=False, px=.006, tint=(.86, .90, 1.25), dirt=.42):
    """琉璃：逐片深浅，少数补换过、少数脱釉露胎；瓦沟积灰，顺坡有雨痕。"""
    s = skin(mat)
    far = min(1., max(0., (px - .012) / .038))
    a, b, joint, long, r = cells(s, size * (1 + far), fascia)
    spread = [1.02 + (x - 1.02) * (1 - .25 * far) for x in spread]
    base = s.mix(AGE, s.color, s.mix(1, s.color, tint, 'MULTIPLY'))
    tone = s.math('ADD', spread[0], s.math('MULTIPLY', a, spread[1] - spread[0]))
    c = s.mix(AGE, base, s.mix(1, base, s.plane3(tone, tone, s.math('MULTIPLY', tone, tone)), 'MULTIPLY'))
    new = s.span(b, swap, swap + .01)
    c = s.mix(s.math('MULTIPLY', new, .8 * AGE), c, s.mix(1, base, (1.28, 1.36, 1.30), 'MULTIPLY'))
    bare = s.math('MULTIPLY', s.span(b, .075, .055), s.span(s.noise((9, 9, 9), 5, .65), .42, .52))
    c = s.mix(s.math('MULTIPLY', bare, .85 * AGE * (1 - .7 * far)), c, body)
    dust = s.math('MULTIPLY', s.span(s.noise((1.1, 1.1, 1.1), 6, .66), .40, .66), s.span(s.up, .1, .7, .35, 1))
    c = s.mix(s.math('MULTIPLY', dust, dirt * AGE), c, (.105, .088, .060))
    pit = s.span(s.ao(.13), .80, .30)
    c = s.mix(s.math('MULTIPLY', pit, .80 * AGE), c, (.030, .026, .018))
    c = s.mix(s.math('MULTIPLY', joint, (.75 if fascia else .55) * AGE * (1 - .75 * far)), c, (.040, .032, .020))
    s.color = c
    dull = s.math('MAXIMUM', s.math('MAXIMUM', bare, s.math('MULTIPLY', dust, .8)), s.math('MULTIPLY', pit, .9))
    s.rough(s.math('ADD', s.math('ADD', .20, s.math('MULTIPLY', a, .14)), s.math('MULTIPLY', dull, .48 * AGE)))
    s.bump(s.math('ADD', s.math('MULTIPLY', joint, -.12 if fascia else -1.), s.math('MULTIPLY', s.noise((14, 14, 14), 3), .25)), .010 * AGE * (1 - .9 * far))


def paintwork(mat, px=.006):
    """油漆木作：檐下遮住的地方仍艳，露在外头的褪色起粉，局部剥落见木；每块板深浅略不同。"""
    s = skin(mat)
    a, *_ = cells(s, 1e3)
    far = min(1., max(0., (px - .012) / .038))
    hid = shelter(s, 2.2, .20, .62)
    tone = s.math('ADD', .84, s.math('MULTIPLY', a, .30))
    c = s.mix(AGE, s.color, s.mix(1, s.color, s.plane3(tone, tone, tone), 'MULTIPLY'))
    grey = s.mix(.62, c, (.23, .165, .125))
    fade = s.math('MULTIPLY', s.math('SUBTRACT', 1., s.math('MULTIPLY', hid, .75)), s.span(s.noise((.8, .8, .4), 5, .62), .32, .66, .25, 1))
    c = s.mix(s.math('MULTIPLY', fade, .80 * AGE), c, grey)
    run = s.math('MULTIPLY', s.span(s.noise((7, 7, .45), 6, .66), .52, .70), s.math('SUBTRACT', 1., s.math('ABSOLUTE', s.up)))
    c = s.mix(s.math('MULTIPLY', run, .62 * AGE), c, (.055, .042, .032))
    flake = s.math('MULTIPLY', s.span(s.noise((26, 26, 7), 6, .70), .60, .64), s.span(s.noise((1.7, 1.7, 1.2), 3), .44, .58))
    c = s.mix(s.math('MULTIPLY', flake, .80 * AGE * (1 - far)), c, (.185, .135, .095))
    c = s.mix(s.math('MULTIPLY', s.span(s.ao(.12), .75, .30), .55 * AGE), c, (.022, .018, .014))
    s.color = c
    s.rough(s.math('ADD', .42, s.math('MULTIPLY', s.math('MAXIMUM', fade, flake), .40)))
    s.bump(s.math('MULTIPLY', flake, -1.), .003 * AGE * (1 - far))


def gilding(mat):
    """宝顶鎏金：风雨面发暗，雨痕竖着走，棱线还亮；铜胎不会像球一样光。"""
    s = skin(mat)
    run = s.span(s.noise((5.5, 5.5, .7), 6, .66), .40, .64)
    blot = s.span(s.noise((3.2, 3.2, 3.2), 6, .68), .42, .62)
    old = s.math('MINIMUM', 1., s.math('ADD', s.math('MULTIPLY', run, .55), s.math('MULTIPLY', blot, .50)))
    c = s.mix(1, s.color, (.80, .74, .66), 'MULTIPLY')
    c = s.mix(s.math('MULTIPLY', old, .78 * AGE), c, (.135, .078, .034))
    c = s.mix(s.math('MULTIPLY', s.span(s.ao(.16), .80, .30), .85 * AGE), c, (.030, .024, .014))
    s.color = c
    s.rough(s.math('ADD', .27, s.math('MULTIPLY', old, .34 * AGE)))
    s.bump(s.math('ADD', s.noise((4, 4, 4), 2), s.math('MULTIPLY', s.noise((40, 40, 40), 4), .10)), .020 * AGE)


def masonry(mat):
    """海晏堂石面：先减掉均匀的脏，再按雨水走向重新积。檐下、窗楣下、线脚凹处发黑挂痕，雨淋得到的地方洗得发白。"""
    s = skin(mat)
    for n in list(s.t.nodes):                    # 原来整面乘的一层霉斑，减三成多
        if n.type == 'TEX_IMAGE' and n.image and 'worn_mossy' in n.image.name:
            q = n
            while q.type != 'MIX':
                q = q.outputs[0].links[0].to_node
            q.inputs[0].default_value *= 1 - .35 * AGE
    hid = shelter(s, 1.5)
    side = s.span(s.math('ABSOLUTE', s.up), .80, .35)
    c = s.mix(1, s.color, s.mix(s.math('MULTIPLY', s.math('SUBTRACT', 1., hid), AGE), (1, 1, 1), (1.12, 1.11, 1.09)), 'MULTIPLY')
    drip = s.span(s.noise((4.2, 4.2, .20), 5, .66), .44, .64)
    drip = s.math('MULTIPLY', drip, s.span(s.noise((.55, .55, .8), 4, .6), .36, .62, .22, 1))           # 有的地方挂得重，有的几乎没有
    soot = s.math('MULTIPLY', s.math('MULTIPLY', hid, side), s.math('ADD', .16, s.math('MULTIPLY', drip, .84)))
    c = s.mix(s.math('MULTIPLY', soot, .88 * AGE), c, (.052, .045, .035))
    c = s.mix(.55 * AGE, c, s.rel('concrete_wall_007', .55, 1.6), 'MULTIPLY')                # 石面的细麻点、深浅
    fleck = s.math('MULTIPLY', s.span(s.noise((13, 13, 10), 7, .74), .55, .66), s.span(s.noise((1.5, 1.5, 1.5), 4), .42, .60))
    c = s.mix(s.math('MULTIPLY', fleck, .42 * AGE), c, (.105, .092, .070))                    # 成片的灰黑霉点
    pit = s.span(s.ao(.09), .72, .28)
    c = s.mix(s.math('MULTIPLY', pit, .75 * AGE), c, (.030, .025, .019))
    s.color = c
    s.bump(s.math('SUBTRACT', s.tex('concrete_wall_007', 'disp', .55), s.math('MULTIPLY', fleck, .4)), .0018 * AGE)


def panel(mat):
    """窗间琉璃砖：一块块深浅不同，砖缝积灰，檐下挂痕。"""
    tiles(mat, BRICK, (.30, .25, .18), (.62, 1.12), .955)
    s = skin(mat)
    drip = s.math('MULTIPLY', shelter(s, 1.8), s.span(s.noise((5, 5, .3), 6, .66), .38, .62))
    s.color = s.mix(s.math('MULTIPLY', drip, .60 * AGE), s.color, (.050, .048, .038))


def glass(mat):
    """旧玻璃：各块微微不平，反光有断续；下沿和四角积灰。"""
    s = skin(mat)
    film = s.math('MULTIPLY', s.span(s.ao(.35), .95, .45), s.span(s.noise((3, 3, 3), 5, .6), .30, .62, .35, 1))
    s.color = s.mix(s.math('MULTIPLY', film, .70 * AGE), s.color, (.115, .105, .085))
    s.rough(s.math('ADD', .07, s.math('MULTIPLY', film, .55 * AGE)))
    s.bump(s.noise((.9, .9, .9), 1), .035 * AGE, .8)


def bar(mat):
    """窗格：鎏金早已发暗。"""
    s = skin(mat)
    c = s.mix(1, s.color, (.40, .38, .36), 'MULTIPLY')
    s.color = s.mix(s.math('MULTIPLY', s.span(s.noise((4, 4, 2), 5), .40, .62), .6 * AGE), c, (.060, .046, .030))
    s.rough(.62)


def bronze(mat):
    """兽首：红铜在水边几十年，通体深褐，凹处发黑带一点绿，只有鼻梁、耳尖、角棱磨出亮铜。"""
    s = skin(mat)
    lie = s.node('Attribute', attribute_name='Relief').outputs['Fac']
    n = s.noise((11, 11, 11), 6, .66)
    high = s.span(s.math('ADD', lie, s.math('MULTIPLY', s.math('SUBTRACT', n, .5), .35)), 1.12, 1.42)
    low = s.span(s.math('ADD', lie, s.math('MULTIPLY', s.math('SUBTRACT', n, .5), .30)), 1.0, .50)
    c = s.mix(s.span(s.noise((5, 5, 5), 5, .62), .34, .66), (.050, .028, .018), (.105, .055, .031))
    c = s.mix(low, c, (.026, .024, .018))
    green = s.math('MULTIPLY', s.span(s.noise((8, 8, 3), 6, .7), .56, .68), s.math('SUBTRACT', 1., high))
    c = s.mix(s.math('MULTIPLY', green, .42), c, (.062, .092, .070))
    c = s.mix(s.math('MULTIPLY', high, .70), c, (.40, .225, .120))
    s.color = s.mix(AGE, s.color, c)
    s.put(s.bs.inputs['Metallic'], s.math('SUBTRACT', .92, s.math('MULTIPLY', s.math('MAXIMUM', green, low), .55)))
    s.rough(s.math('SUBTRACT', s.span(n, .3, .7, .46, .62), s.math('MULTIPLY', high, .20)))


def weather(n, scene):
    import bpy
    mat = lambda k: scene.objects[f'Garden.{k:03}'].data.materials[0]
    done = []

    def act(key, work, mats):
        if key not in OFF:
            for m in sorted({m for m in mats if m}, key=lambda m: m.name):
                work(m)
                done.append((key, m.name))
    if n == 18:
        glaze = mat(72)
        for o in scene.objects:
            if o.type == 'MESH' and any(m in (glaze, mat(65), mat(68)) for m in o.data.materials):
                pieces(o)
        act('tile', tiles, [glaze])
        act('wood', paintwork, [mat(65), mat(68)])
        act('gold', gilding, [scene.objects['V14 finial'].data.materials[0]])
    if n in (4, 6):                              # 殿宇黄瓦：做旧在 v170_look.tiled 的位置换掉，这里只记分片
        for o in scene.objects:
            if o.name in ROOF[n]:
                pieces(o)
        done.append(('tile', 'v170'))
    if n == 20:                                  # 与第 18 镜同一组亭子，连同后面的殿。木作不动：灯下褪色的亭柱会发橙，天花也抢眼
        roof = [scene.objects[k] for k in ROOF[20]]
        beast = [o for o in scene.objects if o.name.startswith('V14 ridge beasts')]
        for o in (*roof, *beast):
            pieces(o)
        act('tile', lambda m: tiles(m, px=PX[20]), {o.data.materials[0] for o in (*roof, *beast)})
        act('gold', gilding, {o.data.materials[0] for o in scene.objects if o.name.startswith('V14 finial')})
    if n in (10, 11, 12):
        for k in (57, 53):
            pieces(scene.objects[f'Garden.{k:03}'])
        act('stone', masonry, [m for o in scene.objects if o.type == 'MESH' for m in o.data.materials if m and m.get('family') == 'stone'])
        act('cornice', lambda m: tiles(m, BRICK, (.215, .145, .070), spread=(.44, .96), swap=.955, fascia=True), [mat(57)])
        act('cornice', panel, [mat(53)])
        act('window', glass, [mat(51)])
        act('window', bar, [bpy.data.materials['Carved lattice']])
        act('bronze', bronze, [m for o in scene.objects if o.type == 'MESH' for m in o.data.materials if m and m.get('family') == 'zodiac-bronze'])
    if os.environ.get('V178_SHOW'):              # 只看遮雨遮罩
        for m in {m for o in scene.objects if o.type == 'MESH' for m in o.data.materials if m and m.get('family') == 'stone'}:
            s = skin(m)
            k = shelter(s, float(os.environ['V178_SHOW']), 0, 1)
            e = s.node('Emission')
            s.put(e.inputs[0], s.plane3(k, k, k))
            s.t.links.new(e.outputs[0], next(x for x in s.t.nodes if x.type == 'OUTPUT_MATERIAL').inputs[0])
    print('V178', n, len(done), sorted({k for k, _ in done}), flush=True)


def main():
    n = int(sys.argv[4])
    import v140_previs as previs, v177_fix
    run = previs.main

    def go():                                    # 等各层都装好自己的 setup，再套在最外面
        old = previs.setup

        def setup(k, scene):
            updates = old(k, scene)
            weather(k, scene)
            if k == 23 and 'bank' not in OFF:
                import v178_bank
                updates = [*updates, v178_bank.dress(scene)]
            if k == 18:
                v177_fix.quiet(scene)
            return updates
        previs.setup = setup
        run()
    previs.main = go
    if n in (4, 6) and 'tile' not in OFF:
        import v170_look
        v170_look.tiled = lambda m: tiles(m, px=PX[n], tint=(.60, .65, .95), dirt=.60)
    v177_fix.main()


if __name__ == '__main__':
    main()
