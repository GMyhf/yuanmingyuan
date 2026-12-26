"""V16.0 第 16 镜诗卷：原来是电脑宋体，换成行书字形并逐字写出差别，纸上加纤维。诗为本片自拟，不是历史手迹。
字形取自 macOS 系统字体“行楷-繁 细体”，再做：大小、倾侧、行气偏移，笔画局部粗细，一笔墨由浓到枯（飞白），边缘微洇。
在 Mac Studio 运行：uv run --no-project --with pillow --with numpy python tools/v160_verse.py <输出.png>"""
import glob, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

LINES = '春雲初散曉光微 湖上輕舟逐鷺飛 隔岸樓臺深樹裏 半窗山色入簾幃 石泉細響隨風遠 碧水清波帶月歸 坐看庭前花影動 一庭香雪落人衣'.split()
W, H, K = 6000, 3000, 2                          # 版面与旧贴图一致，精度加倍


def field(rng, shape, cell, blur=1.):
    """低频随机场，约 -1…1。"""
    h, w = shape
    small = rng.normal(size=(h // cell + 3, w // cell + 3)).astype('f4')
    im = Image.fromarray(small).resize((w, h), Image.Resampling.BICUBIC)
    return np.asarray(im, 'f4') * blur


def sample(a, y, x):
    """双线性取样。"""
    h, w = a.shape
    y, x = np.clip(y, 0, h - 1.001), np.clip(x, 0, w - 1.001)
    i, j = y.astype(int), x.astype(int)
    p, q = y - i, x - j
    return a[i, j] * (1 - p) * (1 - q) + a[i, j + 1] * (1 - p) * q + a[i + 1, j] * p * (1 - q) + a[i + 1, j + 1] * p * q


def glyph(ch, font, rng, ink):
    """一个字 → (墨量 0…1)。ink 1 为刚蘸墨，0 为将枯。"""
    n = 440
    im = Image.new('L', (n, n))
    ImageDraw.Draw(im).text((n / 2, n / 2), ch, 255, font, anchor='mm')
    soft = np.asarray(im.filter(ImageFilter.GaussianBlur(3.2)), 'f4') / 255
    yy, xx = np.mgrid[:n, :n].astype('f4')
    lean, high = rng.normal(0, .035), rng.normal(1, .035)
    cy, cx = yy - n / 2, xx - n / 2
    u = cx * (1 + rng.normal(0, .03)) + cy * lean + field(rng, (n, n), 110, 6) + field(rng, (n, n), 45, 1.8)
    v = cy * high - cx * rng.normal(.035, .02) + field(rng, (n, n), 110, 6) + field(rng, (n, n), 45, 1.8)          # 横画略向右上
    a = sample(soft, v + n / 2, u + n / 2)
    level = .40 - .10 * (ink - .5) + field(rng, (n, n), 38, .075)                                                   # 笔画局部粗细
    a = np.clip((a - level) / .10 + .5, 0, 1)
    body = np.clip(np.asarray(Image.fromarray((a * 255).astype('u1')).filter(ImageFilter.GaussianBlur(5)), 'f4') / 255, 0, 1)
    dry = np.clip((.42 - ink) / .42, 0, 1)
    if dry > 0:                                  # 飞白：顺着行笔方向（大致右下）的丝状空隙，只在笔画后半和边上
        t = field(rng, (n, n * 3), 3, 1.)[:, :n * 3]
        s = sample(t, yy * .92 + xx * .38, (xx * .92 - yy * .38) * .10 + n)
        where = np.clip(field(rng, (n, n), 70, .8) + (xx + yy) / (2 * n) * 1.1 - .45, 0, 1)
        a = a * (1 - np.clip((s - .35) * 2.2, 0, 1) * where * dry * 1.25).clip(0, 1)
    tone = .90 + .10 * body + field(rng, (n, n), 60, .035) - .10 * dry
    return np.clip(a * tone, 0, 1)


def main():
    rng = np.random.default_rng(1744)
    path = next(p for p in glob.glob('/System/Library/AssetsV2/com_apple_MobileAsset_Font8/*/AssetData/Xingkai.ttc'))
    ink = np.zeros((H, W), 'f4')
    for i, line in enumerate(LINES):
        drift = np.cumsum(rng.normal(0, 3.2, 7)) + rng.normal(0, 5)       # 行气：整行略摆，不用界格
        y = (230 + rng.normal(0, 7)) * K
        for j, ch in enumerate(line):
            many = dict(一=.62, 上=.86, 人=.95, 入=.95, 山=.88, 月=.90, 半=.95, 水=.98).get(ch, 1.05 + .05 * (ch in '響鷺歸隨簾樓臺'))
            size = 160 * K * many * rng.uniform(.93, 1.09)
            font = ImageFont.truetype(path, round(size * .95), index=3)
            left = 1 - ((i * 7 + j) % 9) / 8.5                            # 约九个字蘸一次墨
            g = glyph(ch, font, rng, left)
            n = len(g)
            x0, y0 = round((2530 - i * 254 + drift[j]) * K - n / 2), round(y - n / 2)
            box = ink[y0:y0 + n, x0:x0 + n]
            np.maximum(box, g[:box.shape[0], :box.shape[1]], out=box)
            y += (150 + 14 * (many > 1.08) - 26 * (many < .8) + rng.normal(0, 5)) * K * 1.02
    # 纸：细纤维、微黄斑、帘纹
    fibre = Image.new('L', (W, H), 128)
    d = ImageDraw.Draw(fibre)
    for _ in range(26000):
        x, y, a, l = rng.uniform(0, W), rng.uniform(0, H), rng.uniform(0, np.pi), rng.uniform(14, 70)
        c, b = rng.integers(108, 150), rng.normal(0, .35)
        d.line([(x, y), (x + l / 2 * np.cos(a), y + l / 2 * np.sin(a)), (x + l * np.cos(a + b), y + l * np.sin(a + b))], int(c), int(rng.integers(1, 3)))
    f = (np.asarray(fibre.filter(ImageFilter.GaussianBlur(.8)), 'f4') - 128) / 128
    tone = 1 + .22 * f + field(rng, (H, W), 420, .014) + field(rng, (H, W), 60, .008) + rng.normal(0, .010, (H, W)).astype('f4') + .006 * np.sin(np.arange(W) * 2 * np.pi / 46)
    paper = np.array((237, 216, 176), 'f4')[None, None] * tone[..., None]
    halo = np.asarray(Image.fromarray((ink * 255).astype('u1')).filter(ImageFilter.GaussianBlur(2.6)), 'f4') / 255    # 微洇
    k = np.clip(np.maximum(ink * (1 - .25 * np.clip(f * 4, 0, 1)), halo * .30), 0, 1)[..., None]
    out = paper * (1 - k) + np.array((30, 25, 21), 'f4') * k
    # 朱印：石章，边有残缺
    n = 300
    s = Image.new('L', (n, n))
    d = ImageDraw.Draw(s)
    d.rectangle((14, 14, n - 15, n - 15), outline=255, width=17)
    d.text((n / 2, n / 2 + 2), '園', 255, ImageFont.truetype(path, 226, index=1), anchor='mm')
    a = np.asarray(s.filter(ImageFilter.GaussianBlur(2.4)), 'f4') / 255
    a = np.clip((a - .46 + field(rng, (n, n), 9, .13)) / .16 + .5, 0, 1) * np.clip(.93 + field(rng, (n, n), 24, .16), .3, 1)
    x0, y0 = 760, 2110
    out[y0:y0 + n, x0:x0 + n] = out[y0:y0 + n, x0:x0 + n] * (1 - a[..., None] * .92) + np.array((158, 44, 32), 'f4') * a[..., None] * .92
    Image.fromarray(np.clip(out, 0, 255).astype('u1')).save(sys.argv[1])


if __name__ == '__main__':
    main()
