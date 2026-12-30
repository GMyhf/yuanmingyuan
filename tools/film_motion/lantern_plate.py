"""Recover the stationary corridor behind the two foreground actors using only
observations from this shot. Handle light-up and disocclusions separately."""

import numpy as np
from actors import s
from composite import half, line, lookup
from kinetics import keep
from scipy import ndimage as ndi

WINDOW = (770, 128, 1220, 552)

KNOTS = [0, 14, 22, 29, 36, 43, 50, 58, 67, 80, 104, 119]


def fillrow(a, visible, sub=1):
    # The beam ornament is horizontal. Continue along rows only in portions
    # hidden in every frame. No external image or generative fill.
    yy, xx = np.mgrid[: a.shape[0], : a.shape[1]]
    l = np.maximum.accumulate(np.where(visible, xx, -1), 1)
    r = np.minimum.accumulate(np.where(visible, xx, a.shape[1])[:, ::-1], 1)[:, ::-1]
    l = np.maximum(0, l)
    r = np.minimum(a.shape[1] - 1, r)
    v = (xx - l) / np.maximum(1.0, r - l)
    flat = a[yy, l] * (1.0 - v) + a[yy, r] * v
    smooth = ndi.gaussian_filter(flat, (0.66 / sub, 2.0 / sub))
    return np.where(visible, a, smooth).astype("f4")


def build(P, edges, meta):
    x, y, k, j = WINDOW
    yy, xx = np.mgrid[y:j, x:k].astype("f4")

    def read(t, ch):
        q = 1 + int(ch > 0)
        return P.data[ch][t, (y - P.y) // q : (j - P.y) // q, (x - P.x) // q : (k - P.x) // q].astype(
            "f4"
        )

    n = P.nt
    masks = np.empty((n, *xx.shape), "u1")
    for t in range(n):
        dist = np.full_like(xx, -100.0)
        for b in (0, 1):
            l, r = edges[t, b, :, y - P.y : j - P.y]
            a, c = meta[t, b, :2]
            dist = np.maximum(dist, line(xx, yy, l, r, a, c))
        masks[t] = (255 * s(-1.2, -4.0, dist) + 0.5).astype("u1")
    # Windows that never become visible must use a local continuation. The
    # actual lamps are observable in the shot even when the sleeve is in front.
    lamps = ((abs(xx - 1047) < 24) & (abs(yy - 356) < 44)) | ((xx < 868) & (abs(yy - 356) < 40))
    centre = (xx > 1090) & (xx < 1164) & (yy > 246) & (yy < 343)
    ref = np.mean([read(t, 0) for t in range(6)], axis=0)
    high = np.mean([read(t, 0) for t in range(90, 120, 4)], axis=0)
    lamp_permanent = s(60.0, 126.0, ref) * lamps
    emitted = s(85.0, 154.0, high) * centre
    times = np.arange(n, dtype="f4")
    frames_by_channel = []
    for ch in range(3):
        q = 1 if ch == 0 else 2

        def avg(z, ch=ch):
            return z if ch == 0 else half(z)

        count = np.zeros_like(read(0, ch))
        total = np.zeros_like(count)
        for t in range(n):
            weight = avg(masks[t] * (1.0 / 255.0)).astype("f4")
            count += weight
            total += weight * read(t, ch)
        union = fillrow(total / np.maximum(1.0, count), count >= 1.0, q)
        permanent = avg(lamp_permanent)
        early = np.mean([read(t, ch) for t in range(6)], axis=0)
        late = np.mean([read(t, ch) for t in range(90, 120, 4)], axis=0)
        # Observe the same lamp on its unobstructed outer half to obtain its
        # brightness curve. The original burn-up curve drives the fill.
        roiy, roix = slice((276 - y) // q, (295 - y) // q), slice((1130 - x) // q, (1144 - x) // q)
        output = []
        for u in KNOTS:
            sg = 3.4 if 13 < u < 73 else 6.0
            w = np.zeros_like(count)
            accum = np.zeros_like(w)
            curve = np.exp(-0.5 * ((times - u) / sg) ** 2)
            for t in np.flatnonzero(curve > 0.018):
                m = curve[t] * avg(masks[t] * (1.0 / 255.0)).astype("f4")
                w += m
                accum += m * read(t, ch)
            visible = w > 1.4
            sample = accum / np.maximum(0.2, w)
            diff = np.clip(sample - union, -24, 24)
            gain = ndi.gaussian_filter(diff * visible, 8.0 / q) / (
                0.02 + ndi.gaussian_filter(visible.astype("f4"), 8.0 / q)
            )
            from_visible = union + gain
            fresh = fillrow(sample, visible, q)
            out = relaxmap(fresh, from_visible, 0.25 + 0.65 * keep(count * 0.5))
            out = relaxmap(out, sample, s(0.6, 2.5, w))
            if ch == 0:
                factor = (np.mean(read(u, 0)[roiy, roix]) - 16) / (np.mean(late[roiy, roix]) - 16)
                model = 16 + (late - 16) * np.clip(factor, 0.02, 1.1)
            else:
                factor = (np.mean(read(u, 0)[276 - y : 295 - y, 1130 - x : 1144 - x]) - 16) / (
                    np.mean(high[276 - y : 295 - y, 1130 - x : 1144 - x]) - 16
                )
                model = 128 + (late - 128) * np.clip(factor, 0, 1.0)
            out = relaxmap(out, model, avg(emitted))
            out = relaxmap(out, early, permanent)
            output.append(out.astype("f4"))
        frames_by_channel.append(np.asarray(output))
    return frames_by_channel


def relaxmap(a, b, w):
    return a + (b - a) * w


def at(data, t):
    k = np.clip(np.searchsorted(KNOTS, t) - 1, 0, len(KNOTS) - 2)
    u = (t - KNOTS[k]) / (KNOTS[k + 1] - KNOTS[k])
    return [relaxmap(a[k], a[k + 1], u) for a in data]


def ceiling(scene, t, xx, yy, box, source, back):
    # Early in the dolly-free shot the cap covers a floral motif until *after*
    # the lamps are lit. Meter an unobscured section of each ornamental stripe
    # to put the late, unoccluded beam back under the current light.
    p = scene.p
    if not hasattr(scene, "late"):
        scene.late = [np.mean(a[105:119:3], axis=0, dtype="f4") for a in p.data]
    patch = (
        s(876.0, 890.0, xx)
        * s(1035.0, 1016.0, xx)
        * s(191.0, 206.0, yy)
        * s(269.0, 259.0, yy)
        * s(58.0, 39.0, t)
    )
    if patch.max() == 0:
        return back
    x, y, i, j = box
    out = []
    for ch in range(3):
        q = 1 + int(ch > 0)
        frame = source[ch][y // q : j // q, x // q : i // q].astype("f4")
        later = scene.late[ch][y // q : j // q, x // q : i // q]
        pos = xx if not ch else half(xx)
        keep = (pos[0] >= 972.0) & (pos[0] <= 1014.0)
        if np.count_nonzero(keep) < 9:
            return back
        late = later[:, keep]
        now = frame[:, keep]
        m0 = late.mean(1, keepdims=True)
        m1 = now.mean(1, keepdims=True)
        cov = ((late - m0) * (now - m1)).mean(1, keepdims=True)
        var = ((late - m0) ** 2).mean(1, keepdims=True)
        k = np.clip((cov + 1.2) / (var + 2.9), 0.04, 1.42)
        k = ndi.gaussian_filter1d(k, 0.55, axis=0)
        estimate = (later - m0) * k + m1
        estimate = np.clip(
            estimate, np.min(now, axis=1, keepdims=True) - 3.0, np.max(now, axis=1, keepdims=True) + 4.0
        )
        out.append(relaxmap(back[ch], estimate, patch if ch == 0 else half(patch)))
    return out


def resurface(scene, t, box, disp, D, U, src, video):
    if not hasattr(scene, "plates"):
        scene.plates = build(scene.p, scene.edge, scene.meta)
    q = at(scene.plates, t)
    x0, y0, x1, y1 = box
    p = scene.p
    # Only strike the part of the image that can contain high-contrast
    # stationary architecture. Lower robe motion is kept on its own surface.
    x = max(WINDOW[0], p.x + x0)
    k = min(WINDOW[2], p.x + x1)
    y = max(WINDOW[1], p.y + y0)
    j = min(WINDOW[3], p.y + y1)
    on = (x - p.x - x0, y - p.y - y0, k - p.x - x0, j - p.y - y0)

    def get(buf, box, fac=1):
        l, u, r, v = box
        return buf[..., u // fac : v // fac, l // fac : r // fac]

    L = get(D, on)
    dx, dy = get(disp[:2], on)
    Y, X = np.mgrid[y:j, x:k].astype("f4")
    xloc = X - x
    yloc = Y - y
    bbox = (x - WINDOW[0], y - WINDOW[1], k - WINDOW[0], j - WINDOW[1])
    pixbox = (x - p.x, y - p.y, k - p.x, j - p.y)
    local = [get(q[ch], bbox, 1 + int(ch > 0)) for ch in range(3)]
    local = ceiling(scene, t, X, Y, pixbox, src, local)
    actual = get(src[0], pixbox).astype("f4")
    est = local[0].copy()
    # Where an unobstructed background is present, preserve its current light
    # exactly. Recover a soft matte from the brightness of the existing lamps.
    bg = np.maximum(est, actual)
    bulb = ((Y < 393) & (Y > 320) & ((abs(X - 1048) < 27) | (abs(X - 840) < 25))) | (
        (Y < 346) & (Y > 241) & ((abs(X - 1126) < 32) | (abs(X - 832) < 31))
    )
    key = bulb * s(60.0, 127.0, bg)
    dark = ndi.minimum_filter(actual, 5)
    exposure = ndi.gaussian_filter(ndi.minimum_filter(actual, 7), 1.3)
    skin = np.clip(exposure, 17.0, 52.0)
    # Alpha at a luminous boundary is determined by the exposed lamp.
    occ = 1.0 - keep((actual - skin) / np.maximum(2.0, bg - skin))
    mask = s(-1.48, 1.42, L)
    # For visible horizontal beams update confidence from the photographed
    # plate. The head and the neck stay forward of the beam.
    detail = abs(actual - est)
    mask = relaxmap(mask, s(1.9, 10.0, ndi.gaussian_filter(detail, 0.72)), s(6.0, 1.1, abs(L)) * 0.49)
    forehead = (
        s(208.0, 221.0, Y)
        * s(266.0, 253.0, Y)
        * s(874.0, 887.0, X)
        * s(1006.0, 987.0, X)
        * s(56.0, 33.0, t)
    )
    hair = keep((est - actual) / np.maximum(3.5, est - np.clip(dark, 16.0, 24.0)))
    mask = relaxmap(mask, hair, forehead * s(26.0, 39.0, est) * s(-4.0, -1.0, L))
    mask = relaxmap(mask, occ, key)
    # Retain mixed lamp/cloth samples. Hard clipping a bright partially covered
    # pixel produces a second seam when the shoulder exposes more of the bulb.
    mask *= 1.0 - s(193.0, 216.0, actual) * key
    mask = np.clip(mask, 0.0, 1.0)
    # Both maps are in the fixed camera space. Clip the recovered foreground
    # before remultiplication so a sliver of orange cannot leak through a head.
    edge = np.maximum(key, lookup(key, xloc + dx, yloc + dy))
    crown = s(430.0, 368.0, Y)
    patch = (
        np.maximum(crown, edge)
        * s(1.4, 10.0, np.minimum(Y - y, j - 1 - Y))
        * s(1.0, 7.0, np.minimum(X - x, k - 1 - X))
    )
    amt = s(0.02, 0.42, np.maximum(abs(dx), abs(dy))) * patch
    for ch in (0, 1, 2):
        sub = 1 if ch == 0 else 2
        crop = get(video[ch], on, sub)
        obs = get(src[ch], pixbox, sub).astype("f4")
        target = local[ch].copy()

        def pick(z, ch=ch):
            return z if ch == 0 else half(z)

        opa = pick(mask)
        rawbg = relaxmap(target, obs, s(0.12, 0.0, opa))
        if ch == 0:
            rawbg = relaxmap(rawbg, bg, key)
        fx, fy = pick(dx) / sub, pick(dy) / sub
        by, bx = np.mgrid[: crop.shape[0], : crop.shape[1]].astype("f4")
        alpha = lookup(opa, bx + fx, by + fy, 1)
        # Difference-over-background reprojection, with an opacity-guided
        # correction on saturated pixels. Unseen areas use only this shot.
        premul = obs - rawbg * (1.0 - opa)
        if ch == 0:
            premul = np.clip(premul, 12.0 * opa, (48.0 + 46.0 * (1.0 - key)) * opa)
        else:
            premul = np.clip(premul, 92.0 * opa, 169.0 * opa)
        base = 16.0 if ch == 0 else 128.0
        sample = lookup(premul - base * opa, bx + fx, by + fy, 1)
        out = sample + base * alpha + rawbg * (1.0 - alpha)
        # Fully interior points use the original cubically reconstructed
        # colour to avoid loss of texture or any change in lighting.
        confidence = s(0.997, 0.72, alpha)
        if ch == 0:
            confidence = np.maximum(confidence, pick(edge) * s(1.0, 0.93, alpha))
        if ch == 0:
            # static surfaces with no foreground coverage should be identical
            out = np.where((opa < 0.004) & (alpha < 0.004), obs, out)
        crop += pick(amt) * confidence * (out - crop)
