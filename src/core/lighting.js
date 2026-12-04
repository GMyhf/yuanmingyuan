// Sun (cascaded shadow maps) + image based lighting from the procedural sky.
//
// LIGHT CALIBRATION (exposure 1.0, AgX grade in core/pipeline.js) — tuned against the references:
//   * sun: intensity 12 (at ≥ 22° elevation, dimmer and warmer when low; colour from air mass)
//   * a warm-white marble albedo (0.68, 0.64, 0.57) facing the sun renders ≈ #e2dad0, its shadow side
//     ≈ #91949b (cool blue-grey). Keep albedos realistic: marble 0.6–0.75, limestone rock 0.3–0.45,
//     foliage 0.04–0.15, snow 0.8. Emissive flames ≈ 20–60 to read as bright with bloom.
//   * the IBL (scene.environment) is the sky at SKY.uEnvScale (≈ 0.34) of its visible radiance with
//     the clouds subdued → deep, cool shadows. Water/mirror reflections that want the visible sky
//     brightness should scale their env contribution by 1 / SKY.uEnvScale (engine.registry.skyEnvScale).
import * as THREE from 'three';
import { CSM } from 'three/addons/csm/CSM.js';
import { ATMO, stableTexture, installCloudShadowChunk } from './atmosphere.js';
import { SKY, createSky, ensureCloudTextures, renderCloudShadow } from './sky.js';
import { LENS } from './pipeline.js';

export const SUN = {
  color: new THREE.Color(1.0, 0.87, 0.71),
  intensity: 12.0,
  dir: new THREE.Vector3(-0.7, 0.35, 0.6).normalize(), // toward the sun
  angularRadius: 0.0047 * 2.2, // soft-shadow cone (rad) — a bit larger than the real sun for nicer penumbrae
};

/** Physically-motivated sun tint for an elevation (deg): warmer and dimmer near the horizon. */
export function sunColorForElevation(elDeg) {
  const e = Math.max(0.5, elDeg);
  // relative air mass (Kasten-Young) → wavelength-dependent extinction
  const s = Math.sin((e * Math.PI) / 180);
  const am = Math.min(3.5, 1 / (s + 0.50572 * Math.pow(e + 6.07995, -1.6364))); // capped: golden, never orange-red
  const k = [0.02, 0.10, 0.24]; // art-directed (refs: golden sun, lit marble ≈ #dcc8b0) optical depth per air mass (R, G, B)
  const c = k.map((ki) => Math.exp(-ki * (am - 1)));
  const m = Math.max(...c);
  return new THREE.Color(c[0] / m, c[1] / m, c[2] / m);
}

export class Lighting {
  constructor(engine) {
    this.engine = engine;
    const { scene, camera, quality } = engine;
    this.csm = new CSM({
      maxFar: quality.shadowMaxFar,
      cascades: quality.cascades,
      mode: 'practical',
      parent: scene,
      shadowMapSize: quality.shadowMapSize,
      lightDirection: SUN.dir.clone().negate(),
      camera,
      lightIntensity: SUN.intensity,
      lightNear: 1,
      lightFar: 6000,
      lightMargin: 1200,
      shadowBias: -0.00012,
    });
    this.csm.fade = true;
    installCloudShadowChunk(); // lookdev r4：必须在 CSM 替换 lights_pars_begin 之后
    for (const l of this.csm.lights) {
      l.shadow.normalBias = 0.06;
      l.color.copy(SUN.color);
    }
    // shared CSM uniforms injected into every lit material by engine.patchMaterial()
    this.csmUniforms = {
      CSM_cascades: { value: [] },
      cameraNear: { value: camera.near },
      shadowFar: { value: Math.min(camera.far, this.csm.maxFar) },
    };
    this.refreshCSM();
    try { ensureCloudTextures(engine.renderer); } catch (e) { console.warn('[sky] cloud noise generation failed', e); }
    this._syncSkyUniforms();
    // lookdev r4：云影图（见 sky.js renderCloudShadow / atmosphere.js cgCloudShadow）
    const n = quality.name === 'preview' ? 768 : 1536;
    this.cloudShadowRT = new THREE.WebGLRenderTarget(n, n, {
      type: THREE.UnsignedByteType, format: THREE.RGBAFormat, colorSpace: THREE.NoColorSpace,
      minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, generateMipmaps: false,
    });
    stableTexture(this.cloudShadowRT.texture);
    this._csKey = '';
    this._csBox = [0, 0, 1];
  }

  /**
   * lookdev r4：按需重画云影图。覆盖机位前方 14 km 见方（中心在视线方向 5 km 处；r6 起由 ATMO.uCloudShadowRange 按镜头调整）；
   * 太阳、云参数、时间或机位变了才重画（约 1–3 ms），每次都重设 uniform（applyShot 会把 ATMO 还原成默认值）。
   */
  updateCloudShadow() {
    const on = (ATMO.uCloudShadow.value > 0 || ATMO.uCloudShadowFar.value.x > 0) && SKY.uCloudReady.value > 0.5;
    const box = ATMO.uCloudShadowBox.value;
    if (!on) { box.w = 0; return; }
    const cam = this.engine.camera;
    const f = new THREE.Vector3(); cam.getWorldDirection(f); f.y = 0;
    if (f.lengthSq() < 1e-6) f.set(0, 0, -1); f.normalize();
    const size = ATMO.uCloudShadowRange.value.x, ahead = ATMO.uCloudShadowRange.value.y; // r6：按镜头可调（默认 14 km / 5 km）
    const q = (v, k) => Math.round(v / k) * k;
    const cx = q(cam.position.x + f.x * ahead, 250), cz = q(cam.position.z + f.z * ahead, 250);
    const r4 = (v) => v.toFixed(4);
    const key = [cx, cz, size, r4(SUN.dir.x), r4(SUN.dir.y), r4(SUN.dir.z), q(cam.position.x, 50), q(cam.position.z, 50),
      SKY.uCloudOffset.value.toArray().join(), SKY.uCloudCover.value, SKY.uCloudScale.value, SKY.uCloudBase.value, SKY.uCloudThick.value,
      SKY.uCloudSigma.value, SKY.uCloudFar.value.toArray().join(), SKY.uCloudSat.value.toArray().join(), SKY.uSkyTime.value.toFixed(2)].join('|');
    if (key !== this._csKey) {
      this._csKey = key;
      this._csBox = [cx, cz, size];
      renderCloudShadow(this.engine.renderer, this.cloudShadowRT, this._csBox, cam.position, SUN.dir);
    }
    ATMO.tCloudShadow.value = this.cloudShadowRT.texture;
    box.set(this._csBox[0], this._csBox[1], 1 / this._csBox[2], 1);
  }

  /** call after camera projection (fov/near/far/aspect) changes */
  refreshCSM() {
    const csm = this.csm, cam = this.engine.camera;
    csm.updateFrustums();
    csm._getExtendedBreaks(this.csmUniforms.CSM_cascades.value);
    this.csmUniforms.cameraNear.value = cam.near;
    this.csmUniforms.shadowFar.value = Math.min(cam.far, csm.maxFar);
    // CSM practical split uses fixed lambda; tweak the near cascade to be tight for crisp contact shadows
    for (const l of csm.lights) l.shadow.camera.far = csm.lightFar + csm.lightMargin;
    this._applyShotShadow();
  }

  /**
   * lookdev r7：近景镜头的阴影级联（looks.js 的 shadow 键，经 engine.applyShot 合并到 engine.shot.shadow）。
   * 默认的 practical 分割（λ = 0.5）在 high 下第 0 级就到约 300 m，纹素约 7 cm；人眼高度的近景里 2–5 m 处的
   * 雀替、栏杆、叠石投影糊成一片。另外深度范围 lightFar + lightMargin = 7200 m，-0.00012 的深度偏移折合约 0.86 m：
   * 物体根部与它的影子之间有一道受光缝（漏光）。这里按镜头：
   *   splits：前 n−1 级的远端（米，n = 级联数；preview 3 级只取前 2 个），其余同 CSM 默认；
   *   maxFar：阴影最远距离（米，不超过画质档的 shadowMaxFar）；
   *   margin：光源退到接收面盒子之上多远（米）；园内最高的投影者（树、殿顶、土山）不过几十米，300 m 足够；
   *   每级的 shadow camera far 按该级切片的深度收紧，深度偏移按世界距离给（bias 米 / normalBias 米）。
   * 没有 shadow 键的镜头（1–11）一律恢复构造时的默认值，结果与第 6 轮逐像素相同。
   */
  _applyShotShadow() {
    const csm = this.csm, cam = this.engine.camera, sh = this.engine.shot?.shadow;
    const D = (this._shDef ||= { margin: csm.lightMargin, maxFar: csm.maxFar, bias: csm.lights[0].shadow.bias, normalBias: csm.lights[0].shadow.normalBias });
    // maxFar：阴影最远距离（米）。人眼高度的画面里 1 km 外的林带只是一条细带，不必再出一级 2.4 km 的大盒子
    const mf = sh && sh.splits && sh.maxFar ? Math.min(sh.maxFar, D.maxFar) : D.maxFar;
    let dirty = false;
    if (csm.maxFar !== mf) { csm.maxFar = mf; dirty = true; }
    this.csmUniforms.shadowFar.value = Math.min(cam.far, csm.maxFar);
    const restore = () => {
      for (const l of csm.lights) { l.shadow.bias = D.bias; l.shadow.normalBias = D.normalBias; l.shadow.camera.far = csm.lightFar + csm.lightMargin; l.shadow.camera.updateProjectionMatrix(); }
    };
    if (!sh || !sh.splits) {
      if (dirty || csm.mode !== 'practical' || csm.lightMargin !== D.margin) {
        csm.mode = 'practical'; csm.lightMargin = D.margin;
        csm.updateFrustums(); csm._getExtendedBreaks(this.csmUniforms.CSM_cascades.value);
      }
      restore();
      return;
    }
    const n = csm.cascades, far = Math.min(cam.far, csm.maxFar);
    // 前 n−1 个分割点（米），单调递增且留在 (near, far) 之内
    const cuts = [];
    for (let i = 0; i < n - 1; i++) {
      const prev = i ? cuts[i - 1] : cam.near;
      const v = sh.splits[i] ?? (prev + far) * 0.5;
      cuts.push(Math.min(Math.max(v, prev * 1.5, cam.near * 4), far * 0.9));
    }
    csm.mode = 'custom';
    csm.customSplitsCallback = (amount, near, farD, target) => {
      for (let i = 0; i < amount - 1; i++) target.push(cuts[i] / farD);
      target.push(1);
    };
    csm.lightMargin = sh.margin ?? 300;
    csm.updateFrustums();
    csm._getExtendedBreaks(this.csmUniforms.CSM_cascades.value);
    const ends = [...cuts, far];
    const wb = sh.bias || [0.03, 0.06, 0.2], nb = sh.normalBias || [0.02, 0.035, 0.06];
    csm.lights.forEach((l, i) => {
      // 该级切片在光空间的深度（含 fitCascades 的前后余量、接收面高度带 92 m）+ 光源退让距离
      const depth = csm.lightMargin + ends[i] * 1.4 + 150;
      l.shadow.camera.far = Math.min(csm.lightFar + csm.lightMargin, depth);
      l.shadow.camera.updateProjectionMatrix();
      const span = l.shadow.camera.far - l.shadow.camera.near;
      // 最后一级（远景）沿用默认的深度偏移，其余按世界距离
      l.shadow.bias = i < n - 1 ? -(wb[Math.min(i, wb.length - 1)] / span) : Math.max(D.bias, -(0.86 / span));
      l.shadow.normalBias = i < n - 1 ? nb[Math.min(i, nb.length - 1)] : D.normalBias;
    });
  }

  _syncSkyUniforms() {
    SKY.uSunIrr.value.set(SUN.color.r, SUN.color.g, SUN.color.b).multiplyScalar(SUN.intensity);
    ATMO.uSunColor.value.copy(SUN.color);
  }

  /**
   * @param {THREE.Vector3} dir toward the sun
   * @param {THREE.Color} [color] explicit sun colour (otherwise derived from the elevation)
   * @param {number} [intensity]
   */
  setSun(dir, color, intensity) {
    if (dir) SUN.dir.copy(dir).normalize();
    if (color) SUN.color.copy(color);
    else if (dir) {
      const el = (Math.asin(THREE.MathUtils.clamp(SUN.dir.y, -1, 1)) * 180) / Math.PI;
      SUN.color.copy(sunColorForElevation(el));
    }
    if (intensity !== undefined) SUN.intensity = intensity;
    else if (dir) {
      // a touch dimmer when very low (longer path through the haze)
      const el = (Math.asin(THREE.MathUtils.clamp(SUN.dir.y, -1, 1)) * 180) / Math.PI;
      SUN.intensity = 12.0 * THREE.MathUtils.lerp(0.78, 1.0, THREE.MathUtils.smoothstep(el, 3, 22));
    }
    ATMO.uSunDir.value.copy(SUN.dir);
    for (const l of this.csm.lights) { l.color.copy(SUN.color); l.intensity = SUN.intensity; }
    this.csm.lightDirection.copy(SUN.dir).negate();
    this._syncSkyUniforms();
  }

  /** per-subframe update; jitter (0..1 pair) samples the sun disk for soft shadows */
  update(jitter = null) {
    const d = SUN.dir.clone();
    if (jitter) {
      const t1 = new THREE.Vector3(), t2 = new THREE.Vector3();
      t1.crossVectors(d, Math.abs(d.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0)).normalize();
      t2.crossVectors(d, t1);
      const r = Math.sqrt(jitter[0]) * SUN.angularRadius, a = jitter[1] * Math.PI * 2;
      d.addScaledVector(t1, Math.cos(a) * r).addScaledVector(t2, Math.sin(a) * r).normalize();
    }
    this.csm.lightDirection.copy(d).negate();
    this.csm.update();
    this.updateCloudShadow();
    // volumetrics decorrelate their ray-march jitter per accumulated sub-frame
    SKY.uFrame.value = (SKY.uFrame.value + 1) % 4096;
    this.updateLens();
  }

  /** screen-space sun position for the lens effects (glare, ghosts, god rays) */
  updateLens() {
    if (!LENS) return;
    const cam = this.engine.camera;
    const sd = SKY.uSunDiskMode.value > 0.5 ? SKY.uSunDiskDir.value.clone().normalize() : SUN.dir;
    const p = sd.clone().multiplyScalar(1e5).add(cam.position).project(cam);
    const fwd = new THREE.Vector3(); cam.getWorldDirection(fwd);
    const facing = fwd.dot(sd);
    LENS.uSunPos.value.set(p.x * 0.5 + 0.5, p.y * 0.5 + 0.5);
    LENS.uSunFacing.value = facing;
    const c = SUN.color;
    LENS.uSunTint.value.set(c.r, c.g, c.b);
    LENS.uAspect.value = cam.aspect;
    LENS.uSunRadius.value = SKY.uSunSize.value / (2 * Math.tan((cam.fov * Math.PI) / 360));
  }

  /** (re)build the environment map from the sky (call after sun/sky changes) */
  buildEnvironment() {
    const { renderer, scene } = this.engine;
    try { ensureCloudTextures(renderer); } catch (e) { /* already warned */ }
    if (!this.pmrem) this.pmrem = new THREE.PMREMGenerator(renderer);
    if (!this.envScene) {
      this.envScene = new THREE.Scene();
      this.envSky = createSky();
      this.envSky.renderOrder = 0;
      this.envScene.add(this.envSky);
    }
    SKY.uEnvPass.value = 1;
    const prev = scene.environment;
    const rt = this.pmrem.fromScene(this.envScene, 0, 0.1, 100);
    SKY.uEnvPass.value = 0;
    if (prev && prev !== rt.texture) prev.dispose?.();
    scene.environment = rt.texture;
    scene.environmentIntensity = this.engine.envIntensity ?? 1.0;
    if (this.engine.registry) this.engine.registry.skyEnvScale = SKY.uEnvScale.value;
    this.updateLens();
    return rt.texture;
  }
}
