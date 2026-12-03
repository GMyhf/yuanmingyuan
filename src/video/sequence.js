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

// perf r4（定稿）：按 COMPOSITION.md §6.2 导演的运镜建议编排，11 段合计 66 s − 10 × 0.8 s 交叉溶解 = 58 s。
// 原则（导演）：每段中点为定稿构图；四十景图镜头"缓推 + 微降"或横移，不做大角度摇；西洋楼镜头幅度在几米以内；
// 镜头 4 东岛贴右缘，横移只向左。段间交叉溶解 XFADE 秒（tools/render-video.mjs --transition fadeblack 可改为
// 经黑场），片头淡入、片尾淡出。
// 4K high spp16 实测约 4.4 s/帧（M4 Max，不含帧间休息），整片 1980 帧 ≈ 2.4 h（默认帧间休息 1.5 s 时 ≈ 3.3 h）。
// perf r5 复测（第 4 段镜头 3、2 s 片段、其他代理同时占 GPU）：5.2 s/帧渲染 + 1.5 s 休息 = 6.7–6.9 s/帧
// → 整片约 3.7 h（--rest 0 约 2.9 h）；PNG 帧 19.6 MB/帧 ≈ 39 GB；h265 CRF 18 母版约 15.8 MB/s ≈ 0.9 GB，1080p 版约 0.15 GB。
export const SEQUENCE = [
  { shot: 11, dur: 8.0, time: 0, move: { dolly: 80, crane: -20, pan: -2 }, ease: 'inout' }, // 开场：东北高空缓推下降，三园同框
  { shot: 1, dur: 6.0, time: 0, move: { dolly: 16, crane: -5 }, ease: 'linear' },            // 沿视线推向出入贤良门与正殿
  { shot: 2, dur: 6.0, time: 0, move: { truck: 16, tilt: 0.5 }, ease: 'linear' },            // 前湖上空自左向右横移，远山浮现
  { shot: 3, dur: 6.0, time: 0, move: { dolly: 10, crane: -3 }, ease: 'linear' },            // 向上下天光缓推微降，楼后土山视差
  // director r6：定稿构图里东岛已贴右缘（x≈0.99）。原 orbit 5 + truck −6 在段尾把相机移向左（西），画面内容右移，东岛被右框切掉。
  // 改为相机向右（东）环绕 + 横移：段尾横移把东岛往左带，正好抵消推近放大造成的外扩；段首则是后拉收缩抵消横移外扩。
  // 横移量取 ≈ 0.5 × 推近量（距岛约 150 m、半画宽约 76 m 时两者在右缘处等效）。
  { shot: 4, dur: 6.0, time: 0, move: { orbit: -4, truck: 4, dolly: 8 }, ease: 'linear' },   // 绕蓬岛小幅环绕推近（自西向东），东岛始终在画内
  { shot: 5, dur: 6.0, time: 0, move: { dolly: 12, crane: -4 }, ease: 'linear' },            // 推向方壶水中三亭
  { shot: 6, dur: 5.5, time: 0, move: { dolly: 5, crane: -1 }, ease: 'linear' },             // 隔南湖缓推谐奇趣
  { shot: 7, dur: 5.0, time: 0, move: { crane: 3, tilt: -1 }, ease: 'linear' },              // 万花阵俯瞰缓升
  { shot: 8, dur: 5.5, time: 0, move: { truck: -4, crane: 0.5 }, ease: 'linear' },           // 沿生肖池横移
  // perf r5：xiyanglou r5 把镜头 10 机位抬高并贴到大水法石龛前（"不能再退"）。段首相对定稿机位后退 dolly/2，
  // 所以推进幅度 3 → 1.6 m（段首约回到 r3 机位处），另加 crane −1.5 让平台在推进中略微展开
  { shot: 10, dur: 5.0, time: 0, move: { dolly: 1.6, crane: -1.5 }, ease: 'linear' },        // 远瀛观缓推微降
  { shot: 9, dur: 7.0, time: 0, move: { dolly: -6, tilt: 1 }, ease: 'out' },                 // 大水法后拉收尾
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
