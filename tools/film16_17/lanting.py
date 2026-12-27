"""第 16 镜案头换成《兰亭序》神龙本（故宫博物院藏，旧题冯承素摹，“兰亭八柱”第三）。

不改本目录原有文件，只在外面覆盖：纸面用墨迹图像，去掉自拟诗、“园”字印和压在字上的笔与笔山，换一方玉镇尺。
原件是手卷，按每毫米实长贴图，卷首“永和九年”入画。展卷、镇尺和书案陈设为示意，不是历史陈列。
图像由使用者自备，不随源码分发：Wikimedia Commons 的 File:LantingXu.jpg（正文）和 File:神龍蘭亭序全.JPG（全卷）。

  python tools/film16_17/lanting.py --main LantingXu.jpg --full 神龍蘭亭序全.JPG       # 备料，要 NumPy、Pillow
  blender -b --factory-startup --disable-autoexec --python-exit-code 1 --python tools/film16_17/lanting.py -- --out out/film16_17/lanting.blend
渲染仍用同目录的 render.py。
"""
import argparse
import json
import math
import random
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.dont_write_bytecode = True
from common import digest, hashes, inputs, verify_sources  # noqa: E402

HIGH = 245.0                      # 画心高（毫米），故宫著录 24.5 厘米
FIRST, AT = 4005, 60.0            # 正文图里“永和九年”一行的横坐标（像素）；它在案上的横坐标（毫米）
JOIN = 24181                      # 全卷图里与正文图右边缘对应的横坐标（像素）
S = 12                            # 贴图每毫米像素


def prepare(opt):
    import numpy as np
    from PIL import Image
    from ink import paper
    Image.MAX_IMAGE_PIXELS = None
    target = inputs(16)
    if target.exists():
        raise FileExistsError(target)
    target.mkdir(parents=True)
    a, b = Image.open(opt.main).convert('RGB'), Image.open(opt.full).convert('RGB')
    k = a.height / HIGH
    b = b.crop((JOIN, 0, min(b.width, JOIN + int(330 * k * b.height / a.height)), b.height))
    b = b.resize((round(b.width * a.height / b.height), a.height), Image.Resampling.LANCZOS)
    lin = lambda im: (np.asarray(im, 'f') / 255) ** 2.2
    a, b = lin(a), lin(b)
    paper_a = np.median(a[:, 600:3900], (0, 1))
    gain = .47 / paper_a.mean()
    warm = np.array((1.06, 1.0, .90))
    strip = np.concatenate((a * gain * warm, b * gain * .82), 1)
    left = FIRST - round((AT - paper.L) * k)
    strip = strip[:, left:left + round(paper.W * k)]
    if strip.shape[1] < round(paper.W * k):
        raise ValueError('图不够长')
    core = Image.fromarray((np.clip(strip, 0, 1) ** (1 / 2.2) * 255 + .5).astype('u1'))
    core = core.resize((paper.W * S, round(HIGH * S)), Image.Resampling.LANCZOS)
    rng = np.random.default_rng(1637)
    h, w = paper.H * S, paper.W * S
    weave = rng.normal(0, 1, (h, w)).astype('f') * .012 + .02 * np.sin(np.arange(w) * math.tau / 7)[None]
    page = np.clip((np.array((.66, .585, .455)) ** (1 / 2.2))[None, None] + weave[..., None], 0, 1)    # 上下镶边
    page = (page * 255 + .5).astype('u1')
    top = (h - core.height) // 2
    page[top:top + core.height] = np.asarray(core)
    for y in (top, top + core.height):               # 镶边与画心的接缝
        page[y - 2:y + 2] = (page[y - 2:y + 2] * .72).astype('u1')
    Image.fromarray(page).save(target / 'ink.png', compress_level=3)
    Image.new('L', (16, 16)).save(target / 'garden.png')
    paper.out, paper.rng, paper.r = target, np.random.default_rng(160024), random.Random(201671)
    paper.laid()
    record = dict(shot=16, main_sha256=digest(opt.main), full_sha256=digest(opt.full), files=hashes(16, target))
    (target / 'manifest.json').write_text(json.dumps(record, indent=2) + '\n', encoding='utf8')
    verify_sources(16, target)
    print('Ready', target)


def build(opt):
    sys.path.insert(0, str(Path(__file__).resolve().parent / 'ink'))
    import build as pack
    import brush
    import desk
    import optics
    import studio
    import validate

    def handscroll():
        p = studio.M('《兰亭序》 · 纸本墨迹', (.55, .45, .30))
        uv, pos = p.attr('UV'), p.attr('Object')
        color = p.tex('ink.png', uv, 'EXTEND')
        color.node.image.colorspace_settings.name = 'sRGB'
        p.tex('garden.png', uv, 'CLIP')               # 只为沿用原来的图像清单，不接入材质
        fiber, h, _ = p.n('SeparateColor', 5, {0: p.tex('fiber.png', p.scale(pos, (12.1, 12.1, 12.1)))}).outputs[:3]
        ink = p.ramp(p.n('RGBToBW', 5, {0: color}).outputs[0], 1, 0, .035, .16)
        tone = p.mix(1, color, p.ramp(fiber, .84, 1.12, .2, .9), 'MULTIPLY', 4)
        normal = p.bump(h, .07, .6, p.bump(p.noise(610, p.scale(pos, (1.15, 2.2, .65)), 4, .53), .06, .5, None, 4), 3)
        return p.apply(Base_Color=tone, Normal=p.bump(ink, .012, .3, normal, 2), Roughness=p.ramp(ink, .74, .58), Sheen_Weight=.05, Specular_IOR_Level=p.ramp(ink, .13, .05))

    def weight():
        """青玉镇尺压在前隔水上，字都让开。"""
        rest = brush.mesh
        jade = {}
        brush.mesh = lambda name, v, f, m, *k, **q: jade.setdefault('m', m) and None or rest(name, v, f, m, *k, **q)
        studio.group('二 · 玉镇尺')
        import bpy
        bpy.data.objects.remove(brush.rest([0, 0, 0], 0, 19.2), do_unlink=True)     # 只借它的玉料
        brush.mesh = rest
        x, y, turn = 113, 34, -.10
        z = max(studio.surface(x + i, y + j) for i in range(-16, 17, 4) for j in range(-88, 89, 8))
        studio.box('镇尺', (x, y, z + 5.6), (19, 168, 11), jade['m'], 2.6, turn)
        studio.box('镇尺 · 起线', (x, y, z + 11.3), (11, 158, 1.4), jade['m'], .7, turn)

    studio.xuan = handscroll
    brush.build = weight
    lens, stop, begin, end, f1, f2, t1, t2 = optics.SHOTS['C']
    optics.SHOTS['C'] = (lens, stop, begin, ((31, -1, 6), *end[1:]), (104, 14, 12), (45, 4, 0), t1, t2)       # 起幅焦点从笔锋改到镇尺边，落幅留住“永”字
    check = validate.check

    def checked(s, *k):
        s['reading'] = '永和九年歲在癸丑'
        return check(s, *k)
    validate.check = checked
    pack.build(16, opt.out.resolve(), False)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    if '--' in sys.argv:
        parser.add_argument('--out', type=Path, required=True)
        build(parser.parse_args(sys.argv[sys.argv.index('--') + 1:]))
    else:
        parser.add_argument('--main', type=Path, required=True)
        parser.add_argument('--full', type=Path, required=True)
        prepare(parser.parse_args())
