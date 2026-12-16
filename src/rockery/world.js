import { bankHabitat } from '../world/bankHabitat.js';
// 叠石的全园布置：沿岸线的青石驳岸与湖岸点石、土山上的黄石石面/山洞/蹬道、峰石林、景区推送的孤赏石挂点。
// 归属：rockery。只读 heightfield / layout / shots；避让 engine.footprints 中别人的占地，并登记自己的占地。
import * as HF from '../world/heightfield.js';
import * as L from '../world/layout.js';
import { SHOTS } from '../world/shots.js';
import { revetment, shoreCluster, taihuGroup, yellowBand, steps, yellowPile } from './compose.js';

const { heightAt, waterSDF } = HF;
const MY_TAGS = ['rock', 'revetment', 'rockery'];

/** 到能大致看见 p 的最近镜头的距离（athenaion boulders.js 同款） */
export function camDist(x, y, z, shots = SHOTS) {
  let best = Infinity;
  for (const s of shots) {
    const dx = x - s.pos[0], dy = y - s.pos[1], dz = z - s.pos[2];
    const fx = s.target[0] - s.pos[0], fy = s.target[1] - s.pos[1], fz = s.target[2] - s.pos[2];
    const d = Math.hypot(dx, dy, dz);
    const cos = (dx * fx + dy * fy + dz * fz) / (d * Math.hypot(fx, fy, fz) + 1e-6);
    if (cos < 0.6 && d > 30) continue;
    if (d < best) best = d;
  }
  return best;
}

/** 驳岸权重：优先用 terrain 的 revetAt()；没有时按建筑基地距离估计 */
function revetWeight(x, z) {
  if (typeof HF.revetAt === 'function') return HF.revetAt(x, z);
  if (typeof HF.padSD === 'function') return HF.padSD(x, z, 80) < 30 ? 1 : 0;
  return 0;
}

/** 别人（建筑、桥、码头）占用的地方 */
function occupied(engine, x, z, r) {
  const hits = engine.footprints.query(x, z, r);
  for (const h of hits) if (!MY_TAGS.includes(h.tag)) return true;
  return false;
}

function toWaterFn(x, z) {
  const e = 1.0;
  const gx = waterSDF(x + e, z) - waterSDF(x - e, z), gz = waterSDF(x, z + e) - waterSDF(x, z - e);
  const l = Math.hypot(gx, gz) || 1;
  return [-gx / l, -gz / l];
}

// ------------------------------------------------------------------ 岸线追踪（marching squares，2 m 栅格）
export function traceShores(region = [-800, -820, 2240, 1120], cell = 2) {
  const [x0, z0, x1, z1] = region;
  const nx = Math.round((x1 - x0) / cell) + 1, nz = Math.round((z1 - z0) / cell) + 1;
  const V = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) V[j * nx + i] = waterSDF(x0 + i * cell, z0 + j * cell);
  const pt = new Map();   // 边 id → [x,z]
  const adj = new Map();  // 边 id → [另一端边 id…]
  const edgeP = (id) => {
    let p = pt.get(id);
    if (p) return p;
    const k = id >> 1, i = k % nx, j = (k - i) / nx;
    const a = V[k], b = (id & 1) ? V[k + nx] : V[k + 1];
    const t = a / (a - b);
    p = (id & 1) ? [x0 + i * cell, z0 + (j + t) * cell] : [x0 + (i + t) * cell, z0 + j * cell];
    pt.set(id, p);
    return p;
  };
  const link = (a, b) => {
    edgeP(a); edgeP(b);
    (adj.get(a) || adj.set(a, []).get(a)).push(b);
    (adj.get(b) || adj.set(b, []).get(b)).push(a);
  };
  for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const k = j * nx + i;
    const va = V[k], vb = V[k + 1], vc = V[k + nx + 1], vd = V[k + nx];
    const m = (va < 0 ? 1 : 0) | (vb < 0 ? 2 : 0) | (vc < 0 ? 4 : 0) | (vd < 0 ? 8 : 0);
    if (m === 0 || m === 15) continue;
    const eB = k * 2, eR = (k + 1) * 2 + 1, eT = (k + nx) * 2, eL = k * 2 + 1;
    const cr = [];
    if ((va < 0) !== (vb < 0)) cr.push(eB);
    if ((vb < 0) !== (vc < 0)) cr.push(eR);
    if ((vd < 0) !== (vc < 0)) cr.push(eT);
    if ((va < 0) !== (vd < 0)) cr.push(eL);
    if (cr.length === 2) link(cr[0], cr[1]);
    else if (cr.length === 4) {
      const ctr = (va + vb + vc + vd) / 4;
      if ((ctr < 0) === (va < 0)) { link(eB, eR); link(eT, eL); } else { link(eB, eL); link(eR, eT); }
    }
  }
  // 串成折线
  const used = new Set();
  const chains = [];
  const ids = [...adj.keys()].sort((a, b) => a - b);
  const walk = (start) => {
    const out = [start];
    used.add(start);
    let cur = start;
    for (;;) {
      const nb = adj.get(cur).find((e) => !used.has(e));
      if (nb === undefined) break;
      used.add(nb); out.push(nb); cur = nb;
    }
    return out;
  };
  // 先从端点（度 1）开始，再处理闭合环
  for (const id of ids) if (!used.has(id) && adj.get(id).length === 1) chains.push(walk(id));
  for (const id of ids) if (!used.has(id)) { const c = walk(id); c.push(c[0]); chains.push(c); }
  return chains.filter((c) => c.length > 4).map((c) => {
    const p = c.map((id) => pt.get(id));
    // 轻度平滑（栅格锯齿）
    const s = p.map((q, i) => (i === 0 || i === p.length - 1) ? q : [(p[i - 1][0] + 2 * q[0] + p[i + 1][0]) / 4, (p[i - 1][1] + 2 * q[1] + p[i + 1][1]) / 4]);
    return s;
  });
}

// ------------------------------------------------------------------ 土山
function hillH(x, z) { return typeof HF.hillsAt === 'function' ? HF.hillsAt(x, z) : heightAt(x, z) - L.GROUND; }

/** 沿射线找土山高度降到 frac*hh 的半径 */
function contourR(cx, cz, th, level, rMax) {
  let lo = 0, hi = rMax;
  const dx = Math.sin(th), dz = -Math.cos(th);
  if (hillH(cx + dx * hi, cz + dz * hi) > level) return null;
  if (hillH(cx, cz) < level) return null;
  for (let it = 0; it < 22; it++) { const m = (lo + hi) / 2; if (hillH(cx + dx * m, cz + dz * m) > level) lo = m; else hi = m; }
  return (lo + hi) / 2;
}

function downhill(x, z) {
  const e = 1.5;
  const gx = hillH(x + e, z) - hillH(x - e, z), gz = hillH(x, z + e) - hillH(x, z - e);
  const l = Math.hypot(gx, gz) || 1;
  return [-gx / l, -gz / l];
}

/** 以罗盘角 th0 为中心、弧长约 arcLen 的等高线点列（中途碰到水/台地/建筑就截断，返回若干段） */
function contourLine(engine, cx, cz, th0, level, rMax, arcLen) {
  const segs = [];
  for (const dir of [-1, 1]) {
    let th = th0, acc = 0;
    const pts = [];
    while (acc < arcLen / 2) {
      const r = contourR(cx, cz, th, level, rMax);
      if (r === null) break;
      const x = cx + Math.sin(th) * r, z = cz - Math.cos(th) * r;
      if (waterSDF(x, z) < 4 || (HF.padSD && HF.padSD(x, z, 20) < 2) || occupied(engine, x, z, 2.0)) break;
      const [nx, nz] = downhill(x, z);
      pts.push({ x, z, nx, nz });
      const dth = 1.15 / Math.max(r, 4);
      th += dir * dth; acc += 1.15;
    }
    segs.push(dir < 0 ? pts.reverse() : pts);
  }
  // 两半拼起来（中心点重复，去掉一个）
  const line = [...segs[0], ...segs[1].slice(1)];
  return line;
}

// ------------------------------------------------------------------ 驳岸变体（按景区等级，r2）
const CORE_PADS = new Set(['大宫门', '正大光明', '九州清晏', '上下天光', '方壶胜境']);
/** 'ashlar' 条石规整驳岸：宫苑核心台地旁、前湖、金水河等石砌御河；'rubble' 虎皮石墙：其余院落台地临水；'natural' 自然叠石 */
function revetStyle(x, z) {
  if (Math.abs(x) < 130 && z > 230 && z < 620) return 'ashlar';       // 前湖、金水河（宫门区）
  let best = 1e9, name = null;
  for (const p of HF.PADS || []) {
    const b = p.bb;
    if (x < b[0] - 40 || x > b[2] + 40 || z < b[1] - 40 || z > b[3] + 40) continue;
    const d = p.rect ? HF.sdRoundRect(x, z, p.rect[0], p.rect[1], p.rect[2], p.rect[3], 6) : Math.hypot(x - p.circle[0], z - p.circle[1]) - p.circle[2];
    if (d < best) { best = d; name = p.name; }
  }
  if (best < 14 && CORE_PADS.has(name)) return 'ashlar';
  if (best < 22 && (Math.floor(x / 37) + Math.floor(z / 41)) % 3 !== 0) return 'rubble';
  return 'natural';
}

// ------------------------------------------------------------------ 主流程
export function buildWorldRockery(engine, batch) {
  const fpr = engine.footprints;
  const reg = (list, tag = 'rock') => { for (const f of list) fpr.addCircle(f.x, f.z, f.r, tag); };
  const lodHi = 170;
  const lod = (x, z) => { const d = camDist(x, 1, z); return d < lodHi ? 0 : d < 480 ? 1 : 2; };
  const ground = (x, z) => heightAt(x, z);
  const info = { revetLength: 0, clusters: 0, ribs: 0, bands: 0, peaks: 0, slots: 0 };
  const dens = engine.quality.density ?? 1;

  // ---------------- 1. 景区推送的孤赏石挂点（先放，优先级最高）
  const slotList = [];
  for (const [k, arr] of Object.entries(engine.slots)) {
    if (!Array.isArray(arr)) continue;
    for (const s of arr) if (k === 'rock' || s.tag === 'rock') slotList.push(s);
  }
  slotList.forEach((s, i) => {
    const rng = engine.rng('rockery-slot-' + i);
    const [x, , z] = s.pos;
    const H = s.size ?? rng.range(2.2, 3.2);
    const gnd = (xx, zz) => (s.pos[1] != null && Math.hypot(xx - x, zz - z) < H ? s.pos[1] : ground(xx, zz));
    const yaw = s.facing != null ? L.headingToRotY(s.facing) : undefined;
    if (s.kind === 'yellow' || s.tag === 'yellowstone' || s.stone === 'huang') {
      reg(yellowPile(batch, rng, x, z, { ground: gnd, height: H, lod: 0 }));
    } else if (s.kind === 'lump') {
      reg(shoreCluster(batch, rng, x, z, { ground: gnd, toWater: () => [1, 0], lod: () => 0, kind: 'taihu', scale: H / 1.4 }));
    } else {
      reg(taihuGroup(batch, rng, x, z, { ground: gnd, height: H, lod: 0, yaw, companions: s.companions ?? (s.kind === 'group' ? rng.int(2, 4) : rng.int(0, 2)) }));
    }
    info.slots++;
  });

  // ---------------- 2. 峰石林（四十景图里土山前的石峰群：正大光明殿后寿山、方壶胜境西岗）
  const PEAK_SITES = [
    // r3：殿后石峰林前移到殿后正中偏东的寿山南坡、加高到 7–14 m（ref1 石峰高出殿顶），镜头 1 里从殿顶后升起；
    // clear：峰前到台地北缘的空地也登记 'rockery'，植被让开，石峰不被树挡
    // r6（director r6 §8 镜头 1：峰石体量与正殿相当、像雕塑公园）：峰高压到正殿高的 0.6 倍以下（4.5–9 m），峰数 11 → 9，
    // 不用环洞石（ring: false：只留小透孔）
    { c: [6, 410], n: 9, h: [4.5, 9.0], spread: [24, 7], clear: [6, 426, 34, 18], ring: false },
    { c: [66, 388], n: 4, h: [4.0, 8.0], spread: [12, 6] },    // 寿山东段（r2 的峰石林，缩为陪衬）
    { c: [-58, 388], n: 3, h: [2.5, 4.5], spread: [10, 5] },   // 寿山西段
    { c: [752, -322], n: 6, h: [3.5, 7.0], spread: [16, 9] },  // 方壶胜境西侧土岗（ref5 左侧）
    { c: [-6, -120 - 40], n: 3, h: [2.4, 3.8], spread: [12, 4] }, // 上下天光楼后
  ];
  PEAK_SITES.forEach((site, si) => {
    const rng = engine.rng('rockery-peaks-' + si);
    let placed = 0;
    for (let t = 0; t < site.n * 6 && placed < site.n; t++) {
      const x = site.c[0] + rng.range(-1, 1) * site.spread[0], z = site.c[1] + rng.range(-1, 1) * site.spread[1];
      const H = rng.range(site.h[0], site.h[1]);
      if (waterSDF(x, z) < 3 || occupied(engine, x, z, H * 0.35) || !fpr.isFree(x, z, H * 0.3)) continue;
      // r5：峰脚多压几块配石（基部不再是光秃的"雕塑底座"），并登记峰位给植被在峰间补松、峰脚种灌丛
      // ring: false → 不用扁平"板"形变体（library 里 i % 4 === 3，大透孔读成环洞石）
      let variant;
      if (site.ring === false) { const nV = batch.lib.taihuPeak.length; variant = rng.int(0, 99); if ((variant % nV) % 4 === 3) variant += 1; }
      const fpk = taihuGroup(batch, rng, x, z, { ground, height: H, lod: 0, variant, companions: si === 0 ? rng.int(2, 4) : rng.int(1, 3) });
      reg(fpk);
      (info.peakList ||= []).push({ x, z, H, r: fpk[0].r, site: si });
      placed++;
    }
    info.peaks += placed;
    // 峰石林前留出空地（植被避让），让石峰从树丛前露出来（ref1：殿后石峰在林前）
    if (placed) fpr.addRect(site.c[0], site.c[1], site.spread[0] + 3, site.spread[1] + 3, 0, 'rockery');
    if (placed && site.clear) fpr.addRect(site.clear[0], site.clear[1], site.clear[2], site.clear[3], 0, 'rockery');
  });

  // ---------------- 3. 岸线：青石驳岸 + 湖岸点石
  // 优先使用 terrain 登记的岸线（每点带驳岸权重，与地形着色一致）；没有时自己追踪 waterSDF = 0
  const T = engine.registry.terrain;
  let shoreLines;
  if (T && Array.isArray(T.shores) && T.shores.length) {
    shoreLines = T.shores.map((sh) => ({ pts: sh.pts, rev: sh.revet }));
  } else {
    shoreLines = traceShores().map((pts) => ({ pts, rev: null }));
  }
  const fh = L.XIYANGLOU.fanghe;
  const skipShore = (x, z) =>
    (Math.abs(x - fh.center[0]) < fh.size[0] / 2 + 6 && Math.abs(z - fh.center[1]) < fh.size[1] / 2 + 6) || occupied(engine, x, z, 0.8);
  let ci = 0;
  for (const sl of shoreLines) {
    const rng = engine.rng('rockery-shore-' + ci++);
    // 1 m 重采样（驳岸权重按线段插值）后逐点分类
    const pts = [], revs = [];
    const chain = sl.pts;
    for (let i = 0; i < chain.length - 1; i++) {
      const [ax, az] = chain[i], [bx, bz] = chain[i + 1];
      const n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az)));
      for (let k = 0; k < n; k++) {
        const x = ax + (bx - ax) * k / n, z = az + (bz - az) * k / n;
        pts.push([x, z]);
        revs.push(sl.rev ? sl.rev[i] + (sl.rev[i + 1] - sl.rev[i]) * k / n : revetWeight(x, z));
      }
    }
    pts.push(chain[chain.length - 1]);
    revs.push(sl.rev ? sl.rev[chain.length - 1] : revetWeight(...chain[chain.length - 1]));
    let run = [], runStyle = 'natural';
    const flush = () => {
      if (run.length >= 4) {
        reg(revetment(batch, rng, run, { ground, toWater: toWaterFn, lod, style: runStyle }), 'revetment');
        info.revetLength += run.length;
        (info.revetStyles ||= {})[runStyle] = (info.revetStyles[runStyle] || 0) + run.length;
      }
      run = [];
    };
    let lastCluster = -1e9;
    for (let i = 0; i < pts.length; i++) {
      const [x, z] = pts[i];
      if (skipShore(x, z)) { flush(); continue; }
      const r = revs[i];
      if (r > 0.5) {
        const st = revetStyle(x, z);
        if (st !== runStyle && run.length) { const last = run[run.length - 1]; flush(); run.push(last); }
        runStyle = st;
        run.push(pts[i]); continue;
      }
      flush();
      // 自然缓坡岸：疏密有致的点石（建筑附近、镜头近处更密）
      const near = (HF.padSD ? HF.padSD(x, z, 120) : 120) < 70;
      const cd = camDist(x, 1, z);
      if (i-lastCluster < 9) continue;
      const [nx,nz] = toWaterFn(x,z);
      const {stone} = bankHabitat(x,z,-nx,-nz);
      const p = (.011+.078*stone) * (near || cd<400 ? 1.35 : 1) * dens;
      if (!rng.chance(p)) continue;
      // 石脊随岸弯折。先检查整段后退范围，给桥、道路和岸边院落留出净空。
      const rib = [];
      if (stone>.52) {
        const count = rng.int(6,13);
        for (let j=i;j<Math.min(i+count,pts.length);j++) {
          const [u,v] = pts[j], [a,b] = toWaterFn(u,v);
          if (revs[j]>.5 || occupied(engine,u-a*1.3,v-b*1.3,2.7)) break;
          rib.push({x:u,z:v,nx:a,nz:b});
        }
      }
      if (rib.length>=5) {
        reg(yellowBand(batch,rng,rib,{ground,lod,tiers:stone>.82?2:1,trim:.65,
          height:[.65,1.35],wide:1.4,sink:.28,setback:(t,r)=>t*.74+r.range(-.55,.05)}),'rockface');
        info.ribs++;
        lastCluster=i+rib.length-1;
      } else lastCluster=i;
      if (!occupied(engine,x,z,3.6)) {
        reg(shoreCluster(batch,rng,x,z,{ground,toWater:toWaterFn,lod,kind:stone>.5?'huang':'taihu',
          scale:rng.range(.8,1.5),fan:true,clear:(u,v,r)=>!occupied(engine,u,v,r)}));
        info.clusters++;
      }
    }
    flush();
  }

  // ---------------- 4a. 叠山陡坎（terrain r2 在土山上切出的直立坎面）：沿坎脚线垒 3–4 层黄石，成真正的叠石峭壁
  const scarps = (T && T.scarps) || (typeof HF.scarpLines === 'function' ? HF.scarpLines() : []);
  scarps.forEach((sc, si) => {
    const rng = engine.rng('rockery-scarp-' + si);
    const line = sc.pts.filter((p) => waterSDF(p.x, p.z) > 3 && !occupied(engine, p.x, p.z, 1.5));
    (info.scarps ||= []).push(`${sc.name} ${line.length}/${sc.pts.length}`);
    if (line.length < 8) return;
    const mid = line[line.length >> 1];
    const lodB = lod(mid.x, mid.z);
    // 坎脚高：取坎前 3 m 处的实际地面（坎前平台；坎面法线全段一致，坎后的点也落回坎前）
    const fx = mid.nx * 3.0, fz = mid.nz * 3.0;
    const tiers = Math.max(3, Math.min(6, Math.ceil(sc.H / 1.15) + 1));
    // r3：坎面/山面黄石登记为 'rockface'（植被只让开树干，油松可以长在石壁上方，ref3 的松石相映）
    reg(yellowBand(batch, rng, line, {
      // r6：扁宽的横纹块石（wide），读成成层的山石而不是一摞等大的方块
      ground: (x, z) => heightAt(x + fx, z + fz), lod: () => lodB, tiers, trim: 0.5, height: [1.0, 1.6], wide: 1.5,
      cave: rng.chance(0.5) ? rng.range(0.3, 0.7) : null,
      // 下层探出坎脚（盖住地形坎面的斜坡），逐层随坎面收进 → 近乎直立的石壁
      setback: (t, r) => -1.35 + t * r.range(0.12, 0.24) + r.range(-0.2, 0.2),
    }), 'rockface');
    // 坎顶一两块压顶石、坎脚几块散落的落石
    for (let k = 0; k < 3; k++) {
      const p = line[rng.int(2, line.length - 3)];
      reg(shoreCluster(batch, rng, p.x + p.nx * rng.range(1.5, 4), p.z + p.nz * rng.range(1.5, 4), { ground, toWater: () => [p.nx, p.nz], lod: () => lodB, kind: 'mix', scale: rng.range(0.7, 1.1) }));
    }
    fpr.addPath(line.map((p) => [p.x, p.z]), 2.2, 'rockface');
    info.bands++;
  });
  const nearScarp = (x, z) => scarps.some((sc) => { const m = sc.pts[sc.pts.length >> 1]; return Math.hypot(x - m.x, z - m.z) < sc.pts.length * 0.6 + 18; });

  // ---------------- 4. 土山：黄石石面（含山洞）+ 蹬道
  const camShots = SHOTS.filter((s) => s.id <= 5 || s.id === 11);
  L.HILLS.forEach((h, hi) => {
    const [cx, cz, r, hh, st = 1] = h;
    const xf = L.XIYANGLOU.xianfashan.center;
    if (hh < 8 || r < 25 || Math.hypot(cx - xf[0], cz - xf[1]) < 40) return; // 线法山（西洋楼规整山）不做
    const rng = engine.rng('rockery-hill-' + hi);
    // 朝向：优先朝向看得见它的近镜头，否则朝向最近的水面
    let th0 = null, bestD = 900;
    for (const s of camShots) {
      const d = Math.hypot(s.pos[0] - cx, s.pos[2] - cz);
      if (camDist(cx, hh, cz, [s]) < bestD && d < bestD) { bestD = d; th0 = Math.atan2(s.pos[0] - cx, -(s.pos[2] - cz)); }
    }
    // r3：近镜头看不见的山不做石面（鸟瞰里只是几个像素；省下的三角形给新加高的近景土山）
    if (th0 === null) return;
    th0 += rng.range(-0.35, 0.35);
    const rMax = r * Math.max(1, st) * 1.7;
    const frac = rng.range(0.16, 0.3);
    // r6（director r6 §8：镜头 1/2/3 土山上的黄石堆读成"碎石堆"）：石面改为顺坡嵌入的横纹石层——
    // 更短、更矮、更扁宽，底层埋进坡面约 45%，最多两层，不再开山洞
    const line = contourLine(engine, cx, cz, th0, hh * frac, rMax, rng.range(16, 30));
    if (line.length < 8) return;
    if (nearScarp(line[line.length >> 1].x, line[line.length >> 1].z)) return; // 已有陡坎峭壁
    const lodB = lod(line[line.length >> 1].x, line[line.length >> 1].z);
    reg(yellowBand(batch, rng, line, { ground, lod: () => lodB, tiers: rng.int(1, 2), cave: null, height: [0.6, 1.1], wide: 1.45, sink: 0.45, trim: 1.6 }), 'rockface');
    info.bands++;
    // 上部一小段石面（山顶附近的露头）
    if (rng.chance(0.6)) {
      const l2 = contourLine(engine, cx, cz, th0 + rng.range(-0.5, 0.5), hh * rng.range(0.55, 0.7), rMax, rng.range(10, 18));
      if (l2.length >= 5) { reg(yellowBand(batch, rng, l2, { ground, lod: () => lodB, tiers: 1, height: [0.5, 0.9], wide: 1.4, sink: 0.5 }), 'rockface'); info.bands++; }
    }
    // 蹬道：从石面一端外侧上山
    const side = rng.sign();
    const thS = th0 + side * (line.length * 1.15 / 2 / Math.max(8, contourR(cx, cz, th0, hh * frac, rMax) || 20) + 0.12);
    const rFoot = contourR(cx, cz, thS, hh * 0.06, rMax), rTop = contourR(cx, cz, thS, hh * 0.85, rMax);
    if (rFoot && rTop && rFoot - rTop > 6) {
      const path = [];
      const n = Math.ceil((rFoot - rTop) / 2);
      for (let k = 0; k <= n; k++) {
        const t = k / n, rr = rFoot + (rTop - rFoot) * t;
        const th = thS + 0.12 * Math.sin(t * 5.0 + hi) * (20 / Math.max(rr, 10));
        path.push([cx + Math.sin(th) * rr, cz - Math.cos(th) * rr]);
      }
      const ok = path.every(([x, z]) => waterSDF(x, z) > 2 && !occupied(engine, x, z, 1.2));
      if (ok) reg(steps(batch, rng, path, { ground, lod: () => lodB }), 'rockery');
    }
  });
  engine.registry.bankReview = {ribs:info.ribs,clusters:info.clusters};
  return info;
}
