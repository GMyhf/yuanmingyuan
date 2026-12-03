// The 1-minute showcase: eleven segments, one per shot, each a slow cinematic camera move
// that passes through the exact reference framing at the middle of the segment (u = 0.5).
// Moves are in METRES / DEGREES relative to the shot camera (forward = toward the target):
//   dolly: + forward      truck: + to the right      crane: + up
//   pan / tilt: degrees (+ right / + up)            zoom: relative fov change (-0.05 = 5 % tighter)
//   orbit: degrees around the target (vertical axis)
//   focus: [from, to] metres for a depth-of-field pull (needs dof.aperture on the shot)
// Segments overlap by XFADE seconds (cross-dissolves are done by ffmpeg in tools/render-video.mjs).
export const FPS = 30;
export const XFADE = 0.8;      // seconds of cross-dissolve between consecutive segments
export const SHUTTER = 0.5;    // 180° shutter: motion blur over half the frame interval

// perf r3：按 11 个定稿镜头重排，约 61 s（各段时长之和 69 s − 10 次 0.8 s 交叉溶解）。
// 叙事：全园鸟瞰开场 → 宫门中轴（正大光明、九州清晏）→ 后湖（上下天光）→ 福海（蓬岛瑶台、方壶胜境）
// → 西洋楼（谐奇趣、万花阵、海晏堂、远瀛观）→ 大水法收尾。
// 运镜幅度按机位距离给：远景（11、2、4、5）几十米，近景（6–10）几米；每段中点正好是定稿构图。
export const SEQUENCE = [
  { shot: 11, dur: 8.0, time: 0, move: { dolly: 70, crane: -18, pan: -2 }, ease: 'inout' }, // 东北高空缓缓推近、下降
  { shot: 1, dur: 6.5, time: 0, move: { dolly: 14, crane: -4 }, ease: 'linear' },            // 大宫门外推向出入贤良门
  { shot: 2, dur: 6.5, time: 0, move: { truck: 14 }, ease: 'linear' },                        // 前湖上空横移看九州清晏
  { shot: 3, dur: 6.0, time: 0, move: { dolly: 8, crane: -2 }, ease: 'linear' },              // 后湖北岸推向上下天光
  { shot: 4, dur: 6.0, time: 0, move: { orbit: 5 }, ease: 'linear' },                         // 绕蓬岛瑶台
  { shot: 5, dur: 6.0, time: 0, move: { dolly: 10, crane: -3 }, ease: 'linear' },             // 方壶胜境
  { shot: 6, dur: 6.0, time: 0, move: { dolly: 5 }, ease: 'linear' },                         // 隔南湖望谐奇趣
  { shot: 7, dur: 5.5, time: 0, move: { crane: 3, tilt: -1 }, ease: 'linear' },               // 万花阵俯瞰
  { shot: 8, dur: 6.0, time: 0, move: { truck: -4, crane: 0.5 }, ease: 'linear' },            // 海晏堂西立面、十二生肖
  { shot: 10, dur: 5.5, time: 0, move: { dolly: 3 }, ease: 'linear' },                        // 远瀛观
  { shot: 9, dur: 7.0, time: 0, move: { dolly: -6, tilt: 1 }, ease: 'out' },                  // 大水法：后拉收尾
];

export function totalDuration() {
  return SEQUENCE.reduce((s, g) => s + g.dur, 0) - XFADE * (SEQUENCE.length - 1);
}

const easeFns = {
  linear: (u) => u,
  inout: (u) => u * u * (3 - 2 * u),
  out: (u) => 1 - (1 - u) * (1 - u),
};

/** camera {pos, target, fov, dof?} for a segment at normalised time u ∈ [0,1] */
export function cameraAt(shot, seg, u) {
  const e = (easeFns[seg.ease] || easeFns.linear)(Math.min(1, Math.max(0, u))) - 0.5; // −0.5 … +0.5, 0 = reference framing
  const m = seg.move || {};
  const P = shot.pos.slice(), T = shot.target.slice();
  let fx = T[0] - P[0], fy = T[1] - P[1], fz = T[2] - P[2];
  const dist = Math.hypot(fx, fy, fz); fx /= dist; fy /= dist; fz /= dist;
  // right = forward × up(0,1,0) ; camera up = right × forward
  let rx = -fz, rz = fx; const rl = Math.hypot(rx, rz) || 1; rx /= rl; rz /= rl;
  const ux = -rz * fy, uy = rz * fx - rx * fz, uz = rx * fy; // (r × f)
  const add = (v, k) => { P[0] += v[0] * k; P[1] += v[1] * k; P[2] += v[2] * k; T[0] += v[0] * k; T[1] += v[1] * k; T[2] += v[2] * k; };
  if (m.orbit) {
    const a = (m.orbit * e * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
    const dx = P[0] - T[0], dz = P[2] - T[2];
    P[0] = T[0] + dx * c - dz * s; P[2] = T[2] + dx * s + dz * c;
  }
  if (m.dolly) add([fx, fy, fz], m.dolly * e);
  if (m.truck) add([rx, 0, rz], m.truck * e);
  if (m.crane) add([0, 1, 0], m.crane * e);
  // pan / tilt: rotate the target around the camera position
  if (m.pan || m.tilt) {
    let dx = T[0] - P[0], dy = T[1] - P[1], dz = T[2] - P[2];
    const d = Math.hypot(dx, dy, dz);
    let yaw = Math.atan2(dx, -dz), pitch = Math.asin(dy / d);
    yaw += ((m.pan || 0) * e * Math.PI) / 180;
    pitch += ((m.tilt || 0) * e * Math.PI) / 180;
    T[0] = P[0] + Math.sin(yaw) * Math.cos(pitch) * d;
    T[1] = P[1] + Math.sin(pitch) * d;
    T[2] = P[2] - Math.cos(yaw) * Math.cos(pitch) * d;
  }
  void ux; void uy; void uz;
  const fov = (shot.fov ?? 40) * (1 + (m.zoom || 0) * e * 2);
  let dof = shot.dof ? { ...shot.dof } : null;
  if (dof && m.focus) dof.focus = m.focus[0] + (m.focus[1] - m.focus[0]) * (e + 0.5);
  return { pos: P, target: T, fov, dof };
}
