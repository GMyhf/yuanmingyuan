// The showcase (v4: 17 segments, ~90 s, see SEQUENCE below): one segment per shot, each a slow cinematic camera move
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

// 成片 v4（director r7；r8 改了 17、19 的机位与 19 的运镜，见 docs/COMPOSITION.md §10；r9 在 12 之后加第 20 号「院外古松」一段，18 段、94.9 s，见 §11）：开场全园鸟瞰，之后远景与第 7 轮人眼高度近景（12–19）交替，见 docs/COMPOSITION.md §9.3。
// 18 段（r9）：远景 9 段（去掉 5 方壶胜境、10 远瀛观）+ 近景 9 段；合计 108.5 s − 17 × 0.8 s 交叉溶解 = 94.9 s（total）。（r7/r8 为 17 段、89.7 s）
// 远景沿用 v3 的运镜（每段中点 = 定稿构图）；近景幅度 0.5–3 m，以横移、推近、轻微升降为主，让前景近物与中景主体拉开视差。
// 近景机位离前景物件只有 2–8 m，相机近裁面 0.5 m：每段首尾帧都用 render-video --frames 核对过不穿模、不出画。
// v3（11 段、58 s）的机位与运镜见 git 170f25b。
// 渲染量：3255 帧（r9 加第 20 号一段 +180 帧）；按 perf r5 的 4K high spp16 实测 5.2 s/帧 + 1.5 s 帧间休息估算约 6.1 h（--rest 0 约 4.7 h），PNG 约 64 GB。
export const SEQUENCE = [
  { shot: 11, dur: 7.0, time: 0, move: { dolly: 70, crane: -18, pan: -2 }, ease: 'inout' }, // 开场：东北高空缓推下降，三园同框
  { shot: 13, dur: 6.0, time: 0, move: { dolly: 2.5 }, ease: 'linear' },                    // 近：从天上落进游廊，沿一点透视缓推，柱列依次掠过
  { shot: 1, dur: 6.0, time: 0, move: { dolly: 16, crane: -5 }, ease: 'linear' },            // 远：推向出入贤良门与正殿
  { shot: 15, dur: 6.0, time: 0, move: { truck: 1.5, crane: 0.3 }, ease: 'linear' },         // 近：月台上自左向右横移，铜鹤、铜鼎与前檐斗拱错动
  { shot: 2, dur: 6.0, time: 0, move: { truck: 16, tilt: 0.5 }, ease: 'linear' },            // 远：前湖上空自左向右横移，远山浮现
  { shot: 12, dur: 6.0, time: 0, move: { truck: -2.0, crane: 0.3 }, ease: 'linear' },        // 近：贴水面在荷丛间向左横移、微升，立叶荷滑过九州南岸
  { shot: 20, dur: 6.0, time: 0, move: { orbit: -10, crane: 0.4 }, ease: 'linear' },        // 近（r9 新增）：绕古松自左向右小幅环绕、微升，树干钉在左三分线，身后院门与林向右滑开，枝冠在天空前转过
  { shot: 3, dur: 6.0, time: 0, move: { dolly: 10, crane: -3 }, ease: 'linear' },            // 远：向上下天光缓推微降，楼后土山视差
  { shot: 14, dur: 6.0, time: 0, move: { dolly: 1.5, truck: -0.8 }, ease: 'linear' },        // 近：贴水推向拱桥，左前景叠石与桥洞倒影拉开
  // director r6：东岛已贴右缘，向东环绕 + 横移抵消推近外扩（见 v3 注释）
  { shot: 4, dur: 6.0, time: 0, move: { orbit: -4, truck: 4, dolly: 8 }, ease: 'linear' },   // 远：绕蓬岛小幅环绕推近（自西向东），东岛始终在画内
  { shot: 16, dur: 6.0, time: 0, move: { truck: 2.5, crane: 0.2 }, ease: 'linear' },         // 近：小舟边向右横移，船头与南码头踏跺错动
  { shot: 6, dur: 5.5, time: 0, move: { dolly: 5, crane: -1 }, ease: 'linear' },             // 远：隔南湖缓推谐奇趣
  { shot: 19, dur: 6.0, time: 0, move: { truck: -1.0, crane: 0.2 }, ease: 'linear' },        // 近：雕花墙前向左横移、微升，右前修剪树向右滑出、让出中景修剪树列与圆亭（r8：机位压低到压顶上方；原 crane 0.5 + dolly 1.0 段尾又露出一片墙顶，向右横移则修剪树段尾占右侧 1/3）
  { shot: 7, dur: 5.5, time: 0, move: { crane: 3, tilt: -1 }, ease: 'linear' },              // 远：万花阵俯瞰缓升，接上一段的"升起"
  { shot: 17, dur: 6.0, time: 0, move: { truck: -1.5, crane: 0.4 }, ease: 'linear' },        // 近：在南列铜像正前方向左横移，猴、马的正脸与海晏堂立面视差（r8 新机位，段首狗首从右框滑出）
  { shot: 8, dur: 5.5, time: 0, move: { truck: -4, crane: 0.5 }, ease: 'linear' },           // 远：沿生肖池横移，交代海晏堂西面全貌
  { shot: 18, dur: 6.0, time: 0, move: { truck: 2.0, crane: 0.3 }, ease: 'linear' },         // 近：修剪松与石花台前横移，大水法石龛从树间露出
  { shot: 9, dur: 7.0, time: 0, move: { dolly: -6, tilt: 1 }, ease: 'out' },                 // 远：大水法后拉收尾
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
