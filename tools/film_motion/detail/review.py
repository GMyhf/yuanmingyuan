"""Inspection copy. Compare decoded plates with the same frame, magnification and crop."""

from functools import lru_cache
from studio import W, H, Filter, Image, np
from PIL import ImageDraw
from media import length, frames, encode
from compare import ORDER, START, NAMES, PW, PH, SIZE0, TOP, caption, FONTS, rgb420

LEAD = {
    13: "看衣褶怎样从腰带散开，脚跟离地时再看脚下的阴影。",
    21: "从灯心看到灯罩边缘，再看两人肩头的暖光。",
    4: "看船夫转头时耳廓的亮边，再看船篷的下沿。",
    19: "看帽檐下的侧脸，还有手臂弯曲时肘部的挤褶。",
    22: "看船灯的光心，以及水中倒影怎样随波纹散开。",
}
COUNT = sum(length(n) - START[n] for n in ORDER)
assert COUNT == 660
BG = "#111918"
IVORY = "#f2efde"
BRASS = "#e6c48d"
ASH = "#afbab1"
ENGLISH = {
    13: "Watch the folds at the sash and the contact shadow under each heel.",
    21: "Watch the lantern edges, tassels and reflected light on the shoulders.",
    4: "Look at the rim on the ear and the lower binding of the canopy.",
    19: "Watch the profile under the cap and the sleeve at the elbow.",
    22: "Compare the boat light with its reflection on the ripples.",
}


def roi(n, t):
    cx, cy, h = {
        13: (941.0, 418.0, 322.0),
        21: (1041.0, 369.0, 690.0),
        4: (1177.0 + 0.705 * t, 452.0, 391.0),
        19: (446.0 + 1.46 * t, 638.0, 246.0),
        22: (1029.0 - 0.985 * t, 424.0, 362.0),
    }[n]
    w = h * PW / PH
    return (cx - w * 0.5, cy - h * 0.5, cx + w * 0.5, cy + h * 0.5)


@lru_cache(1)
def card(n):
    plate = Image.new("RGB", SIZE0, BG)
    draw = ImageDraw.Draw(plate)
    draw.rectangle((0, TOP, 1919, TOP + PH - 1), fill="#0b1110")
    draw.rectangle((41, 31, 44, 62), fill=BRASS)
    caption(draw, 65, 46, f"{n:02d}", 28, BRASS, bold=True)
    caption(draw, 126, 46, NAMES[n] if FONTS else "SHOT", 30, IVORY, bold=True)
    caption(draw, 478, 46, "PR #19   动作版" if FONTS else "PR #19   MOTION", 30, ASH, "center")
    caption(
        draw,
        1442,
        46,
        "材质与光影   精修版" if FONTS else "MATERIALS & LIGHT",
        30,
        BRASS,
        "center",
        True,
    )
    caption(draw, 1877, 46, "同帧对照" if FONTS else "IN SYNC", 24, ASH, "right")
    for i in range(5):
        x = 844 + 49 * i
        draw.rectangle((x, 45, x + 34, 48), fill=BRASS if i == ORDER.index(n) else "#394640")
    caption(draw, 43, 934, LEAD[n] if FONTS else ENGLISH[n], 26, IVORY)
    caption(
        draw,
        1878,
        934,
        "等比放大     /     原速     /     24 fps"
        if FONTS
        else "CROP     /     1x     /     24 fps",
        23,
        ASH,
        "right",
    )
    return rgb420(plate)


def panels(n, t, a, b):
    box = roi(n, t)
    if min(box) < 0 or box[2] > W or box[3] > H:
        raise ValueError(box)
    out = tuple(k.copy() for k in card(n))
    for ch, sub in enumerate((1, 2, 2)):
        for track, x in ((a, 0), (b, SIZE0[0] - PW)):
            sl = tuple(v / sub for v in box)
            img = Image.fromarray(track[ch]).resize(
                (PW // sub, PH // sub), Filter.BICUBIC if ch else Filter.LANCZOS, box=sl
            )
            out[ch][TOP // sub : (TOP + PH) // sub, x // sub : (x + PW) // sub] = np.asarray(img)
    return out


def sequence(motion, shots):
    for n in ORDER:
        t0 = START[n]
        count = length(n) - t0
        print("Compare", n, count, flush=True)
        a = frames(motion / f"{n:02d}.mp4", t0, count)
        b = frames(shots / f"{n:02d}.mp4", t0, count)
        for t, (left, right) in enumerate(zip(a, b, strict=True), t0):
            yield panels(n, t, left, right)


def comparison(motion, shots, path):
    encode(path, sequence(motion, shots), COUNT, size=SIZE0, crf=15.0)
