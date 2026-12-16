// Entry point.
//   Interactive:  http://localhost:8080/?shot=3&quality=preview      (orbit with mouse; keys 1-9 jump to shots; P prints camera)
//   Offline:      driven by tools/render.mjs (mode=still) which calls window.__renderShot(id)
//   Module test:  ?test=temple&view=0   renders src/modules/temple.js test() in a neutral scene
import * as THREE from 'three';
import { createEngine } from './core/engine.js';
import { getQuality } from './core/quality.js';
import { ALL_SHOTS as SHOTS } from './world/shots.js'; // director r7：按 id 取镜头时含第 7 轮近景（12 起，CLOSE_SHOTS）
import { SKY } from './core/sky.js';

// 交互模式的运动降级（perf r3）：相机移动时每帧只做必要的事，停下后恢复全质量并开始累积。
//   水面平面反射每 reflEvery 帧更新一次（反射是整场景再画一遍，交互里最贵）；阴影贴图每 shadowEvery 帧
//   更新一次；体积云粗步数降到 cloudSteps；自动色阶读回每 8 帧一次。体积云是交互里最贵的一项
//   （M4 Max、1134×709：镜头 6 约 29 ms/帧，镜头 11 约 26 ms/帧），运动中帧时间（滑动平均）超过
//   cloudOffMs 时自适应地先不画云，停下后立即恢复。?degrade=0 关闭；?scale=1 用满分辨率（默认 0.75）。
const IA = { reflEvery: 4, shadowEvery: 2, cloudSteps: 8, cloudOffMs: 30, cloudOnMs: 18 };
let cloudReady0 = null, cloudsOff = false;
function movingFrame(engine, n, emaMs = 0) {
  if (cloudReady0 === null) cloudReady0 = SKY.uCloudReady.value;
  // 滞回：超过 cloudOffMs 关云，低于 cloudOnMs（不含云的帧时间）才重新打开
  if (!cloudsOff && emaMs > IA.cloudOffMs) cloudsOff = true;
  else if (cloudsOff && emaMs > 0 && emaMs < IA.cloudOnMs) cloudsOff = false;
  SKY.uCloudReady.value = cloudsOff ? 0 : cloudReady0;
  // 自动色阶的读回（readRenderTargetPixels）会让 CPU 等 GPU 整帧完成：运动中每 8 帧才测一次，其余沿用上次的曲线
  engine.__skipLevels = n % 8 !== 0;
  const R = engine.registry.water?.reflection;
  if (R) R.enabled = n % IA.reflEvery === 0;
  engine.renderer.shadowMap.autoUpdate = n % IA.shadowEvery === 0;
  SKY.uCloudSteps.value = Math.min(IA.cloudSteps, engine.quality.cloudSteps);
}
function fullQuality(engine) {
  engine.__skipLevels = false;
  if (cloudReady0 !== null) SKY.uCloudReady.value = cloudReady0;
  const R = engine.registry.water?.reflection;
  if (R) R.enabled = true;
  engine.renderer.shadowMap.autoUpdate = true;
  SKY.uCloudSteps.value = engine.quality.cloudSteps;
}

const P = new URLSearchParams(location.search);

async function boot() {
  const mode = P.get('mode') || 'interactive';
  const quality = getQuality(P.get('quality') || 'preview');
  if (P.get('spp')) quality.spp = Number(P.get('spp'));
  if (P.get('msaa') !== null) quality.msaa = Number(P.get('msaa'));
  // 交互模式默认 0.75 倍窗口分辨率（CSS 拉伸到全窗口；停下后累积抖动采样补回清晰度）
  const iscale = Number(P.get('scale') || 0.75);
  const W = Number(P.get('w')) || (mode === 'interactive' ? Math.round(innerWidth * Math.min(devicePixelRatio, 1) * iscale) : 1672);
  const H = Number(P.get('h')) || (mode === 'interactive' ? Math.round(innerHeight * Math.min(devicePixelRatio, 1) * iscale) : 941);
  const shotById = (id) => SHOTS.find((s) => String(s.id) === String(id));
  const initial = shotById(P.get('shot') || P.get('chapter') || 1) || SHOTS[0];
  if (mode === 'interactive') {
    document.body.classList.add('interactive');
    if (!P.get('test')) {
      const loading = document.getElementById('loading');
      loading.style.backgroundImage = `linear-gradient(#10292199,#102921bb), url(views/${initial.id}.jpg)`;
      if (P.get('lang') === 'en') loading.querySelector('a').href = 'gallery.html?lang=en';
    }
  }

  const engine = await createEngine({ width: W, height: H, quality, params: P });
  window.engine = engine;
  {
    // 运动降级用：跳过自动色阶读回时，lvBuf 保留上一次的像素 → 曲线不变（见 movingFrame）
    const r = engine.renderer, rrp = r.readRenderTargetPixels.bind(r);
    r.readRenderTargetPixels = (rt, ...a) => { if (engine.__skipLevels && rt === engine.pipeline.lvRT && engine.pipeline.lvBuf) return; return rrp(rt, ...a); };
  }
  const t0 = performance.now();

  let testInfo = null;
  if (P.get('test')) {
    const { buildTestScene } = await import('./test/testScene.js');
    testInfo = await buildTestScene(engine, P.get('test'), Number(P.get('view') || 0));
  } else {
    const { buildWorld } = await import('./world/index.js');
    await buildWorld(engine);
  }
  engine.prepareScene();
  const buildMs = Math.round(performance.now() - t0);
  window.__STATS = { buildMs };
  console.log(`[main] world built in ${buildMs} ms`);

  window.__renderShot = async (id) => {
    const s = shotById(id);
    if (!s) throw new Error('unknown shot ' + id);
    engine.applyShot(s);
    return await engine.renderStill(quality.spp);
  };
  // used by tools/session.mjs (persistent render session for camera direction / look-dev)
  window.__SHOTS = SHOTS;
  window.__renderShotObj = async (s, spp) => {
    engine.applyShot(s);
    return await engine.renderStill(spp ?? quality.spp);
  };
  // GPU profiler: time per sample with each module hidden in turn (tools/session.mjs + snap --eval)
  window.__profile = async (shotId, spp = 2) => {
    engine.applyShot(shotById(shotId));
    const time = async () => { await engine.renderStill(spp); return engine.stats.renderMs / spp; };
    await time(); // warm-up (lazy shader compiles)
    const base = await time();
    const rows = [];
    const tris = (objs) => { let t = 0; for (const o of objs) o.traverse((m) => { if (!m.isMesh || !m.geometry) return; const g = m.geometry; const n = (g.index ? g.index.count : g.attributes.position?.count || 0) / 3; t += n * (m.isInstancedMesh ? m.count : 1); }); return t; };
    for (const [name, roots] of Object.entries(engine.moduleRoots || {})) {
      const vis = roots.map((r) => r.visible);
      roots.forEach((r) => (r.visible = false));
      const ms = await time();
      roots.forEach((r, i) => (r.visible = vis[i]));
      rows.push({ module: name, msSaved: Math.round(base - ms), mTris: +(tris(roots) / 1e6).toFixed(2), objects: roots.length });
    }
    rows.sort((a, b) => b.msSaved - a.msSaved);
    return { shot: shotId, msPerSample: Math.round(base), calls: engine.stats.calls, mTrisDrawn: +((engine.stats.triangles || 0) / 1e6).toFixed(1), rows };
  };
  // 按模块的三角形 / draw call 剖析（tools/render.mjs --profile）
  { const { installPerf } = await import('./test/perf.js'); installPerf(engine, shotById); }
  // 交互帧率基准（tools/fps.mjs）：绕镜头目标点环绕 frames 帧，每帧等 GPU 完成，返回帧时间统计
  window.__benchOrbit = async (shotId, frames = 90, degPerFrame = 1.5, opts = {}) => {
    const s = shotById(shotId);
    engine.applyShot(s);
    // opts.hide：逐模块隐藏（拆分耗时）；opts.noShadow：冻结阴影贴图
    const hidden = [];
    for (const n of opts.hide || []) for (const r of engine.moduleRoots?.[n] || []) { if (r.visible) { r.visible = false; hidden.push(r); } }
    if (opts.noShadow) engine.renderer.shadowMap.autoUpdate = false;
    const cr0 = SKY.uCloudReady.value;
    if (opts.noClouds) SKY.uCloudReady.value = 0;
    const cam = engine.camera, T = new THREE.Vector3(...s.target);
    const gl = engine.renderer.getContext(), px = new Uint8Array(4);
    const off = cam.position.clone().sub(T);
    const times = [], cpu = [];
    let ema = 0;
    cloudsOff = false;
    for (let i = -5; i < frames; i++) {
      const t0 = performance.now();
      const a = (Math.max(0, i) * degPerFrame * Math.PI) / 180;
      cam.position.set(T.x + off.x * Math.cos(a) - off.z * Math.sin(a), T.y + off.y, T.z + off.x * Math.sin(a) + off.z * Math.cos(a));
      cam.lookAt(T); cam.updateMatrixWorld(true);
      engine.lighting.refreshCSM();
      if (opts.reflEvery) { const R = engine.registry.water?.reflection; if (R) R.enabled = i % opts.reflEvery === 0; }
      if (opts.degrade) movingFrame(engine, i + 5, ema);
      engine.renderInteractive(true);
      const tc = performance.now();
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); // 等 GPU 完成
      const ft = performance.now() - t0;
      ema = ema ? ema * 0.8 + ft * 0.2 : ft;
      if (i >= 0) { times.push(ft); cpu.push(tc - t0); }
    }
    for (const r of hidden) r.visible = true;
    SKY.uCloudReady.value = cr0;
    fullQuality(engine);
    times.sort((x, y) => x - y);
    const avg = times.reduce((x, y) => x + y, 0) / times.length;
    return { shot: shotId, quality: engine.quality.name, w: engine.width, h: engine.height, frames, avgMs: +avg.toFixed(1), p50: +times[times.length >> 1].toFixed(1), p95: +times[Math.floor(times.length * 0.95)].toFixed(1), fps: +(1000 / avg).toFixed(1), cloudsOff, cpuMs: +(cpu.reduce((x, y) => x + y, 0) / cpu.length).toFixed(1), calls: engine.renderer.info.render.calls, mTris: +(engine.renderer.info.render.triangles / 1e6).toFixed(1) };
  };
  // video frame renderer (tools/render-video.mjs)
  if (!P.get('test')) { const { setupVideo } = await import('./video/player.js'); setupVideo(engine, SHOTS); }
  window.__renderTest = async () => {
    engine.applyShot(testInfo.shot);
    return await engine.renderStill(quality.spp);
  };
  // compile everything up front so the first sample isn't a hitch
  if (!P.get('test')) engine.applyShot(initial);
  else engine.applyShot(testInfo.shot);
  const tc = performance.now();
  await engine.renderer.compileAsync(engine.scene, engine.camera);
  console.log(`[main] shaders compiled in ${Math.round(performance.now() - tc)} ms`);
  window.__READY = true;

  if (mode === 'interactive') await startInteractive(engine, shotById);
  document.getElementById('loading')?.remove();
}

async function startInteractive(engine, shotById) {
  const { OrbitControls } = await import('three/addons/controls/OrbitControls.js');
  const cam = engine.camera;
  const controls = new OrbitControls(cam, engine.canvas);
  const syncTarget = () => {
    const s = engine.shot;
    if (s) controls.target.set(...s.target);
    controls.update();
  };
  syncTarget();
  let moving = true;
  controls.addEventListener('change', () => { moving = true; });
  const hud = document.createElement('div'); hud.id = 'hud'; document.body.appendChild(hud);
  const visit = (shot) => {
    engine.applyShot(shot);
    syncTarget();
    moving = true;
  };
  let jump = visit;
  if (!P.get('test') && P.get('guide') !== '0') {
    hud.hidden = P.get('hud') !== '1';
    const { startTour } = await import('./tour.js');
    jump = startTour(SHOTS, engine.shot, visit);
  }
  addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLSelectElement || e.metaKey || e.ctrlKey || e.altKey) return;
    if (/^[1-9]$/.test(e.key)) jump(shotById(e.key));
    if (e.key === 'p' || e.key === 'P') {
      const p = cam.position, t = controls.target;
      const txt = JSON.stringify({ pos: [p.x, p.y, p.z].map((v) => +v.toFixed(1)), target: [t.x, t.y, t.z].map((v) => +v.toFixed(1)), fov: cam.fov });
      console.log(txt); navigator.clipboard?.writeText(txt).catch(() => {});
    }
  });
  // THREE.Clock 在 r186 已弃用（会打警告）：自己算 dt
  let tPrev = performance.now();
  const clock = { getDelta: () => { const t = performance.now(), d = (t - tPrev) / 1000; tPrev = t; return d; } };
  let animate = P.get('animate') === '1';
  const degrade = P.get('degrade') !== '0';
  let movingFrames = 0, wasMoving = false, fps = 0, tLast = performance.now(), ema = 0;
  const loop = () => {
    requestAnimationFrame(loop);
    const now = performance.now(), dtMs = now - tLast; fps = fps * 0.9 + 100 / Math.max(1, dtMs); tLast = now;
    if (wasMoving) ema = ema ? ema * 0.8 + dtMs * 0.2 : dtMs;
    if (animate) { engine.setTime(engine.time + clock.getDelta()); moving = true; }
    if (moving) engine.lighting.refreshCSM();
    if (degrade && moving) movingFrame(engine, movingFrames++, ema);
    else if (degrade && wasMoving) {
      // 刚停下：恢复全质量，并以全质量重新开始累积（不把降级帧算进去）
      fullQuality(engine); movingFrames = 0;
      engine.renderInteractive(true);
      wasMoving = false; moving = false;
      return;
    }
    engine.renderInteractive(moving);
    wasMoving = moving;
    moving = false;
    const p = cam.position;
    hud.textContent = `shot ${engine.shot?.id ?? '-'}  quality ${engine.quality.name}  samples ${engine._accFrames}  ${fps.toFixed(0)} fps\n` +
      `cam ${p.x.toFixed(0)} ${p.y.toFixed(0)} ${p.z.toFixed(0)}  fov ${cam.fov}\n` +
      `calls ${engine.renderer.info.render.calls}  tris ${(engine.renderer.info.render.triangles / 1e6).toFixed(2)}M\n` +
      `keys: 1-9 shots · P copy camera · ?animate=1 for motion`;
  };
  loop();
}

boot().catch((e) => {
  document.querySelector('#loading span')?.replaceChildren('加载失败，请检查 WebGL2 · Unable to load scene. Check WebGL2.');
  console.error(e);
  window.__RENDER_ERROR = (e && (e.stack || e.message)) || String(e);
});
