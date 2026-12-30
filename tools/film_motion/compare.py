"""Side-by-side review of decoded clips at identical speed, scale and crop."""

from functools import lru_cache
from pathlib import Path

import numpy as np
from composite import half
from media import SHOTS, encode, frames, length
from PIL import Image, ImageDraw, ImageFont
from PIL.Image import Resampling as A

ORDER = (13, 21, 4, 19, 22)
# The full shot 4 includes the dissolve. In the comparison jump to the clear view.
START = {n: 48 if n == 4 else 0 for n in ORDER}
NAMES = {13: "穿廊", 21: "长廊掌灯", 4: "清晨离岸", 19: "湖上行船", 22: "夜渡"}
ENGLISH = {
    13: "Look for the pause between one glance and the answering nod.",
    21: "The left attendant looks up at the lights first.",
    4: "Watch the knees before the push and the shoulders on recovery.",
    19: "Check the grip as the boatman leans into the oar.",
    22: "Watch the gap below the canopy, then the reflection.",
}
PW, PH = 956, 800
SIZE0 = (1920, 976)
TOP = 92
NOTES = {
    13: "留意两个人错开的侧头、点头和衣袖的摆动。",
    21: "灯亮时，左边的人先抬头，右边的人稍后回应。",
    4: "看推桨前的屈膝，以及收桨时肩背怎样回正。",
    19: "留意身体往前送的时候，手怎样跟着桨柄走。",
    22: "看俯身时帽沿与船篷之间的空隙，再看水里的倒影。",
}
ACC = "#e0be86"
CREAM = "#f2efdf"
QUIET = "#a9b6ac"


def rgb420(pic):
    r, g, b = np.asarray(pic, dtype="f4").transpose(2, 0, 1)
    y = 0.2126 * r + 0.7152 * g + 0.0722 * b
    u = (b - y) / 1.8556
    v = (r - y) / 1.5748

    def quant(a):
        return np.clip(a + 0.5, 0, 255).astype("u1")

    return (
        quant(16 + y * 219 / 255),
        quant(128 + half(u) * 224 / 255),
        quant(128 + half(v) * 224 / 255),
    )


def cjk():
    for regular, bold in (
        ("C:/Windows/Fonts/msyh.ttc", "C:/Windows/Fonts/msyhbd.ttc"),
        ("/System/Library/Fonts/PingFang.ttc", None),
        (
            "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc",
            "/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc",
        ),
    ):
        if Path(regular).is_file():
            return regular, bold if bold and Path(bold).is_file() else regular
    return None


FONTS = cjk()


def caption(d, x, y, txt, point, ink, align="left", bold=False):
    f = ImageFont.truetype(FONTS[int(bold)], point) if FONTS else ImageFont.load_default(size=point)
    l, a, r, b = d.textbbox((0, 0), txt, font=f)
    u = {"left": 0.0, "center": 0.5, "right": 1.0}[align]
    d.text((round(x - l - u * (r - l)), round(y - (b + a) * 0.5)), txt, font=f, fill=ink)


@lru_cache(1)
def matte(n, version):
    canvas = Image.new("RGB", SIZE0, "#101716")
    d = ImageDraw.Draw(canvas)
    d.rectangle((0, TOP, 1919, TOP + PH - 1), fill="#080e0e")
    d.rectangle((42, 29, 45, 62), fill=ACC)
    caption(d, 67, 45, f"{n:02d}", 28, ACC, "left", True)
    caption(d, 130, 45, NAMES[n] if FONTS else "SHOT", 30, CREAM, "left", True)
    caption(d, PW / 2, 45, version + ("  原动作" if FONTS else "  Original"), 31, "#d4dad4", "center")
    caption(d, 1920 - PW / 2, 45, "动作调整后" if FONTS else "Revised", 32, ACC, "center", True)
    caption(d, 1877, 45, f"{ORDER.index(n) + 1:02d}   /   05", 24, QUIET, "right")
    caption(d, 43, 933, NOTES[n] if FONTS else ENGLISH[n], 27, CREAM, "left")
    caption(
        d,
        1877,
        933,
        "局部放大    /    原速播放    /    24 fps" if FONTS else "CROP    /    1x    /    24 fps",
        24,
        QUIET,
        "right",
    )
    for i in range(5):
        left = 841 + i * 50
        d.rectangle((left, 44, left + 37, 47), fill=ACC if i == ORDER.index(n) else "#414a46")
    return rgb420(canvas)


def roi(n, t):
    cx, cy, h = {
        13: (937.5, 429.0, 300.0),
        21: (1002.5, 438.0, 558.0),
        4: (1100.0 + 0.70 * t, 445.5, 351.0),
        19: (410.0 + 1.472 * t, 632.0, 217.0),
        22: (1126.0 - 0.996 * t, 431.0, 306.0),
    }[n]
    w = h * PW / PH
    return (cx - w * 0.5, cy - h * 0.5, cx + w * 0.5, cy + h * 0.5)


def panels(n, t, version, src, dst):
    box = roi(n, t)
    out = tuple(c.copy() for c in matte(n, version))
    for ch, sub in enumerate((1, 2, 2)):
        region = tuple(u / sub for u in box)
        for old, offset in ((src, 0), (dst, 1920 - PW)):
            sample = Image.fromarray(old[ch])
            new = sample.resize((PW // sub, PH // sub), A.LANCZOS if not ch else A.BICUBIC, box=region)
            out[ch][TOP // sub : (TOP + PH) // sub, offset // sub : (offset + PW) // sub] = np.asarray(
                new
            )
    return out


def comparison(source, out, version, path):
    def sequence():
        for n in ORDER:
            start = START[n]
            count = length(n) - start
            print(f"  Compare {n:02d}", flush=True)
            original = frames(source, SHOTS[n][0] + start, count)
            changed = frames(out / f"{n:02d}.mp4", start, count)
            for t, (old, new) in enumerate(zip(original, changed, strict=True), start):
                yield panels(n, t, version, old, new)

    total = sum(length(n) - START[n] for n in ORDER)
    encode(path, sequence(), total, size=SIZE0, crf=17)
