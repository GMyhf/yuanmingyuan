"""Generate typography, carved seal, fiber laydown, leaf and pigment masks for Cycles."""

import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter
import math
import random

poem = '春雲初散曉光微 湖上輕舟逐鷺飛 隔岸樓臺深樹裏 半窗山色入簾幃 石泉細響隨風遠 碧水清波帶月歸 坐看庭前花影動 一庭香雪落人衣'.split()
# Scale in millimetres. All lettering is set vertically, from right to left.
L, R, D, U = -124, 424, -109, 169
W, H = R - L, U - D
S = 16


def noise(w, h, k, k2=None):
    if not k2:
        k2 = k
    g = rng.normal(0, 1, (max(2, round(h / k2)), max(2, round(w / k)))).astype('f')
    return np.asarray(Image.fromarray(g).resize((w, h), Image.Resampling.BICUBIC))


def u8(a):
    return np.clip(a * 255 + 0.5, 0, 255).astype(np.uint8)


def dilate(a, s=3):
    return np.asarray(Image.fromarray(u8(a)).filter(ImageFilter.MaxFilter(s)), dtype='f') / 255


def blurred(a, b):
    return np.asarray(Image.fromarray(u8(a)).filter(ImageFilter.GaussianBlur(b)), dtype='f') / 255


def make_stamp():
    # Single negative garden mark, cut into a roughly square seal. Not an imperial device.
    m = Image.new('L', (560, 560))
    d = ImageDraw.Draw(m)
    d.rounded_rectangle((28, 28, 532, 532), radius=15, fill=255)
    d.rounded_rectangle((60, 58, 501, 503), radius=35, outline=0, width=24)

    def engrave(pts, width=22):
        d.line(pts, fill=0, width=width, joint='curve')
        for x, y in [pts[0], pts[-1]]:
            k = width * 0.48
            d.ellipse((x - k, y - k, x + k, y + k), fill=0)

    # Outer enclosure, the earth and mouth, lower garment strokes.
    engrave([(159, 120), (402, 120)], 18)
    engrave([(279, 99), (279, 171)], 23)
    engrave([(123, 171), (438, 171)], 21)
    d.rounded_rectangle((154, 203, 408, 285), radius=16, outline=0, width=22)
    engrave([(262, 282), (227, 318), (178, 349), (142, 359), (118, 359)], 23)
    engrave([(211, 336), (211, 434), (218, 441), (264, 420), (299, 396)], 25)
    engrave([(282, 306), (312, 356), (351, 396), (402, 427), (445, 439)], 24)
    engrave([(346, 369), (417, 313)], 22)
    engrave([(143, 390), (126, 435)], 16)
    return m


def roughen(a, seal=False):
    h, w = a.shape
    y, x = np.mgrid[:h, :w].astype('f')
    xy = []
    for t in (x, y):
        b = (
            t
            + 0.7 * noise(w, h, 2)
            + 0.65 * noise(w, h, 5)
            + 1.35 * noise(w, h, 19)
            + 1.9 * noise(w, h, 68)
            + 0.48 * noise(w, h, 1)
        )
        xy.append(np.clip(b, 0, t.max() - 0.01))
    x, y = xy
    i, j = x.astype('i'), y.astype('i')
    tx, ty = x - i, y - j
    a = (
        (a[j, i] * (1 - tx) + a[j, i + 1] * tx) * (1 - ty)
        + (a[j + 1, i] * (1 - tx) + a[j + 1, i + 1] * tx) * ty
    ).astype('f')
    dust = noise(w, h, 1)
    pore = noise(w, h, 3.5)
    patch = noise(w, h, 34)
    if seal:
        pits = np.clip(0.69 * dust + 0.61 * pore + 0.32 * patch + 0.2 * noise(w, h, 8) - 1.0, 0, 1)
        chips = np.clip(0.55 * patch + 0.43 * noise(w, h, 8) + 0.34 * pore + 0.13 * dust - 1.33, 0, 1) * 2.7
        return np.clip(
            blurred(a, 0.41) * (0.948 + 0.045 * pore + 0.022 * patch - 0.6 * pits - 0.72 * chips), 0, 1
        )
    # Density falls as the hairs split; a faint capillary fringe follows each stroke.
    dry = noise(w, h, 1.28, 16) * 0.74 + noise(w, h, 1, 6) * 0.35
    shade = noise(w, h, 7, 24) * 0.40 + 0.50 * patch + 0.28 * noise(w, h, 83)
    skip = np.maximum(0, dry + 0.6 * shade + 0.3 * pore - 1.47) * np.clip(0.26 + 0.4 * shade, 0.07, 0.62)
    body = np.clip(0.975 - 0.028 * shade + 0.014 * pore + 0.010 * dust - 0.23 * skip, 0.51, 1)
    bleed = blurred(a, 2.5) * np.clip(0.51 + 0.21 * pore + 0.07 * dust, 0.0, 1.0)
    return np.maximum(bleed, blurred(a, 0.55) * body)


def lettering(fontname, index=0):
    font = ImageFont.truetype(str(fontname), int(S * 30), index=index)
    blank = bytes(font.getmask('\uffff'))
    ink = Image.new('L', (W * S, H * S))
    for col, line in enumerate(poem[::-1]):
        for row, ch in enumerate(line):
            if bytes(font.getmask(ch)) == blank:
                raise ValueError('missing ' + ch)
            # Each impression shares the same em size. The centreline breathes slightly.
            g = Image.new('L', (608, 608))
            d = ImageDraw.Draw(g)
            d.text((304, 304), ch, font=font, anchor='mm', fill=255)
            bb = g.getbbox()
            if not bb:
                raise ValueError(ch)
            c = g.crop(bb)
            g = Image.new('L', g.size)
            g.paste(c, ((608 - c.width) // 2, (608 - c.height) // 2))
            g = g.rotate(r.uniform(-2.55, 2.55), resample=Image.Resampling.BICUBIC)
            a = np.asarray(g, dtype='f') / 255
            a = dilate(a, 3)
            mark = Image.fromarray(u8(roughen(a)))
            x = S * (col * 47 + 0.63 * math.sin(2 * col + 0.72 * row) + r.uniform(-0.43, 0.43) - L)
            y = S * (U - (4 - row) * 30 + 0.45 * math.cos(col * 2.17) + r.uniform(-0.27, 0.27))
            xy = (round(x - 304), round(y - 304))
            ink.paste(255, (xy[0], xy[1], xy[0] + 608, xy[1] + 608), mark)
    ink.save(out / 'ink.png', compress_level=3)
    a = roughen(np.asarray(make_stamp(), dtype='f') / 255, True)
    stamp = Image.fromarray(u8(a)).rotate(-2.1, resample=Image.Resampling.BICUBIC)
    stamp.save(out / 'garden.png')
    print('lettering', ink.size, fontname, flush=True)


def laid():
    n = 2048

    # A sparse field of long fibers crossing and interlocking over rag pulp.
    def fibers(count, low, high):
        im = Image.new('L', (n, n), 128)
        d = ImageDraw.Draw(im)
        for j in range(count):
            x, y = r.uniform(-75, n + 75), r.uniform(-75, n + 75)
            w = r.uniform(low, high)
            ang = r.random() * math.tau
            pts = [(x, y)]
            for k in range(5):
                ang += r.uniform(-0.35, 0.35)
                x += math.cos(ang) * w * 0.2
                y += math.sin(ang) * w * 0.2
                pts.append((x, y))
            d.line(pts, fill=r.randint(6, 245), width=r.choice([1, 1, 1, 1, 2]))
        return (np.asarray(im, dtype='f') - 128) / 128

    f = fibers(148000, 5, 30)
    b = fibers(15500, 19, 107)
    pulp = (
        noise(n, n, 1) * 0.48
        + noise(n, n, 3) * 0.5
        + noise(n, n, 8) * 0.32
        + noise(n, n, 14, 3) * 0.25
        + noise(n, n, 45) * 0.21
    )
    h = 0.5 + 0.095 * pulp + 0.226 * f + 0.27 * b
    tone = 0.56 + 0.067 * pulp + 0.134 * f + 0.21 * b + 0.026 * noise(n, n, 120) + 0.029 * noise(n, n, 90, 5)
    tone += 0.018 * np.cos(np.arange(n)[:, None] * math.tau / 18.2 + 0.12 * noise(n, n, 66))
    a = Image.new('L', (n, n))
    d = ImageDraw.Draw(a)
    for i in range(1350):
        x, y = r.random() * n, r.random() * n
        rad = 1 + min(14, r.expovariate(0.46))
        q = r.uniform(0.23, 1.26)
        ang = r.random() * 6.28
        pts = []
        for j in range(7):
            phi = j * math.tau / 7
            u, v = (
                math.cos(phi) * rad * r.uniform(0.44, 1.38),
                q * math.sin(phi) * rad * r.uniform(0.61, 1.26),
            )
            pts.append((x + u * math.cos(ang) - v * math.sin(ang), y + u * math.sin(ang) + v * math.cos(ang)))
        d.polygon(pts, fill=r.randint(126, 255))
    Image.fromarray(np.stack((u8(tone), u8(h), np.asarray(a)), axis=-1)).save(
        out / 'fiber.png', compress_level=2
    )
    print('paper', flush=True)


def generate(folder, font, index=0):
    global out, rng, r
    out = folder
    rng = np.random.default_rng(160024)
    r = random.Random(201671)
    lettering(font, index)
    laid()
