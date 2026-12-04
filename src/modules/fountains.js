// FOUNTAINS：十二生肖兽首铜像（海晏堂）、"猎犬逐鹿"铜像（大水法）、喷泉水柱 / 水花 / 水雾 / 白沫、喷泉池水面。
// 读取 xiyanglou 推送的 engine.slots（按 tag 归类，也接受 engine.slots.<tag> 数组）：
//   zodiac { pos:[x,y,z], facing:度, size:像高(m，默认 1.6), index:0..11 }   pos = 坐像底面（台面）中心
//   jet    { pos, dir:[x,y,z], height:m, kind:'vertical'|'arc'|'spray'|'tier', pool?, radius? }
//   deer / hound { pos, facing, size:像高(m，鹿含角 ≈ 2.0、犬 ≈ 1.0), variant? }
//   pool   { name, outline:[[x,z]...], level }
// 缺失的 slots 静默跳过。生肖口中若没有对应的 jet，会自动补一股细流射向池心（正午十二兽齐喷）。
// 重型雕塑网格经 loadOrBuild 缓存：`node tools/bake.mjs fountains`（在渲染节点上执行）。
import * as THREE from 'three';
import { zodiacBronze } from '../fountain/bronze.js';
import { marbleMaterial } from '../materials/marble.js';
import { zodiacGeometries, ZODIAC, ZODIAC_CN, ZODIAC_TOP } from '../sculpt/zodiac.js';
import { animalGeometry } from '../sculpt/animals.js';
import { solveJet, buildStreams, setStreamTime, setPixelScale, J_FLIPPED } from '../fountain/jets.js';
import { SprayBuilder } from '../fountain/spray.js';
import { poolSurface, setPoolTime } from '../fountain/pool.js';
import { headingToRotY } from '../world/layout.js';
import { SHOTS, CLOSE_SHOTS } from '../world/shots.js';

const ZODIAC_H = ZODIAC_TOP;      // 名义坐像高（头顶）
const DEER_H = 1.95, HOUND_H = 0.98;

/** 按 tag 收集 slots（兼容 slots.<tag> 数组与带 tag 的任意数组） */
export function slotsByTag(engine, tag) {
  const out = new Set();
  for (const [k, arr] of Object.entries(engine.slots || {})) {
    if (!Array.isArray(arr)) continue;
    for (const s of arr) if (s && (s.tag === tag || (k === tag && !s.tag))) out.add(s);
  }
  return [...out];
}

/** 以仰角 elev（弧度）从 p 射中 target 的初速度方向与速度；够不着时返回 null */
function aimAt(p, target, elev) {
  const dx = target[0] - p[0], dz = target[2] - p[2], dy = target[1] - p[1];
  const d = Math.hypot(dx, dz);
  const c = Math.cos(elev), t = Math.tan(elev);
  const den = 2 * c * c * (d * t - dy);
  if (d < 0.05 || den <= 0) return null;
  const v = Math.sqrt((9.81 * d * d) / den);
  return { dir: [(dx / d) * c, Math.sin(elev), (dz / d) * c], speed: v };
}
function poolCentroid(p) { let x = 0, z = 0; for (const q of p.outline) { x += q[0]; z += q[1]; } return [x / p.outline.length, p.level, z / p.outline.length]; }

/**
 * 兼容：xiyanglou 的 place() 若没有把 jet.hit 从建筑局部坐标转到世界坐标（离喷口远得离谱），
 * 按 registry.xiyanglou.buildings 里该建筑的中心与朝向把 hit 的水平位置转回世界；
 * 高度取落点附近下一级跌水喷口的高度（同一条跌水栏的下一级水槽），找不到时按已修正各级的典型落差。
 * hit 已是世界坐标时不动。
 */
function fixLocalHits(slots, engine) {
  const B = engine.registry?.xiyanglou?.buildings;
  if (!B) return;
  const bad = [];
  slots.forEach((s, i) => { if (s.hit && Math.hypot(s.hit[0] - s.pos[0], s.hit[1] - s.pos[1], s.hit[2] - s.pos[2]) > 8) bad.push(slots[i] = { ...s }); });   // 复制，不改共享的 slot
  if (!bad.length) return;
  const drops = [], late = [];
  let fixed = 0;
  for (const s of bad) {
    let bld = null;
    for (const b of Object.values(B)) if (s.pos[0] > b.min[0] - 1 && s.pos[0] < b.max[0] + 1 && s.pos[2] > b.min[2] - 1 && s.pos[2] < b.max[2] + 1) { bld = b; break; }
    if (!bld) continue;
    const r = headingToRotY(bld.heading ?? 180), c = Math.cos(r), sn = Math.sin(r);
    const hx = s.hit[0] * c + s.hit[2] * sn + bld.center[0], hz = -s.hit[0] * sn + s.hit[2] * c + bld.center[1];
    if (Math.hypot(hx - s.pos[0], hz - s.pos[2]) > 3) continue;
    let best = null, bd = 1.0;
    for (const o of slots) {
      if (o === s || o.pos[1] >= s.pos[1] - 0.01) continue;
      const d = Math.hypot(o.pos[0] - hx, o.pos[2] - hz);
      if (d < bd) { bd = d; best = o; }
    }
    if (best) { s.hit = [hx, best.pos[1] + 0.02, hz]; drops.push(s.pos[1] - s.hit[1]); fixed++; }
    else late.push([s, hx, hz]);
  }
  drops.sort((a, b) => a - b);
  const dm = drops.length ? drops[drops.length >> 1] : 0.25;
  for (const [s, hx, hz] of late) { s.hit = [hx, s.pos[1] - dm, hz]; fixed++; }
  if (fixed) console.log(`[fountains] 跌水 hit 由建筑局部坐标转回世界：${fixed} 股`);
}

/** 到最近镜头机位的距离（选 LOD） */
function shotDist(p) {
  let d = Infinity;
  for (const s of SHOTS) d = Math.min(d, Math.hypot(s.pos[0] - p[0], s.pos[1] - p[1], s.pos[2] - p[2]));
  return d;
}
/** r7：到最近近景机位（CLOSE_SHOTS，12 起）的距离。只用来多挂精模档位，不影响散布与随机序列 */
function closeDist(p) {
  let d = Infinity;
  for (const s of CLOSE_SHOTS) d = Math.min(d, Math.hypot(s.pos[0] - p[0], s.pos[1] - p[1], s.pos[2] - p[2]));
  return d;
}

// LOD 切换距离（m，按 1.6 m 坐像；更大的像按比例放远）。LOD0 只在镜头 NEAR0 以内加载。
const LOD_DIST = [0, 9, 32];
const LOD_FAR = 420;
// r5：切换距离按输出分辨率放大（LOD_DIST 按 941 px 高定的；4K 下同样距离的像占 2.3 倍像素，
// 按 (高/941)^0.75 放远，最多 ×2）——镜头 8 的 4K 里生肖走 LOD1（衣褶、手指可见），而不是 LOD2 的粗模
let LOD_K = 1;
function lodLevels(pos, sc, hi) {
  // r7：近景机位也参与选档（THREE.LOD 按相机距离自动切换；镜头 1–11 的机位离这些像都在 LOD0 门限外，画面不变）
  const d = Math.min(shotDist(pos), closeDist(pos)) / sc / LOD_K;
  if (d < (hi ? 12 : 9)) return [0, 1, 2];
  if (d < 60) return [1, 2];
  return [2];
}

/** 石雕袍身：烘焙的 aux.w（錾刻用的 255）对汉白玉材质是"砌缝"标记，换成 0；aux.z 给一点雨渍源 */
const _stoneBodies = new WeakMap();
function stoneBody(geo) {
  if (_stoneBodies.has(geo)) return _stoneBodies.get(geo);
  const g = geo.clone();
  const a = geo.attributes.aux;
  if (a) {
    const arr = new Uint8Array(a.array);
    for (let i = 0; i < arr.length; i += 4) { arr[i] *= 0.6; arr[i + 2] = arr[i] * 0.6; arr[i + 3] = 0; }   // 凹腔减弱：锐利的袖口不描黑边
    g.setAttribute('aux', new THREE.BufferAttribute(arr, 4, true));
  }
  _stoneBodies.set(geo, g);
  return g;
}

let MATS = null;
function mats(engine) {
  const dbg = Number(engine?.params?.get('engDebug') || 0);
  // 兽首：新铸打磨的红铜（偏暗、低饱和，凹处积黑）；袍身石雕；鹿犬为铸铜，带少量铜绿
  MATS ||= {
    head: zodiacBronze({ name: 'zodiacHead', color: new THREE.Color(0.40, 0.235, 0.125), dark: new THREE.Color(0.05, 0.03, 0.018), roughness: 0.36, wear: 0.6, patina: 0.03, engrave: 0.00022, debug: dbg }),
    // r7：LOD0（只在近景机位附近出现）用近景版：凹处青绿铜锈、凸处磨亮、水垢流痕、铸造气孔，錾刻略深
    headNear: zodiacBronze({ name: 'zodiacHeadNear', near: true, color: new THREE.Color(0.40, 0.235, 0.125), dark: new THREE.Color(0.05, 0.03, 0.018), roughness: 0.36, wear: 0.6, patina: 0.03, engrave: 0.0003, debug: dbg }),
    // 袍身为石雕（史载兽首铜铸、人身石雕）：汉白玉雕刻件，衣褶缝里积灰
    body: marbleMaterial({ variant: 'hanbaiyuCarved', seed: 7.3, overrides: { streaks: 0.2, chips: 0.1 } }),
    animal: zodiacBronze({ name: 'fountainAnimal', color: new THREE.Color(0.5, 0.3, 0.15), dark: new THREE.Color(0.12, 0.08, 0.04), roughness: 0.5, wear: 0.7, patina: 0.22, engrave: 0.0003 }),
  };
  return MATS;
}

function place(obj, pos, facing, s) {
  obj.position.set(pos[0], pos[1], pos[2]);
  obj.rotation.y = headingToRotY(facing ?? 0);
  obj.scale.setScalar(s);
  obj.updateMatrixWorld(true);
  return obj;
}
const toWorld = (obj, p) => new THREE.Vector3(...p).applyMatrix4(obj.matrixWorld).toArray();
const dirWorld = (obj, d) => new THREE.Vector3(...d).transformDirection(obj.matrixWorld).toArray();

/**
 * 主体构建（build 与 test 共用）。返回统计。
 * opts.lod：强制 LOD（test 近景用 0）
 */
export async function buildFountains(engine, S, opts = {}) {
  const t0 = performance.now();
  const q = engine.quality;
  const hi = q.detail >= 1;
  const M = mats(engine);
  const rng = engine.rng('fountains');
  const stats = { zodiac: 0, animals: 0, jets: 0, particles: 0, tris: 0 };
  LOD_K = Math.min(2, Math.max(1, Math.pow((engine.height || 941) / 941, 0.75)));
  const group = new THREE.Group();
  group.name = 'fountains';
  const pools = S.pool || [];
  const jetSlots = (S.jet || []).slice();
  const autoJets = [];

  // ---------------------------------------------------------------- 十二生肖
  // 距离 LOD（THREE.LOD，渲染器按相机距离自动切换）：
  //   LOD0（近景，仅当某个镜头 / 测试视角在 NEAR0 以内才加载）→ LOD1（中景）→ LOD2（远景 ~2 万三角形）→ 超出 FAR 隐藏
  const zGeo = new Map();
  const getZ = async (i, lod) => { const k = i + '|' + lod; if (!zGeo.has(k)) zGeo.set(k, await zodiacGeometries(i, lod)); return zGeo.get(k); };
  for (const z of S.zodiac || []) {
    const idx = ((z.index ?? 0) % 12 + 12) % 12;
    const sc = (z.size ?? 1.6) / 1.6;
    const lvls = opts.lod != null ? [opts.lod] : lodLevels(z.pos, sc, hi);
    const o = new THREE.LOD();
    o.name = 'zodiac:' + ZODIAC_CN[idx];
    let G0 = null;
    for (const l of lvls) {
      const G = await getZ(idx, l);
      G0 ||= G;
      const g = new THREE.Group();
      g.add(new THREE.Mesh(G.head, l === 0 ? M.headNear : M.head), new THREE.Mesh(stoneBody(G.body), M.body));
      o.addLevel(g, LOD_DIST[l] * sc * LOD_K * (opts.lod != null ? 0 : 1));
    }
    if (opts.lod == null) o.addLevel(new THREE.Object3D(), LOD_FAR * sc);
    place(o, z.pos, z.facing, (z.size ?? 1.6) / ZODIAC_H);
    group.add(o);
    stats.zodiac++;
    stats.tris += (G0.head.index.count + G0.body.index.count) / 3;
    const G = G0;
    // 口中喷水：没有就补一股
    const mouth = toWorld(o, G.spout);
    // xiyanglou 给的喷口若在像前 1 m 内，挪到真实的嘴部（水从口中吐出，而不是悬空冒出）
    let near = false;
    for (let k = 0; k < jetSlots.length; k++) {
      const j = jetSlots[k];
      if (Math.hypot(j.pos[0] - mouth[0], j.pos[1] - mouth[1], j.pos[2] - mouth[2]) < 1.0) { jetSlots[k] = { ...j, pos: mouth, radius: j.radius ?? 0.016 * sc }; near = true; }
    }
    if (!near && z.spout !== false) {
      const d = dirWorld(o, G.spoutDir);
      // 射向前方池中：目标 = 正前方 1.4 倍像高处（不超过池心）的水面
      const hd = Math.hypot(d[0], d[2]) || 1;
      const pool = pools.find((p) => p.name === z.pool);
      const lvl = pool ? pool.level : z.pos[1] - 0.4;
      let reach = 2.2 * sc;
      if (pool) { const c = poolCentroid(pool); reach = Math.min(reach, Math.max(0.6, Math.hypot(c[0] - mouth[0], c[2] - mouth[2]))); }
      const aim = aimAt(mouth, [mouth[0] + (d[0] / hd) * reach, lvl, mouth[2] + (d[2] / hd) * reach], 0.5);
      autoJets.push({ pos: mouth, dir: aim ? aim.dir : [d[0] / hd * 0.87, 0.5, d[2] / hd * 0.87], speed: aim ? aim.speed : 3.0, height: 0.15, kind: 'arc', pool: z.pool, radius: 0.016 * sc });
    }
  }

  // ---------------------------------------------------------------- 逐鹿：鹿与猎犬
  const animals = [...(S.deer || []).map((s) => ['deer', s]), ...(S.hound || []).map((s) => ['hound', s])];
  let hv = 0;
  for (const [kind, s] of animals) {
    const variant = kind === 'hound' ? (s.variant ?? hv++) % 3 : 0;
    const H0 = kind === 'deer' ? DEER_H : HOUND_H;
    const sc = (s.size ?? H0) / H0 * (kind === 'deer' ? 1.2 : 0.6);   // LOD 距离按像的大小缩放（生肖 1.6 m 为 1）
    const lvls = opts.lod != null ? [opts.lod] : lodLevels(s.pos, sc, hi);
    const m = new THREE.LOD();
    m.name = kind;
    let A = null;
    for (const l of lvls) {
      const Al = await animalGeometry(kind, variant, l);
      A ||= Al;
      m.addLevel(new THREE.Mesh(Al.geo, M.animal), LOD_DIST[l] * sc * LOD_K * (opts.lod != null ? 0 : 1));
    }
    if (opts.lod == null) m.addLevel(new THREE.Object3D(), LOD_FAR * sc);
    place(m, s.pos, s.facing, (s.size ?? H0) / H0);
    group.add(m);
    stats.animals++;
    stats.tris += A.geo.index.count / 3;
    const mouth = toWorld(m, A.spout);
    const near = jetSlots.some((j) => Math.hypot(j.pos[0] - mouth[0], j.pos[1] - mouth[1], j.pos[2] - mouth[2]) < 0.8);
    if ((kind === 'deer' || !near) && s.spout !== false) {   // 鹿的水柱束不看口边有没有 slot 喷口
      const d = dirWorld(m, A.spoutDir);
      const hd = Math.hypot(d[0], d[2]) || 1;
      if (kind === 'deer') {
        // r6 补：ref9（大水法铜版画）鹿身后是一束高过石龛中部的水柱，原来只有口中 2.6 m 的细喷，
        // 在鹿角那 8 股散喷里读不出来。改成鹿角后方（颈背上方，从镜头看在鹿身后）一束竖喷：
        // 中央主柱约 1.55 倍鹿高（顶落在石龛券洞内，不压券口），周围 4 股矮一些的副柱（错落的顶在主柱半腰散开），略向鹿后倾，水落在鹿身后的池里。
        const k = (s.size ?? DEER_H) / DEER_H, H = s.size ?? DEER_H;
        const back = dirWorld(m, [0, 0, -1]);
        const c0 = toWorld(m, [0, 1.85, 0.4]);
        autoJets.push({ pos: c0, dir: [back[0], 1, back[2]], height: 1.55 * H, kind: 'vertical', pool: s.pool, radius: 0.03 * Math.sqrt(k) });
        for (let i = 0; i < 4; i++) {
          const a = (i / 4) * Math.PI * 2 + 0.6;
          const p = toWorld(m, [Math.cos(a) * 0.075, 1.83, 0.4 + Math.sin(a) * 0.075]);
          autoJets.push({ pos: p, dir: [back[0] + (p[0] - c0[0]) * 3, 1, back[2] + (p[2] - c0[2]) * 3], height: H * (0.95 + 0.25 * ((i * 7) % 4) / 3), kind: 'vertical', pool: s.pool, radius: 0.02 * Math.sqrt(k) });
        }
      } else {
        // 猎犬：水柱射向鹿身（找最近的鹿），射中后落入池中
        let tgt = null, best = Infinity;
        for (const dd of S.deer || []) { const dist = Math.hypot(dd.pos[0] - mouth[0], dd.pos[2] - mouth[2]); if (dist < best) { best = dist; tgt = dd; } }
        const aim = tgt ? aimAt(mouth, [tgt.pos[0], tgt.pos[1] + 0.9 * (tgt.size ?? DEER_H) / DEER_H, tgt.pos[2]], 0.55) : null;
        const hit = tgt ? [tgt.pos[0], tgt.pos[1] + 0.9 * (tgt.size ?? DEER_H) / DEER_H, tgt.pos[2]] : null;
        autoJets.push({ pos: mouth, dir: aim ? aim.dir : [d[0] / hd * 0.8, 0.6, d[2] / hd * 0.8], speed: aim ? aim.speed : 4.2, height: 0.5, kind: 'arc', pool: s.pool, radius: 0.012, hit, hitR: 0.15 * (tgt?.size ?? DEER_H) / DEER_H, hitFoam: false });
      }
    }
  }

  // ---------------------------------------------------------------- 水柱
  fixLocalHits(jetSlots, engine);
  const all = jetSlots.concat(autoJets);
  const jets = all.map((s, i) => solveJet(s, pools, rng.random() * 6.28 + i * 0.37));
  stats.jets = jets.length;
  if (J_FLIPPED) console.log(`[fountains] ${J_FLIPPED} 股抛物线水流原方向落在池外，已转向池心`);
  // 水柱细分按到最近镜头的距离（测试场景全按近景）
  const jetLod = opts.lod != null ? null : (J) => { const d = shotDist(J.p0); return d < 45 ? 1 : d < 130 ? 0.6 : 0.35; };
  const streams = buildStreams(jets, engine, jetLod);
  if (streams) { group.add(streams); stats.tris += streams.geometry.index.count / 3; stats.streamTris = streams.geometry.index.count / 3; }
  const spray = new SprayBuilder();
  spray.debug = Number(engine.params.get('sprayDebug') || 0);
  const dens = Math.min(1, q.density * 1.4);
  for (const J of jets) spray.addJet(J, rng.fork('jet' + J.seed.toFixed(3)), dens);
  const sprayMesh = spray.build();
  if (sprayMesh) { group.add(sprayMesh); stats.particles = spray.count; }

  // ---------------------------------------------------------------- r7 近景水体（CLOSE_SHOTS）
  // 离近景机位 NEAR_R 以内的水流：另建一份全细分的水柱网格（管 8 边、剥离细丝）替换原网格，
  // 再加一份补充水珠 / 溅水 / 碎沫。两者只在相机靠近某个近景机位（< NEAR_CAM）时显示，
  // 镜头 1–11 的机位都在 37 m 以外，看到的仍是原来的网格（随机序列独立：rng 'fountainsNear'）。
  const NEAR_R = 40, NEAR_CAM = 25;
  let sprayNear = null, streamsNear = null;
  if (opts.lod == null && streams) {
    const nearSet = new Set(jets.filter((J) => Math.min(closeDist(J.p0), closeDist(J.land)) < NEAR_R));
    if (nearSet.size) {
      streamsNear = buildStreams(jets, engine, (J) => (nearSet.has(J) ? 1.3 : jetLod(J)));
      streamsNear.name = 'fountainStreamsNear';
      streamsNear.visible = false;
      group.add(streamsNear);
      const sb = new SprayBuilder();
      sb.debug = spray.debug;
      const rngN = engine.rng('fountainsNear');
      for (const J of nearSet) sb.addJetNear(J, rngN.fork('n' + J.seed.toFixed(3)), dens);
      sprayNear = sb.build();
      if (sprayNear) { sprayNear.name = 'fountainSprayNear'; sprayNear.visible = false; group.add(sprayNear); }
      stats.nearJets = nearSet.size; stats.nearParticles = sb.count || 0; stats.nearStreamTris = streamsNear.geometry.index.count / 3;
      spray.near = sb;
    }
  }
  const setNear = (p) => {
    if (!streamsNear) return;
    const on = closeDist(p) < NEAR_CAM;
    streams.visible = !on; streamsNear.visible = on;
    if (sprayNear) sprayNear.visible = on;
  };

  // ---------------------------------------------------------------- 池水面（落水点 → 涟漪）
  for (const p of pools) {
    if (!p.outline || p.outline.length < 3 || p.surface === false) continue;
    const imps = [];
    for (const J of jets) {
      const pts = J.kind === 'spray' ? J.subs.map((s) => [J.p0[0] + s.v0[0] * s.T, J.p0[2] + s.v0[2] * s.T]) : [[J.land[0], J.land[2]]];
      const lvlOk = Math.abs(J.level - p.level) < 0.05;
      if (!lvlOk || J.hit) continue;
      const vImp = Math.sqrt(2 * 9.81 * Math.max(0.1, (J.kind === 'vertical' ? J.height : 0) + J.p0[1] - J.level));
      for (const [x, z] of pts) imps.push([x, z, Math.min(1, 0.25 + vImp * 0.06), 0.15 + vImp * 0.03]);
    }
    group.add(poolSurface(p, imps, engine));
  }

  engine.add(group);
  // 水柱、水花随时间流动（确定性：只依赖 engine.time）
  // 细线最小宽度：一个像素在单位距离处的世界尺寸
  const pixK = () => (2 * Math.tan((engine.camera.fov * Math.PI) / 360)) / engine.height;
  const setPix = () => { const k = pixK(); setPixelScale(k); if (spray.uniforms) spray.uniforms.uPixK.value = k; if (spray.near?.uniforms) spray.near.uniforms.uPixK.value = k; };
  setPix();
  engine.onShot(() => { setPix(); setNear(engine.camera.position.toArray()); });
  engine.onLodLock?.((lc) => setNear(lc.position.toArray()));
  engine.onUpdate((t) => {
    setStreamTime(t); setPoolTime(t);
    if (spray.uniforms) spray.uniforms.uTime.value = t;
    if (spray.near?.uniforms) spray.near.uniforms.uTime.value = t;
  });
  const ms = Math.round(performance.now() - t0);
  console.log(`[fountains] ${stats.zodiac} 生肖, ${stats.animals} 鹿犬, ${stats.jets} 股水 (${autoJets.length} 自动, 水柱 ${Math.round((stats.streamTris || 0) / 1000)}k 三角形), ${stats.particles} 粒子, ${Math.round(stats.tris / 1000)}k 三角形, ${ms} ms`);
  if (stats.nearJets) console.log(`[fountains] 近景水体：${stats.nearJets} 股（水柱近景版 ${Math.round(stats.nearStreamTris / 1000)}k 三角形，补充粒子 ${stats.nearParticles}），只在近景机位 ${NEAR_CAM} m 内显示`);
  engine.registry.fountains = { stats, jets: jets.map((J) => ({ kind: J.kind, p0: J.p0, land: J.land, height: J.height })) };
  return stats;
}

export async function build(engine) {
  const S = {};
  for (const tag of ['zodiac', 'jet', 'deer', 'hound', 'pool']) S[tag] = slotsByTag(engine, tag);
  if (!S.zodiac.length && !S.jet.length && !S.deer.length && !S.hound.length) {
    console.log('[fountains] 没有 slots（xiyanglou 未推送），跳过');
    return;
  }
  await buildFountains(engine, S);
}

// ------------------------------------------------------------------ 独立测试场景
/** 自造示例 slots：一排十二生肖台座 + 长池，旁边一个圆池（竖直高喷 + 莲蓬 + 涌泉），以及逐鹿组 */
export function exampleSlots() {
  const S = { zodiac: [], jet: [], deer: [], hound: [], pool: [] };
  // 十二生肖：台面 y = 0.6，面朝南（+Z）的一排，前方长池
  for (let i = 0; i < 12; i++) S.zodiac.push({ pos: [(i - 5.5) * 1.15, 0.6, 0], facing: 180, size: 1.6, index: i, pool: 'long' });
  S.pool.push({ name: 'long', outline: [[-7.6, 0.8], [7.6, 0.8], [7.6, 4.2], [-7.6, 4.2]], level: 0.25 });
  // 圆池（半径 4 m）
  const rp = [];
  for (let i = 0; i < 40; i++) { const a = (i / 40) * Math.PI * 2; rp.push([16 + Math.cos(a) * 4, 2 + Math.sin(a) * 4]); }
  S.pool.push({ name: 'round', outline: rp, level: 0.3 });
  S.jet.push({ pos: [16, 0.5, 2], dir: [0, 1, 0], height: 4.5, kind: 'vertical', pool: 'round' });
  for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; S.jet.push({ pos: [16 + Math.cos(a) * 2.4, 0.35, 2 + Math.sin(a) * 2.4], dir: [-Math.cos(a) * 0.45, 1, -Math.sin(a) * 0.45], height: 1.6, kind: 'arc', pool: 'round' }); }
  S.jet.push({ pos: [13.2, 0.4, 4.6], dir: [0, 1, 0], height: 1.0, kind: 'spray', pool: 'round' });
  S.jet.push({ pos: [18.8, 1.15, 4.6], dir: [0, 1, 0], height: 0.6, kind: 'tier', pool: 'round', radius: 0.55 });
  // 逐鹿：鹿居中，猎犬两侧围逐，池水位 0.3
  const dp = [];
  for (let i = 0; i < 40; i++) { const a = (i / 40) * Math.PI * 2; dp.push([-18 + Math.cos(a) * 6, 4 + Math.sin(a) * 3.5]); }
  S.pool.push({ name: 'deer', outline: dp, level: 0.3 });
  S.deer.push({ pos: [-18, 0.45, 3.2], facing: 180, size: 2.0, pool: 'deer' });
  const hp = [[-21.5, 4.5, 110], [-20.5, 6.2, 150], [-14.5, 4.5, 250], [-15.5, 6.2, 210], [-22.5, 2.4, 80], [-13.5, 2.4, 280]];
  hp.forEach(([x, z, f], i) => S.hound.push({ pos: [x, 0.45, z], facing: f, size: 1.0, variant: i % 3, pool: 'deer' }));
  return S;
}

export async function test(engine) {
  const S = exampleSlots();
  // 台座与池壁（简单石作，仅测试用）
  const stone = new THREE.MeshStandardMaterial({ color: 0x9c968a, roughness: 0.8 });
  const add = (geo, x, y, z) => { const m = new THREE.Mesh(geo, stone); m.position.set(x, y, z); engine.add(m); return m; };
  add(new THREE.BoxGeometry(15.2, 0.6, 1.7), 0, 0.3, -0.05);
  add(new THREE.BoxGeometry(15.6, 0.45, 0.3), 0, 0.225, 4.35);
  for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.3, 0.45, 4.0), s * 7.75, 0.225, 2.4);
  const ring = (cx, cz, rx, rz, h) => { const g = new THREE.TorusGeometry(1, 0.06, 8, 64).rotateX(Math.PI / 2); g.scale(rx, 1, rz); const m = add(g, cx, h, cz); m.scale.y = 1; return m; };
  ring(16, 2, 4.05, 4.05, 0.42); ring(-18, 4, 6.05, 3.55, 0.42);
  for (const [x, z] of [[16, 2]]) { const m = add(new THREE.CylinderGeometry(0.35, 0.5, 0.5, 24), x, 0.25, z); m.name = 'nozzleBase'; }
  add(new THREE.CylinderGeometry(0.2, 0.3, 0.8, 24), 18.8, 0.4, 4.6);
  { const g = new THREE.CylinderGeometry(0.55, 0.25, 0.25, 32); add(g, 18.8, 0.92, 4.6); }
  add(new THREE.BoxGeometry(1.2, 0.45, 0.9), -18, 0.225, 3.2);
  for (const h of S.hound) add(new THREE.BoxGeometry(0.6, 0.45, 0.9), h.pos[0], 0.225, h.pos[2]).rotation.y = headingToRotY(h.facing);
  // 池底（深色，水面下方）
  const fl = new THREE.Mesh(new THREE.PlaneGeometry(80, 30).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x3a3a36, roughness: 0.9 }));
  fl.position.set(0, 0.01, 4); engine.add(fl);
  const lod = engine.params.get('lod');
  await buildFountains(engine, S, { lod: lod !== null && lod !== undefined && lod !== '' ? Number(lod) : 0 });
  return {
    views: [
      { pos: [0, 1.7, 7.5], target: [0, 1.3, 0], fov: 55, sun: { azimuth: 150, elevation: 35 } },          // 十二生肖一排
      { pos: [-2.4, 1.75, 2.2], target: [-3.45, 1.55, 0], fov: 36, sun: { azimuth: 250, elevation: 30 } },   // 近景：虎、兔、龙（侧光看衣褶）
      { pos: [16, 2.2, 13], target: [16, 2.2, 2], fov: 50, sun: { azimuth: 210, elevation: 35 } },           // 喷泉组
      { pos: [-18, 2.0, 12.5], target: [-18, 0.9, 3.5], fov: 45, sun: { azimuth: 210, elevation: 35 } },     // 逐鹿
      { pos: [4.0, 1.75, 2.2], target: [3.45, 1.55, 0], fov: 36, sun: { azimuth: 150, elevation: 35 } },     // 近景：马羊猴
      { pos: [16, 2.4, 8.5], target: [16, 2.6, 2], fov: 42, sun: { azimuth: 210, elevation: 35 } },          // 竖直高喷近景
      { pos: [19.5, 1.4, 7.5], target: [18.8, 1.0, 4.6], fov: 40, sun: { azimuth: 210, elevation: 35 } },    // 叠落水帘近景
      { pos: [-3.7, 1.86, 0.95], target: [-4.03, 1.76, 0.0], fov: 30, sun: { azimuth: 150, elevation: 35 } },   // 7 特写：虎首（錾刻毛纹）
      { pos: [2.2, 1.5, 3.2], target: [1.2, 1.15, 0.0], fov: 34, sun: { azimuth: 250, elevation: 30 } },       // 8 中景：马、羊坐像（侧光）
      { pos: [4.62, 1.98, 1.05], target: [4.03, 1.84, 0.08], fov: 30, sun: { azimuth: 210, elevation: 32 } },   // 9 特写：鸡首（颈羽轮廓）
      { pos: [-3.7, 1.45, 1.95], target: [-4.6, 0.88, 0.25], fov: 40, sun: { azimuth: 220, elevation: 30 } },   // 10 近景：牛（支膝像的腿与袖口，侧前方）
      { pos: [3.45, 1.5, 2.15], target: [3.45, 0.86, 0.25], fov: 44, sun: { azimuth: 230, elevation: 32 } },   // 11 近景：猴、鸡盘腿的膝间与袍摆
    ],
  };
}
