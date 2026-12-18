import fs from 'node:fs';
import puppeteer from 'puppeteer-core';
import { CHROME, gpuArgs } from './browser.mjs';
import { startServer } from './serve.mjs';

const ids=[11];const root=process.argv[2]||'out/v1335-export/full';
if(fs.existsSync(root+'/11.json')||fs.existsSync(root+'/11.bin'))throw Error('Refusing to overwrite export');
fs.mkdirSync(root,{recursive:true});
const server = await startServer();
const browser = await puppeteer.launch({ executablePath: CHROME, protocolTimeout: 900000,
  headless:true,args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-gpu-watchdog', '--js-flags=--max-old-space-size=16384'] });
try {
  const page = await browser.newPage();
  const errors=[];page.on('pageerror',e=>{errors.push(String(e));console.error(e);});
  page.on('console',m=>{const t=m.text();if(t.startsWith('[world]')||t.startsWith('[main]'))console.log(t);if(/\[world\].*(threw|failed)/.test(t))errors.push(t);});
  await page.setRequestInterception(true);page.on('request',req=>{const name=new URL(req.url()).pathname;const archived=process.env.YMY_EXPORT_SOURCE;if(name.startsWith('/src/')&&(archived||name==='/src/main.js')){let body=fs.readFileSync((archived||'.')+name,'utf8');if(name==='/src/main.js')body=body.replace('await engine.renderer.compileAsync(engine.scene, engine.camera);','/* CPU export: material compilation not required */');req.respond({status:200,contentType:name.endsWith('.json')?'application/json':'application/javascript',body});}else req.continue();});
  await page.goto(`http://127.0.0.1:${server.port}/?mode=still&quality=high&w=1280&h=720&shot=${ids[0]}&skip=vegetation,flora,props,clouds`);
  await page.waitForFunction('window.__READY || window.__RENDER_ERROR', { timeout: 900000 });
  if(errors.length)throw Error(errors.join('\n'));
  const backend=await page.evaluate(()=>window.engine.gpuInfo);if(!/SwiftShader/i.test(backend))throw Error('Expected software renderer: '+backend);console.log('CPU_EXPORT_BACKEND',backend);
  let file;
  await page.exposeFunction('saveChunk', chunk => fs.writeFileSync(file, Buffer.from(chunk, 'base64')));
  for (const id of ids) {
  const base = root+'/' + id;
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
    const meshes = [];const attributes={};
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
      const entry=[await pack(vertices), await pack(faces), await pack(new Float32Array(transforms)), geo.attributes.jet ? 'jet' : mat.name || (mat.isShaderMaterial ? 'custom' : ''), mat.userData.cgUniforms?.uRC?.value?.toArray()];meshes.push(entry);
      if(/^(tile-|lacquer-|brick-|marble-)/.test(entry[3])){
        const a={name:entry[3],object_name:obj.name,roughness:mat.roughness,metalness:mat.metalness,uniforms:{}};
        for(const key of ['aux','uv'])if(geo.attributes[key]){const src=geo.attributes[key];const flat=new Float32Array(src.count*src.itemSize);for(let i=0;i<src.count;i++)for(let c=0;c<src.itemSize;c++)flat[i*src.itemSize+c]=src.getComponent(i,c);a[key]={spec:await pack(flat),width:src.itemSize};}
        for(const [k,u] of Object.entries(mat.userData.cgUniforms||{})){const v=u.value;if(typeof v==='number')a.uniforms[k]=v;else if(v?.isVector2||v?.isVector3||v?.isVector4||v?.isColor)a.uniforms[k]=v.toArray();}
        attributes[entry[0][0]]=a;
      }
    }
    if (used) await flush();
    return { camera: camera.matrixWorld.elements, fov: camera.fov, meshes,attributes,format_version:2 };
  }, id);
  fs.closeSync(file);
  fs.writeFileSync(base + '.json', JSON.stringify(manifest));
  console.log(id, manifest.meshes.length, 'meshes',Object.keys(manifest.attributes).length,'attribute records');
  }
} finally {
  await browser.close();
  await server.close();
}
