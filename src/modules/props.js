// 道具与点景（props）：消费各景区推送的 engine.slots，逐一放置程序化陈设。
//   lantern  石灯（tag stone_lantern / kind stone）、宫灯（arch-cn 殿堂檐下挂点，tag 'hall'）
//   lion     石狮（左雄右雌，须弥座）；arch-cn 每座殿都发布狮位，只保留主殿 / 宫门（附近有石灯的）
//   plaque   匾额（canvas 写字：slot.text / name / building）
//   urn      鼎（tripod / ding）、亭式香炉（censer / incense）、铜鹤（crane）；tag 'hall' 的台角位留给 flora 摆盆花
//   statue   铜鹤（crane）、铜鹿（deer）
//   boat     画舫（pleasure）、小舟（skiff）、龙舟（dragon），停在水面 y=0
//   另：正大光明殿月台上的日晷、嘉量，主殿前的太平缸（无挂点，按 urn 位推算）
// 全部实例化（InstSet），每次 applyShot 按投影像素选 LOD；写入 engine.registry.props。
import * as THREE from 'three';
import { M } from '../props/geo.js';
import { InstSet, setForceClose, nearClose, closeShotDist } from '../props/lod.js';
import { stoneLantern, palaceLantern } from '../props/lantern.js';
import { tripod, censer, crane, vat, sundial, jialiang, deer } from '../props/bronze.js';
import { lionGeometry } from '../props/lion.js';
import { xumizuo } from '../props/parts.js';
import { Parts } from '../props/geo.js';
import { buildPlaques, buildPlaqueRelief } from '../props/plaque.js';
import { BOATS } from '../props/boat.js';
import { craneClose, tripodClose, skiffClose } from '../props/close.js';
import { CLOSE_SHOTS } from '../world/shots.js';
import * as L from '../world/layout.js';
import { headingToRotY } from '../world/layout.js';
import { heightAt, waterSDF } from '../world/heightfield.js';

const D2R = Math.PI / 180;

/** 生成 LOD 级列表：gen(lod) → parts；px = 进入该级的最小投影像素高度 */
function levels(gen, pxs = [90, 18, 3]) { return pxs.map((px, i) => ({ parts: gen(i), px })); }
async function levelsAsync(gen, pxs) { const out = []; for (let i = 0; i < pxs.length; i++) out.push({ parts: await gen(i), px: pxs[i] }); return out; }

/** 石狮：SDF 狮身（石材）+ 须弥座。返回 lod 级 */
async function lionLevels(sex) {
  const base = (lod) => {
    const P = new Parts();
    const S = P.get('hanbaiyu');
    S.set({ edge: 0.3 });
    if (lod < 2) xumizuo(S, 0.86, 1.24, 0.95, null, { lotus: lod === 0, panels: lod === 0 }); else S.boxB(0.86, 0.95, 1.24);
    return P.build({ yAO: [0.2, 0.4] });
  };
  const out = [];
  const pxs = [110, 26, 4];
  for (let lod = 0; lod < 3; lod++) {
    const g = (await lionGeometry(sex, lod)).clone();
    g.translate(0, 0.95, 0);
    const parts = base(lod);
    parts.push({ key: 'hanbaiyu', geo: g });
    // 归一化：总高 = 0.95 + 1.25
    for (const p of parts) p.geo.scale(1 / 2.2, 1 / 2.2, 1 / 2.2);
    out.push({ parts, px: pxs[lod] });
  }
  return out;
}

/** 世界矩阵：位置、罗盘朝向、高度缩放 */
function place(x, y, z, facing, h) { return M(x, y, z, headingToRotY(facing ?? 180), h); }

let TEST = false;
let DBG = false;
function groundY(s) {
  const [x, y, z] = s.pos;
  if (TEST) return y;
  const h = heightAt(x, z);
  return Number.isFinite(y) ? Math.max(y, h) : h;
}

export async function build(engine) {
  const t0 = performance.now();
  DBG = !!engine.params?.get?.('propsDebug');
  const S = engine.slots;
  const q = engine.quality;
  const root = new THREE.Group();
  root.name = 'props';
  const stats = {};
  const placed = []; // [x, z, r] 防止互相穿插
  const free = (x, z, r) => { for (const p of placed) if (Math.hypot(p[0] - x, p[1] - z) < p[2] + r) return false; return true; };
  const claim = (x, z, r) => placed.push([x, z, r]);

  // ------------------------------------------------------------------ 石灯
  const sets = {};
  const mk = (name, lv, opt) => (sets[name] ||= new InstSet(name, lv, opt));
  const stoneL = mk('stoneLantern', levels(stoneLantern, [70, 14, 2.5]));
  const hangL = mk('palaceLantern', levels(palaceLantern, [50, 10, 2]), { cast: true });
  const stoneLanternSlots = [];
  for (const s of S.lantern || []) {
    const isStone = s.kind === 'stone' || s.tag === 'stone_lantern' || s.tag === 'lantern';
    if (isStone) {
      const y = groundY(s);
      const h = (s.size ?? 1) <= 1.05 ? 2.4 * (s.size ?? 1) : (s.size ?? 1.6) * 1.45;
      const [x, , z] = s.pos;
      if (!free(x, z, 0.5)) continue;
      claim(x, z, 0.5);
      stoneL.add(place(x, y, z, s.facing, h), h);
      stoneLanternSlots.push(s);
    } else {
      // arch-cn 殿堂檐下挂点（y = 檐下 0.6 m）：吊点在檐口下
      const h = 0.95;
      hangL.add(place(s.pos[0], s.pos[1] + 0.55, s.pos[2], s.facing, h), h);
    }
  }

  // ------------------------------------------------------------------ 石狮
  const lionSlots = [];
  for (const s of S.lion || []) {
    if (s.tag === 'hall' || !s.site) {
      // arch-cn 每殿一对：只留附近有石灯的主殿
      const near = stoneLanternSlots.some((l) => Math.hypot(l.pos[0] - s.pos[0], l.pos[2] - s.pos[2]) < 9);
      if (!near) continue;
    }
    lionSlots.push(s);
  }
  // 第 6 轮：arch-cn 近、远两套建筑各发一次狮位（台阶宽不同），同一座殿前会出现内外两对、四只一排
  // （镜头 4 蓬岛宫门前）。同一排（同朝向、进深差 < 1 m）、中线相同（< 1.5 m）的几对只留最内一对。
  {
    const hall = lionSlots.filter((s) => s.tag === 'hall' || s.tag === 'tower' || !s.site);
    const uv = (s) => { const f = (s.facing ?? 180) * D2R, d = [Math.sin(f), -Math.cos(f)]; return [s.pos[0] * d[1] - s.pos[2] * d[0], s.pos[0] * d[0] + s.pos[2] * d[1]]; };
    const pairs = [];
    for (let i = 0; i < hall.length; i++) for (let j = i + 1; j < hall.length; j++) {
      const a = hall[i], b = hall[j];
      if (Math.abs((a.facing ?? 180) - (b.facing ?? 180)) > 5) continue;
      const [ua, va] = uv(a), [ub, vb] = uv(b);
      if (Math.abs(va - vb) > 1 || Math.abs(ua - ub) > 30) continue;
      pairs.push({ a, b, c: (ua + ub) / 2, v: (va + vb) / 2, w: Math.abs(ua - ub), f: a.facing ?? 180 });
    }
    const drop = new Set();
    for (const p of pairs) for (const q of pairs) {
      if (p === q || p.f !== q.f || Math.abs(p.v - q.v) > 1 || Math.abs(p.c - q.c) > 1.5) continue;
      if (q.a === p.a || q.a === p.b || q.b === p.a || q.b === p.b) continue;
      if (q.w < p.w - 1) { drop.add(p.a); drop.add(p.b); }
    }
    if (drop.size) { if (DBG) console.log(`[props] 去掉重复狮位 ${drop.size}`); for (let i = lionSlots.length - 1; i >= 0; i--) if (drop.has(lionSlots[i])) lionSlots.splice(i, 1); }
  }
  if (lionSlots.length) {
    const lionM = mk('lionM', await lionLevels('m'));
    const lionF = mk('lionF', await lionLevels('f'));
    for (const s of lionSlots) {
      const [x, , z] = s.pos;
      // 找配对的另一只，按其相对位置判定左右（以狮子自身朝向为准：左雄右雌）
      let mate = null, md = 30;
      for (const o of lionSlots) { if (o === s) continue; const d = Math.hypot(o.pos[0] - x, o.pos[2] - z); if (d < md && Math.abs(((o.facing - s.facing + 540) % 360) - 180) < 30) { md = d; mate = o; } }
      const f = (s.facing ?? 180) * D2R;
      const dir = [Math.sin(f), -Math.cos(f)];           // 朝向（罗盘 → 世界 xz）
      const left = [dir[1], -dir[0]];
      const cx = mate ? (x + mate.pos[0]) / 2 : x - left[0], cz = mate ? (z + mate.pos[2]) / 2 : z - left[1];
      const male = (x - cx) * left[0] + (z - cz) * left[1] > 0;
      if (!free(x, z, 0.7)) continue;
      claim(x, z, 0.7);
      const h = 2.2 * Math.max(0.8, Math.min(1.4, s.size ?? 1));
      if (DBG) console.log(`[props] lion ${s.site}/${s.building ?? s.tag} ${x.toFixed(1)},${z.toFixed(1)} f=${s.facing}`);
      (male ? lionM : lionF).add(place(x, groundY(s), z, s.facing, h), h);
    }
  }

  // ------------------------------------------------------------------ 铜器陈设
  const urnKind = (s) => {
    const k = s.kind || s.tag;
    if (k === 'tripod' || k === 'ding') return 'tripod';
    if (k === 'censer' || k === 'incense') return 'censer';
    if (k === 'crane') return 'crane';
    if (k === 'deer') return 'deer';
    if (k === 'vat') return 'vat'; // 太平缸（fuhai 等推 kind 'vat'，放在挂点 y 上）
    return null;
  };
  const vessels = [];
  for (const s of [...(S.urn || []), ...(S.statue || [])]) {
    const k = urnKind(s);
    if (!k) continue; // tag 'hall'：留给 flora
    vessels.push([k, s]);
  }
  const H = { tripod: 2.0, censer: 1.9, crane: 2.3, deer: 2.3, vat: 1.05 };
  const hasDeer = vessels.some(([k]) => k === 'deer');
  const vSets = {
    tripod: mk('tripod', levels(tripod, [80, 16, 3])),
    censer: mk('censer', levels(censer, [80, 16, 3])),
    crane: mk('crane', levels(crane, [80, 16, 3])),
    vat: mk('vat', levels(vat, [60, 12, 2.5])),
  };
  if (hasDeer) vSets.deer = mk('deer', await levelsAsync(deer, [80, 16, 3]));
  for (const [k, s] of vessels) {
    const [x, , z] = s.pos;
    // size：jiuzhou 用倍数（1.0–1.4），fuhai 用米（1.4–2.0）
    const sz = s.size ?? 1;
    let h = k === 'vat' ? H.vat * Math.max(0.8, Math.min(1.4, sz)) : sz <= 1.45 && s.site && !s.kind ? H[k] * sz : Math.max(1.2, sz * (k === 'deer' ? 1.5 : 1.15));
    // 第 6 轮（director r6 镜头 5 第 2 条）：ref5 方壶台上的铜鹤、铜鹿画得很大，适度放大到仍合理的尺寸
    // （鹤连座约 2.9 m、鹿连座约 2.8 m；真鹤立高约 1.5 m，御苑铜鹤多为 1.2–1.5 倍真身，再加 0.5 m 石座）
    if (s.site === '方壶胜境' && (k === 'crane' || k === 'deer')) h = Math.min(k === 'crane' ? 2.95 : 2.8, h * (k === 'crane' ? 1.4 : 1.25));
    // 鼎 / 香炉的石座较宽：若挂点贴近台边，向台内退一点，免得石座悬出台沿
    let px = x, pz = z;
    if ((k === 'tripod' || k === 'censer') && s.pos[1] > heightAt(x, z) + 0.4) {
      const f = (s.facing ?? 180) * D2R, back = 0.65 * h / 2.8;
      px -= Math.sin(f) * back; pz += Math.cos(f) * back;
    }
    if (DBG) console.log(`[props] vessel ${k} ${s.site} ${px.toFixed(1)},${groundY(s).toFixed(2)},${pz.toFixed(1)} h=${h.toFixed(2)} free=${free(px, pz, 0.5)}`);
    if (!free(px, pz, 0.5)) continue;
    claim(px, pz, 0.5);
    vSets[k].add(place(px, groundY(s), pz, s.facing, h), h);
  }

  // ------------------------------------------------------------------ 日晷、嘉量、太平缸（正大光明 / 九州清晏）
  const extra = { sundial: mk('sundial', levels(sundial, [80, 16, 3])), jialiang: mk('jialiang', levels(jialiang, [80, 16, 3])), vat: vSets.vat };
  for (const site of ['正大光明', '九州清晏']) {
    const tri = (S.urn || []).filter((s) => s.site === site && s.tag === 'tripod');
    if (tri.length < 2) continue;
    const [a, b] = tri;
    const f = (a.facing ?? 180) * D2R, dir = [Math.sin(f), -Math.cos(f)], left = [dir[1], -dir[0]];
    const cx = (a.pos[0] + b.pos[0]) / 2, cz = (a.pos[2] + b.pos[2]) / 2, y = a.pos[1];
    const half = Math.hypot(a.pos[0] - b.pos[0], a.pos[2] - b.pos[2]) / 2;
    // 月台是否够宽：用占地判断（点必须落在建筑占地内）
    const onPlat = (x, z) => engine.footprints.query(x, z, 0.05).some((it) => it.tag !== 'paving' && it.tag !== 'path');
    if (site === '正大光明') {
      for (const [sgn, set, h] of [[1, extra.sundial, 2.1], [-1, extra.jialiang, 2.0]]) {
        // 东日晷、西嘉量（以殿的朝向为准：殿面南时左手 = 东）
        const d = half + 9.5;
        const x = cx + left[0] * d * sgn, z = cz + left[1] * d * sgn;
        if (!onPlat(x, z) || !free(x, z, 0.7)) continue;
        claim(x, z, 0.7);
        set.add(place(x, y, z, a.facing, h), h);
      }
    }
    // 太平缸：殿前月台下（台阶两侧），落在院内铺地上
    const lvl = engine.registry.jiuzhou?.sites?.[site]?.level;
    for (const sgn of [-1, 1]) {
      const d = half + 6.5;
      const x = cx + left[0] * d * sgn + dir[0] * 5.5, z = cz + left[1] * d * sgn + dir[1] * 5.5;
      if (engine.footprints.query(x, z, 0.8).some((it) => it.tag !== 'paving' && it.tag !== 'path')) continue;
      if (!free(x, z, 0.8)) continue;
      claim(x, z, 0.8);
      const gy = Math.max(heightAt(x, z), lvl != null ? lvl + 0.05 : -1e9);
      extra.vat.add(place(x, gy, z, a.facing, 1.0), 1.0);
    }
  }

  // ------------------------------------------------------------------ 第 5 轮：广场 / 台面点景（无挂点，按布局锚点推算）
  // 顶面高度：优先用 flora 的俯视顶面图（铺地、台面的真实高度），其次 fuhai.surfaceAt，最后地形 + 景区地坪
  const surfH = (x, z, lvl) => {
    const fs = engine.registry.flora?.surface;
    if (fs) return fs.h(x, z);
    const fh = engine.registry.fuhai?.surfaceAt?.(x, z);
    if (fh != null) return fh;
    return Math.max(heightAt(x, z), lvl != null ? lvl + 0.05 : -1e9);
  };
  // 只落在铺地 / 甬路 / 台面上（不压建筑、墙、树池、栏杆）
  const softOk = (x, z, r) => engine.footprints.query(x, z, r).every((it) => /^(paving|path|fuhai-terrace)$/.test(it.tag));
  const dress = (set, x, z, facing, h, r, lvl, ok = softOk) => {
    if (!ok(x, z, r) || !free(x, z, r)) { if (DBG) console.log(`[props] dress skip ${set.name} ${x.toFixed(1)},${z.toFixed(1)} ${engine.footprints.query(x, z, r).map((it) => it.tag).join('/')}`); return false; }
    claim(x, z, r);
    set.add(place(x, surfH(x, z, lvl), z, facing, h), h);
    return true;
  };
  if (!TEST) {
    // 大宫门内广场（镜头 1 画面下缘，金水河南岸到大宫门）：清宫门内院以太平缸成对陈设——
    // 御路过金水桥南端两侧一对，东西配房（朝房）檐前各一对。旗杆、影壁在大宫门外（jiuzhou 已建）。
    const zd = engine.registry.jiuzhou?.sites?.['正大光明'];
    const lvl = zd?.level;
    const [gx, gz] = L.DAGONGMEN.center;
    // 金水河南岸：沿御路东侧从大宫门向北找第一处水面
    let zBank = null;
    for (let z = gz - 8; z > gz - 70; z -= 0.5) if (waterSDF(gx + 8.5, z) < 0) { zBank = z; break; }
    if (zBank != null) {
      let zs = zBank; while (waterSDF(gx + 8.5, zs) < 0.4 && zs < gz) zs += 0.25;
      for (const sx of [-1, 1]) dress(vSets.vat, gx + sx * 8.5, zs + 3.6, 180, 1.2, 0.85, lvl);
    }
    for (const sx of [-1, 1]) for (const dz of [-8, -1.5]) {
      // 配房（jiuzhou：x = ±34、中心在大宫门北 31 m、面向院心、进深 6）→ 前檐台明外约 2.4 m
      const zc = gz - 31;
      // 从 28.4 m 向院心找第一处不压配房台明的位置（台明 + 散水的占地宽度随 arch 而变）
      let ax = 28.4;
      while (ax > 24 && !softOk(gx + sx * ax, zc + dz, 1.4)) ax -= 0.3;
      dress(vSets.vat, gx + sx * ax, zc + dz, sx < 0 ? 90 : 270, 1.1, 0.8, lvl);
    }
    // 方壶胜境前台（镜头 5，伸入水中的十字台心，前殿哕鸾殿正前、殿桥口两侧）：
    // 一对铜鼎对着殿前踏跺、一对太平缸靠两翼（fuhai 的石灯在 x ±6 / ±14 靠水一侧）
    const fh = (engine.registry.fuhai?.sites || []).find((t) => t.name === '方壶胜境');
    if (fh) {
      const [ox, oz] = fh.origin;
      for (const sx of [-1, 1]) {
        dress(vSets.tripod, ox + sx * 9.5, oz + 54.6, 180, 2.0, 0.75);
        dress(vSets.vat, ox + sx * 15.2, oz + 52.2, 180, 1.15, 0.8);
        // 第 6 轮：ref5 中亭前（十字台南臂、踏跺两旁）一对铜鹤，与东西臂上 fuhai 的鹤、鹿凑成一组
        dress(vSets.crane, ox + sx * 4.6, oz + 99.3, 180, 2.9, 0.55);
      }
    }
    // 第 6 轮（director r6 镜头 2 第 2 条）：九州清晏岛南面临前湖的码头月台（圆明园殿前）是一块空白亮地。
    // 按清宫殿前月台陈设：殿前踏跺两侧一对铜鼎、临水栏杆内两角一对铜鹤，御路 5 m 留空
    // （jiuzhou r6 另在台心两侧推了一对太平缸、临水踏跺旁一对石灯，照常消费）。
    {
      const ls = (S.lion || []).filter((s) => s.site === '九州清晏' && s.building === '圆明园');
      if (ls.length >= 2) {
        const [a, b] = ls;
        const f = (a.facing ?? 180) * D2R, dir = [Math.sin(f), -Math.cos(f)], left = [dir[1], -dir[0]];
        const mx = (a.pos[0] + b.pos[0]) / 2, mz = (a.pos[2] + b.pos[2]) / 2;
        const lvl = engine.registry.jiuzhou?.sites?.['九州清晏']?.level;
        // 沿中轴向前找临水栏杆（水面 SDF < 1.2 m 处）
        let bEnd = 0;
        for (let t = 1; t < 30; t += 0.25) if (waterSDF(mx + dir[0] * t, mz + dir[1] * t) < 1.2) { bEnd = t; break; }
        if (bEnd > 6) {
          const at = (la, fb) => [mx + left[0] * la + dir[0] * fb, mz + left[1] * la + dir[1] * fb];
          for (const sx of [-1, 1]) {
            dress(vSets.tripod, ...at(sx * 6.2, 3.4), a.facing, 2.0, 0.75, lvl);
            dress(vSets.crane, ...at(sx * 11.0, bEnd - 2.2), a.facing, 2.4, 0.55, lvl);
          }
        }
      }
    }
    // 第 6 轮（director r6 镜头 4 第 2 条）：蓬岛瑶台南码头台面——fuhai 已在前后各放一对石灯，
    // 再在台面前部两侧放一对亭式铜香炉，台面不再空。
    {
      const ll = (S.lantern || []).filter((s) => s.site === '蓬岛瑶台' && s.kind === 'stone');
      // 前沿一对（size 1.4，码头前角）往台内收：x 取 0.74 倍（让开正面 9.6 m 大踏跺）、向北退 1.8 m，
      // 正好落在前角石灯与后排石灯（±4.2）之间；高度直接取石灯挂点的台面高（位置由 fuhai 自己的码头挂点推出，
      // 不查占地——码头同时登记了 pier / fuhai-revet，只防互相穿插）
      const cx0 = ll.filter((s) => (s.size ?? 0) < 1.55);
      if (cx0.length === 2) {
        const mx = (cx0[0].pos[0] + cx0[1].pos[0]) / 2;
        for (const fl of cx0) {
          const x = mx + (fl.pos[0] - mx) * 0.74, z = fl.pos[2] - 1.8;
          if (DBG) console.log(`[props] 蓬岛码头香炉 ${x.toFixed(1)},${z.toFixed(1)} free=${free(x, z, 0.6)}`);
          if (!free(x, z, 0.6)) continue;
          claim(x, z, 0.6);
          vSets.censer.add(place(x, fl.pos[1], z, 180, 1.9), 1.9);
        }
      }
    }
  }

  // ------------------------------------------------------------------ 船
  const boatSets = {};
  for (const s of S.boat || []) {
    const kind = BOATS[s.kind] ? s.kind : 'skiff';
    boatSets[kind] ||= mk('boat-' + kind, levels(BOATS[kind], [60, 6]));
    const L = s.size ?? 8;
    const m = M(s.pos[0], 0.0, s.pos[2], headingToRotY(s.facing ?? 0), L);
    boatSets[kind].add(m, L * 0.3);
  }

  // ------------------------------------------------------------------ 第 7 轮：近景精模级（只在 CLOSE_SHOTS 机位附近出，见 props/lod.js）
  // 摆放、占地、随机序列都不动；精模几何只在确有实例落在近景机位附近时才生成。
  // R = 实例离相机的最大距离：镜头 15 左下铜鹤约 6 m、中间铜鼎约 10 m，镜头 16 左下小舟约 5 m。
  const NOCLOSE = !!engine.params?.get?.('propsNoClose'); // 对照用：关掉全部近景精模（验证镜头 1–11 不变）
  if (!NOCLOSE) {
    const CLOSE = { crane: [craneClose, 12], tripod: [tripodClose, 14], 'boat-skiff': [skiffClose, 15] };
    // 镜头 16：离机位最近的那条小舟改成船头斜伸入画（只在近景级生效，镜头 4 鸟瞰里仍是原摆放）
    const s16 = CLOSE_SHOTS.find((c) => c.id === 16);
    const sk = sets['boat-skiff'];
    if (s16 && sk) {
      const pv = engine.params?.get?.('skiffPose');
      const [px, pz, pf] = pv ? pv.split(',').map(Number) : [803.4, -5.6, 32];
      for (const it of sk.items) {
        if (Math.hypot(it.x - s16.pos[0], it.z - s16.pos[2]) > 10) continue;
        const L = Math.cbrt(Math.abs(it.m.determinant()));
        it.mc = M(px, 0, pz, headingToRotY(pf), L); // 只换近景级的摆放；it.x/z 不动，其他级选档不变
      }
    }
    for (const [name, [gen, R]] of Object.entries(CLOSE)) {
      const set = sets[name];
      if (!set || !set.nearCloseShot(R + 25)) continue;
      const tc = performance.now();
      set.setClose(gen(), { px: 0, R });
      stats['close-' + name] = Math.round(performance.now() - tc) + 'ms';
    }
  }

  // ------------------------------------------------------------------ 匾额
  const plaques = buildPlaques(S.plaque || []);
  root.add(plaques.group);
  // 第 7 轮：近景机位 32 m 内的匾（镜头 15 正大光明）边板换成真浮雕；按最近的近景镜头分组，
  // 只在相机位于该镜头机位附近时显示（不投影：6 mm 起伏的影子由平边板代投）
  const reliefs = [];
  for (const cs of NOCLOSE ? [] : TEST ? [null] : CLOSE_SHOTS) {
    const mine = (b) => TEST ? !!engine.params?.get?.('close') : Math.hypot(b.pos[0] - cs.pos[0], b.pos[2] - cs.pos[2]) < 32 && closeShotDist(b.pos[0], b.pos[2]) >= Math.hypot(b.pos[0] - cs.pos[0], b.pos[2] - cs.pos[2]) - 1e-6;
    const mesh = buildPlaqueRelief(plaques, mine);
    if (!mesh) continue;
    mesh.castShadow = false;
    mesh.userData.closeShot = cs;
    root.add(mesh);
    reliefs.push(mesh);
  }
  if (reliefs.length) {
    const upd = (cam) => { const cs = nearClose(cam.position); for (const m of reliefs) m.visible = !!cs && (TEST || m.userData.closeShot === cs); };
    engine.onShot(() => upd(engine.camera));
    engine.onLodLock?.((lc) => upd(lc));
    upd(engine.camera);
    stats.plaqueRelief = reliefs.map((m) => m.userData.tris);
  }

  for (const set of Object.values(sets)) set.attach(engine, root);
  engine.add(root);
  for (const [k, set] of Object.entries(sets)) stats[k] = set.count;
  stats.plaque = plaques.count;
  const ms = Math.round(performance.now() - t0);
  engine.registry.props = { stats, sets, plaques: plaques.texts, plaqueAtlas: { pages: plaques.pages.length, assignments: plaques.assignments }, buildMs: ms };
  let tris = plaques.tris + reliefs.reduce((a, m) => a + (m.visible ? m.userData.tris : 0), 0);
  for (const set of Object.values(sets)) tris += set.tris();
  console.log(`[props] built in ${ms} ms (${q.name}); ${JSON.stringify(stats)}; shot tris ${(tris / 1e3).toFixed(0)}k`);
}

// ------------------------------------------------------------------ 世界测试：真实地形 + 景区 + 本模块
// --test props --params "world=1&mods=terrain,water,jiuzhou,fuhai" --view n
async function worldTest(engine) {
  for (const o of engine.scene.children) if (o.name === 'testGround') o.visible = false;
  const mods = (engine.params.get('mods') || 'terrain,water,jiuzhou,fuhai,xiyanglou,rockery,vegetation,flora').split(',').filter(Boolean);
  for (const name of mods) {
    try { const m = await import(`./${name}.js`); await m.build(engine); } catch (e) { console.error(`[props] test: ${name} 构建失败`, e.stack || e); }
  }
  await build(engine);
  const S = engine.slots;
  const view = (s, dist, h, side = 0, fov = 40, th = 1.2) => {
    if (!s) return { pos: [0, 50, 50], target: [0, 0, 0], fov };
    const f = (s.facing ?? 180) * D2R, dir = [Math.sin(f), -Math.cos(f)];
    const [x, y, z] = s.pos;
    return { pos: [x + dir[0] * dist - dir[1] * side, y + h, z + dir[1] * dist + dir[0] * side], target: [x, y + th, z], fov };
  };
  const mid = (a, b) => (a && b ? { ...a, pos: a.pos.map((v, i) => (v + b.pos[i]) / 2) } : a);
  const find = (k, fn) => (S[k] || []).filter(fn);
  const tri = find('urn', (s) => s.site === '正大光明' && s.tag === 'tripod');
  const lions = find('lion', (s) => s.site === '正大光明');
  const tri9 = find('urn', (s) => s.site === '九州清晏' && s.tag === 'tripod');
  const st = find('statue', () => true);
  const boats = find('boat', () => true);
  const hang = find('lantern', (s) => s.tag === 'hall');
  const pl = find('plaque', (s) => s.building === '正大光明');
  const views = [
    view(mid(tri[0], tri[1]), 26, 6, 9, 45, 1.5),      // 0 正大光明月台：鼎、鹤、日晷、嘉量
    view(mid(lions[0], lions[1]), 9, 2.2, 3, 45, 1.6), // 1 出入贤良门石狮
    view(mid(lions[2], lions[3]), 12, 2.5, 4, 45, 1.8),// 2 大宫门石狮
    view(mid(tri9[0], tri9[1]), 18, 5, 6, 45, 1.5),    // 3 九州清晏
    view(mid(st[0], st[2]), 16, 5, 5, 45, 1.5),        // 4 方壶胜境铜鹤铜鹿
    view(boats[0], 16, 6, 10, 40, 0.5),                 // 5 蓬岛画舫
    view(boats[3], 22, 8, 12, 40, 0.5),                 // 6 方壶龙舟
    view(hang[10], 7, 0.5, 2, 45, -0.3),                // 7 宫灯
    view(pl[0], 7, -2.5, 0, 35, 0),                     // 8 匾额
  ];
  // pv=x,y,z,tx,ty,tz,fov：自定义机位（替换第 0 个视角）
  const pv = engine.params.get('pv');
  if (pv) { const a = pv.split(',').map(Number); views[0] = { pos: a.slice(0, 3), target: a.slice(3, 6), fov: a[6] || 40 }; }
  return { views };
}

// ------------------------------------------------------------------ 独立测试场景
export async function test(engine) {
  const P = engine.params;
  if (P.get('world')) return worldTest(engine);
  const set = P.get('set') || 'all';
  setForceClose(!!P.get('close'));
  const slots = engine.slots;
  const add = (k, s) => (slots[k] ||= []).push(s);
  // 一排陈设：x 方向排开，面朝 +Z（罗盘 180）
  add('lion', { pos: [-3.2, 0, 0], facing: 180, size: 1, site: 't', tag: 'lion' });
  add('lion', { pos: [-0.8, 0, 0], facing: 180, size: 1, site: 't', tag: 'lion' });
  add('lantern', { pos: [1.4, 0, 0], facing: 180, size: 1, tag: 'stone_lantern', site: 't' });
  add('urn', { pos: [3.2, 0, 0], facing: 180, size: 1.0, tag: 'tripod', site: 't' });
  add('urn', { pos: [5.0, 0, 0], facing: 180, size: 1.0, tag: 'censer', site: 't' });
  add('urn', { pos: [6.6, 0, 0], facing: 180, size: 1.0, tag: 'crane', site: 't' });
  add('statue', { pos: [8.4, 0, 0], facing: 180, size: 1.5, kind: 'deer', site: 't' });
  add('lantern', { pos: [-5, 3.2, 1.5], facing: 180, tag: 'hall' });
  add('plaque', { pos: [-5.5, 2.4, -1.0], facing: 180, size: [2.4, 0.86], building: '正大光明', site: 't' });
  add('plaque', { pos: [-5.5, 1.2, -1.0], facing: 180, size: [2.0, 0.72], building: '九州清晏', site: 't' });
  add('boat', { pos: [0, 0, 14], facing: 90, size: 9, kind: 'pleasure' });
  add('boat', { pos: [0, 0, 20], facing: 90, size: 10, kind: 'dragon' });
  add('boat', { pos: [12, 0, 16], facing: 60, size: 6, kind: 'skiff' });
  // 日晷 / 嘉量 / 太平缸 直接放
  TEST = true;
  await build(engine);
  const R = engine.registry.props.sets;
  R.sundial.add(place(10.5, 0, 0, 180, 2.1), 2.1);
  R.jialiang.add(place(12.5, 0, 0, 180, 2.0), 2.0);
  R.vat.add(place(14.5, 0, 0, 180, 1.0), 1.0);
  for (const k of ['sundial', 'jialiang', 'vat']) { if (!R[k].meshes.length) R[k].attach(engine, engine.scene.getObjectByName('props')); else R[k].update(engine.camera, engine.height); }
  void set;
  return {
    views: [
      { pos: [5, 2.2, 11], target: [5, 1.0, 0], fov: 50 },        // 0 全排
      { pos: [-2.0, 1.6, 3.4], target: [-2.0, 1.4, 0], fov: 45 },  // 1 石狮近景
      { pos: [2.3, 1.7, 3.0], target: [2.3, 1.1, 0], fov: 45 },    // 2 石灯 + 鼎
      { pos: [6.5, 1.6, 3.2], target: [6.5, 1.1, 0], fov: 45 },    // 3 香炉 / 鹤 / 鹿
      { pos: [12.5, 1.8, 4.2], target: [12.5, 1.0, 0], fov: 45 },  // 4 日晷 / 嘉量 / 缸
      { pos: [-5.5, 2.0, 3.0], target: [-5.5, 2.0, -1], fov: 45 }, // 5 匾额 + 宫灯
      { pos: [-6, 5, 30], target: [4, 0, 16], fov: 45 },           // 6 船
      { pos: [-4.6, 3.4, 3.0], target: [-5, 3.3, 1.5], fov: 40 },  // 7 宫灯近景
      { pos: [6.6, 2.4, 2.6], target: [6.6, 1.5, 0], fov: 40 },    // 8 铜鹤近景
    ],
  };
}
