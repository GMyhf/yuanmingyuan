"""V13.18 灰瓦亮点分析（numpy）：
  * 诊断图：A_base（close 材质）与 A_noclose（原材质）在屋面 ROI 内的亮点像素计数；
  * m01–m16（16 spp 移动序列）与 q01–q16（1 spp 运动帧等效）：亮点连通域检测 → 相位相关估屋面全局位移 →
    跨帧最近邻匹配（预测位置 = 上帧质心 + 全局位移）→ 匹配率 / 残差 / 峰值亮度比；
  * 最亮亮点轨迹（m 序列，供细节条带裁切）。
写 out/v1318/analysis.json。
"""
from pathlib import Path
import json, math
import numpy as np
from PIL import Image

R = Path('out/v1318')
ROI = (600, 660, 1420, 1030)   # x0,y0,x1,y1：前景大屋面（16 帧内不越界，见 check）
TH = 205.0                     # 亮点阈值（ROI 内灰度均值）
QRTH = 205.0                   # 1 spp 帧阈值（与 16 spp 同阈值：背景/尾檐假阳性已排除）
AREA_MIN = 4
SEARCH = 6.0                   # 匹配残差上限（px）

def luma(path):
    return np.asarray(Image.open(path).convert('RGB')).astype(np.float32).mean(2)

def blobs(L, roi=ROI, th=TH, amin=AREA_MIN):
    x0, y0, x1, y1 = roi
    sub = L[y0:y1, x0:x1]
    m = sub > th
    lab = np.zeros(m.shape, np.int32); out = []
    H, W = m.shape
    for yy in range(H):
        xs = np.nonzero(m[yy])[0]
        for xx0 in xs:
            xx = int(xx0)
            if lab[yy, xx]: continue
            cid = len(out) + 1; lab[yy, xx] = cid; stack = [(yy, xx)]; pix = []
            while stack:
                cy, cx = stack.pop(); pix.append((cy, cx))
                for ny, nx in ((cy + 1, cx), (cy - 1, cx), (cy, cx + 1), (cy, cx - 1)):
                    if 0 <= ny < H and 0 <= nx < W and m[ny, nx] and not lab[ny, nx]:
                        lab[ny, nx] = cid; stack.append((ny, nx))
            if len(pix) >= amin:
                ys = np.array([p[0] for p in pix]); xs2 = np.array([p[1] for p in pix]); vals = sub[ys, xs2]
                out.append(dict(cx=float(xs2.mean() + x0), cy=float(ys.mean() + y0), area=int(len(pix)), peak=float(vals.max()), mean=float(vals.mean())))
    return out

def shift_est(La, Lb, roi=ROI, margin=30, search=30):
    x0, y0, x1, y1 = roi
    a = La[y0 + margin:y1 - margin, x0 + margin:x1 - margin]
    b = Lb[y0 + margin:y1 - margin, x0 + margin:x1 - margin]
    wy = np.hanning(a.shape[0])[:, None]; wx = np.hanning(a.shape[1])[None, :]
    A = np.fft.fft2((a - a.mean()) * wy * wx); B = np.fft.fft2((b - b.mean()) * wy * wx)
    C = A * np.conj(B); C /= (np.abs(C) + 1e-9)
    c = np.fft.fftshift(np.fft.ifft2(C).real)
    cy, cx = np.array(c.shape) // 2
    win = c[cy - search:cy + search + 1, cx - search:cx + search + 1]
    iy, ix = np.unravel_index(np.argmax(win), win.shape)
    dy, dx = iy - search, ix - search
    return (-int(dx), -int(dy))   # b 相对 a 的内容位移（符号经合成测试校正）

def match(kb, ka, shift, radius=SEARCH):
    cand = []
    for j, b in enumerate(kb):
        px, py = b['cx'] + shift[0], b['cy'] + shift[1]
        for i, a in enumerate(ka):
            d = math.hypot(a['cx'] - px, a['cy'] - py)
            if d <= radius: cand.append((d, j, i))
    cand.sort()
    uj, ui, pairs = set(), set(), []
    for d, j, i in cand:
        if j in uj or i in ui: continue
        uj.add(j); ui.add(i); pairs.append((j, i, d))
    return pairs

def stats(seq, blobs_list, shift_list):
    frames = []
    all_res = []; ratios = []; mfrac = []
    track = None
    for k, (id_, bl) in enumerate(zip(seq, blobs_list)):
        frames.append(dict(id=id_, n=len(bl), area=int(sum(b['area'] for b in bl)), peak=float(max([b['peak'] for b in bl], default=0)), maxArea=int(max([b['area'] for b in bl], default=0))))
    pair_total = 0
    local_res = []
    for k in range(len(seq) - 1):
        kb, ka = blobs_list[k], blobs_list[k + 1]
        pairs = match(kb, ka, shift_list[k])
        pair_total += len(pairs)
        denom = max(len(kb), len(ka), 1)
        mfrac.append(len(pairs) / denom)
        disp = {}
        for j, i, d in pairs:
            all_res.append(d)
            disp[j] = (ka[i]['cx'] - kb[j]['cx'], ka[i]['cy'] - kb[j]['cy'])
            if kb[j]['peak'] > 0: ratios.append(ka[i]['peak'] / kb[j]['peak'])
        # 局部一致性：每个亮点位移与其 80 px 内邻居亮点位移中位数之差（同一屋面的局部光流）
        for j, dv in disp.items():
            nb = [disp[jj] for jj in disp if jj != j and math.hypot(kb[jj]['cx'] - kb[j]['cx'], kb[jj]['cy'] - kb[j]['cy']) <= 80]
            if len(nb) >= 3:
                mx = sorted(v[0] for v in nb)[len(nb) // 2]; my = sorted(v[1] for v in nb)[len(nb) // 2]
                local_res.append(math.hypot(dv[0] - mx, dv[1] - my))
        if track is not None:
            idx = next((i for j, i, d in pairs if j == track['idx']), None)
            if idx is not None:
                # 用全局位移 + 匹配位置重估
                a = ka[idx]
                track['pts'].append([round(a['cx'], 1), round(a['cy'], 1), round(a['peak'], 1), a['area']])
                track['idx'] = idx
            else:
                track = None
    if track is None:
        # 从 m01 最亮亮点开始追踪
        k0 = blobs_list[0]
        j0 = max(range(len(k0)), key=lambda j: k0[j]['peak']) if k0 else None
        if j0 is not None:
            b = k0[j0]; track = dict(idx=j0, pts=[[round(b['cx'], 1), round(b['cy'], 1), round(b['peak'], 1), b['area']]])
            for k in range(len(seq) - 1):
                kb, ka = blobs_list[k], blobs_list[k + 1]
                pairs = match(kb, ka, shift_list[k])
                idx = next((i for j, i, d in pairs if j == track['idx']), None)
                if idx is None: break
                a = ka[idx]; track['pts'].append([round(a['cx'], 1), round(a['cy'], 1), round(a['peak'], 1), a['area']]); track['idx'] = idx
    res = np.array(all_res) if all_res else np.zeros(0)
    rat = np.array(ratios) if ratios else np.zeros(0)
    lres = np.array(local_res) if local_res else np.zeros(0)
    return dict(
        localConsistency=dict(median=round(float(np.median(lres)), 2) if len(lres) else None, p90=round(float(np.percentile(lres, 90)), 2) if len(lres) else None, n=int(len(lres))),
        frames=frames,
        shifts=[[int(s[0]), int(s[1])] for s in shift_list],
        pairs=pair_total, matchFrac=[round(v, 3) for v in mfrac],
        matchFracMean=round(float(np.mean(mfrac)), 3) if mfrac else 0,
        residual=dict(median=round(float(np.median(res)), 2) if len(res) else None, p90=round(float(np.percentile(res, 90)), 2) if len(res) else None, max=round(float(res.max()), 2) if len(res) else None),
        peakRatio=dict(median=round(float(np.median(rat)), 3) if len(rat) else None, p10=round(float(np.percentile(rat, 10)), 3) if len(rat) else None, p90=round(float(np.percentile(rat, 90)), 3) if len(rat) else None),
        track=track,
        nMin=int(min(f['n'] for f in frames)), nMax=int(max(f['n'] for f in frames)), nMean=round(float(np.mean([f['n'] for f in frames])), 1),
    )

def main():
    out = {}
    # 1) 诊断图
    d = {}
    for nm in ('A_base', 'A_noclose', 'A_base_1spp'):
        L = luma(R / 'diag' / f'{nm}.png')
        d[nm] = dict(px205=int((L[660:1030, 600:1420] > 205).sum()), px210=int((L[660:1030, 600:1420] > 210).sum()), px220=int((L[660:1030, 600:1420] > 220).sum()), peak=round(float(L[660:1030, 600:1420].max()), 1))
    out['diag'] = d
    # 2) m 序列（16 spp）
    fm = [R / 'before' / 'frames' / f'm{k:02}.png' for k in range(1, 17)]
    Lm = [luma(p) for p in fm]
    bm = [blobs(L) for L in Lm]
    sm = [shift_est(Lm[k], Lm[k + 1]) for k in range(15)]
    out['motion16'] = stats([f'm{k:02}' for k in range(1, 17)], bm, sm)
    # 3) q 序列（1 spp）
    fq = [R / 'before' / 'frames' / f'q{k:02}.png' for k in range(1, 17)]
    Lq = [luma(p) for p in fq]
    bq = [blobs(L, th=QRTH) for L in Lq]
    # 1 spp 帧的瓦垄纹理周期 ~10–11 px 与帧间位移 (1,10) 同量级，相位相关易锁到相邻周期峰（13,-1 等假峰）；
    # q 与 m 逐帧同机位，直接沿用 16 spp 序列的全局位移（相机路径相同）。
    out['motion1'] = stats([f'q{k:02}' for k in range(1, 17)], bq, sm)
    out['params'] = dict(ROI=ROI, TH=TH, QRTH=QRTH, AREA_MIN=AREA_MIN, SEARCH=SEARCH)
    (R / 'analysis.json').write_text(json.dumps(out, ensure_ascii=False, indent=2) + '\n')
    print('analysis ok', json.dumps({k: {kk: vv for kk, vv in v.items() if kk in ('matchFracMean', 'residual', 'localConsistency', 'peakRatio', 'nMin', 'nMax', 'nMean', 'pairs')} for k, v in out.items() if isinstance(v, dict)}, ensure_ascii=False))

if __name__ == '__main__':
    main()
