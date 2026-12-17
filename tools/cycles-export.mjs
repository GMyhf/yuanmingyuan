import fs from 'node:fs';
import puppeteer from 'puppeteer-core';
import { CHROME, gpuArgs } from './browser.mjs';
import { startServer } from './serve.mjs';

const ids = process.argv.slice(2).map(Number);
if (!ids.length) ids.push(8);
fs.mkdirSync('out/cycles', { recursive: true });
const server = await startServer();
const browser = await puppeteer.launch({ executablePath: CHROME, protocolTimeout: 900000,
  args: [...gpuArgs(), '--disable-gpu-watchdog', '--js-flags=--max-old-space-size=16384'] });
try {
  const page = await browser.newPage();
  page.on('pageerror', console.error);
  await page.goto(`http://127.0.0.1:${server.port}/?mode=still&quality=high&w=1280&h=720&shot=${ids[0]}`);
  await page.waitForFunction('window.__READY || window.__RENDER_ERROR', { timeout: 900000 });
  let file;
  await page.exposeFunction('saveChunk', chunk => fs.writeFileSync(file, Buffer.from(chunk, 'base64')));
  for (const id of ids) {
  const base = 'out/cycles/' + id;
  file = fs.openSync(base + '.bin', 'w');
  const manifest = await page.evaluate(async id => {
    if (window.__RENDER_ERROR) throw Error(window.__RENDER_ERROR);
    const THREE = await import('three');
    window.engine.applyShot(window.__SHOTS.find(shot => shot.id === id));
    const { camera, scene, sky } = window.engine;
    scene.updateMatrixWorld(true);
    camera.updateMatrixWorld(true);
    scene.traverseVisible(obj => {
      if (obj.isLOD) obj.update(camera);
    });
    const frustum = new THREE.Frustum().setFromProjectionMatrix(
      new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const items = [];
    scene.traverseVisible(obj => {
      if (obj.isMesh && obj !== sky && obj.geometry.attributes.position) items.push(obj);
    });
    const meshes = [];
    let offset = 0;
    const buffer = new Uint8Array(1024 * 1024);
    let used = 0;
    async function flush() {
      await window.saveChunk(buffer.subarray(0, used).toBase64());
      used = 0;
    }
    async function pack(array) {
      const bytes = new Uint8Array(array.buffer, array.byteOffset, array.byteLength);
      const start = offset;
      for (let cursor = 0; cursor < bytes.length;) {
        const size = Math.min(buffer.length - used, bytes.length - cursor);
        buffer.set(bytes.subarray(cursor, cursor + size), used);
        cursor += size;
        used += size;
        if (used === buffer.length) await flush();
      }
      offset += bytes.length;
      return [start, array.length];
    }
    for (const obj of items) {
      const geo = obj.geometry;
      const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
      if (!mat?.visible || mat.opacity === 0) continue;
      // WebGL multiplicative contact shadows have no physical surface.
      // Cycles computes these from geometry; exporting the quad creates fake pools.
      if (geo.attributes.aCt || obj.name === 'veg:contact') continue;
      if (!geo.boundingSphere) geo.computeBoundingSphere();
      const transforms = [];
      const matrix = new THREE.Matrix4();
      const tint = new THREE.Color();
      const sphere = new THREE.Sphere();
      for (let index = 0; index < (obj.isInstancedMesh ? obj.count : 1); index++) {
        if (obj.isInstancedMesh) {
          obj.getMatrixAt(index, matrix);
          matrix.premultiply(obj.matrixWorld);
        } else matrix.copy(obj.matrixWorld);
        sphere.copy(geo.boundingSphere).applyMatrix4(matrix);
        if (!frustum.intersectsSphere(sphere) || camera.position.distanceTo(sphere.center) - sphere.radius > (id === 11 ? 5000 : 1200)) continue;
        if (obj.instanceColor) obj.getColorAt(index, tint);
        transforms.push(...matrix.elements, ...tint.toArray());
      }
      if (!transforms.length) continue;
      const { position, color } = geo.attributes;
      const vertices = new Float32Array(position.count * 6);
      const point = new THREE.Vector3();
      for (let index = 0; index < position.count; index++) {
        point.fromBufferAttribute(position, index).toArray(vertices, index * 6);
        tint.setRGB(1, 1, 1);
        if (color && mat.vertexColors) tint.fromBufferAttribute(color, index);
        if (mat.color) tint.multiply(mat.color);
        else tint.setRGB(0.12, 0.26, 0.27);
        tint.toArray(vertices, index * 6 + 3);
      }
      const faces = geo.index ? new Uint32Array(geo.index.array) : Uint32Array.from({length:position.count}, (_, index) => index);
      meshes.push([await pack(vertices), await pack(faces), await pack(new Float32Array(transforms)), geo.attributes.jet ? 'jet' : mat.name || (mat.isShaderMaterial ? 'custom' : ''), mat.userData.cgUniforms?.uRC?.value?.toArray()]);
    }
    if (used) await flush();
    return { camera: camera.matrixWorld.elements, fov: camera.fov, meshes };
  }, id);
  fs.closeSync(file);
  fs.writeFileSync(base + '.json', JSON.stringify(manifest));
  console.log(id, manifest.meshes.length, 'meshes');
  }
} finally {
  await browser.close();
  await server.close();
}
