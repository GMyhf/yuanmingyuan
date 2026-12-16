// V13.8 审查 worker：在 v132_worker.mjs 基础上加两项。
//   1. 帧 JSON 带 worker:'v138'，供 finish 断言补丁确实生效；
//   2. job.diagnosticHideMaterials：按材质名隐藏（如 xyTopiary），用于量化第 18 景前景遮挡；
//   3. job.shotId：直接按该镜头的实时机位与 looks.js 布光出图（不带 camera 覆盖），
//      用于第 18 景——改机位后 after 阶段自动跟随 src/world/shots.js，不需要在 views.json 里复制坐标。
// 由 tools/v138_setup.py 复制到快照的 project/tools/v132_worker.mjs（队列按该文件名启动）。
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import puppeteer from 'puppeteer-core';
import { CHROME,gpuArgs } from './browser.mjs';
import { startServer } from './serve.mjs';
const root=process.argv[2]||'out/v138';
const destination=path.resolve(root,'frames');fs.mkdirSync(destination,{recursive:true});
const server=await startServer(0,path.resolve(root,'project'));
const browser=await puppeteer.launch({executablePath:CHROME,headless:true,protocolTimeout:900000,args:[...gpuArgs(),'--no-sandbox','--disable-gpu-watchdog','--disable-background-timer-throttling','--js-flags=--max-old-space-size=16384'],defaultViewport:{width:1920,height:1080}});
try {
 const page=await browser.newPage();const messages=[];
 page.on('console',m=>{messages.push(`[${m.type()}] ${m.text()}`);console.log(m.text());});page.on('pageerror',e=>messages.push('[uncaught] '+e.stack));
 const start=Date.now();
 await page.goto(`http://127.0.0.1:${server.port}/?mode=still&quality=high&w=1920&h=1080&shot=11&guide=0`,{waitUntil:'load',timeout:900000});
 await page.waitForFunction('window.__READY || window.__RENDER_ERROR',{timeout:900000});
 const ready=await page.evaluate(()=>({worker:'v138',error:window.__RENDER_ERROR,gpu:window.__GPU_INFO,stats:window.__STATS,modules:Object.keys(window.engine.moduleRoots||{}),sites:window.engine.registry.changchun,plaqueSlots:window.engine.slots.plaque,plaqueTexts:window.engine.registry.props?.plaques,plaqueAtlas:window.engine.registry.props?.plaqueAtlas,phase:window.engine.registry.phase,haiyue:window.engine.registry.haiyueCalibration,zhengjue:window.engine.registry.zhengjueCalibration,halls:window.engine.registry.auditedHalls,axis:window.engine.registry.jiuzhouAxis,flights:window.engine.registry.fanghuFlights,gardenWall:window.engine.registry.gardenWall,buildings:window.engine.registry.auditBuildings,xiyanglou:window.engine.registry.xiyanglou?.levels}));
 if(ready.error)throw Error(ready.error);
 if(/swiftshader|llvmpipe|software/i.test(JSON.stringify(ready.gpu)))throw Error('Software GPU fallback');
 console.log('READY',JSON.stringify({gpu:ready.gpu,build_seconds:(Date.now()-start)/1000}));
 for await(const line of readline.createInterface({input:process.stdin,crlfDelay:Infinity})) {
  if(!line.trim())continue;const job=JSON.parse(line);const before=Date.now();
  const result=await page.evaluate(async job=>{
   const THREE=await import('three');
   const base=window.__SHOTS.find(s=>s.id===(job.tour??job.shotId??11));
   const shot=job.tour||job.shotId?{...base}:{...base,...job.camera,id:11};
   const hidden=(job.diagnosticHide||[]).flatMap(name=>window.engine.moduleRoots[name]||[]).map(o=>[o,o.visible]);
   const hiddenMats=[];
   if(job.diagnosticHideMaterials)for(const name of Object.keys(window.engine.moduleRoots||{}))for(const o of window.engine.moduleRoots[name]||[])o.traverse(m=>{if(m.isMesh&&job.diagnosticHideMaterials.includes(m.material?.name))hiddenMats.push([m,m.visible]);});
   for(const [o] of hidden)o.visible=false;
   for(const [m] of hiddenMats)m.visible=false;
   let image;try{image=await window.__renderShotObj(shot,job.tour?1:16);}finally{for(const [o,v] of hidden)o.visible=v;for(const [m,v] of hiddenMats)m.visible=v;}
const e=window.engine;e.camera.updateMatrixWorld(true);
   const frustum=new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(e.camera.projectionMatrix,e.camera.matrixWorldInverse));
   const buildings=(e.registry.auditBuildings||[]).map(b=>({...b,in_frustum:frustum.intersectsBox(new THREE.Box3(new THREE.Vector3(...b.min),new THREE.Vector3(...b.max)))}));
   const {closeStats}=await import('/src/arch-cn/close.js');return {image,buildings,camera:shot,near:closeStats(),hiddenMaterials:hiddenMats.length};
  },job);
  fs.writeFileSync(path.join(destination,job.id+'.png'),Buffer.from(result.image.split(',')[1],'base64'));
  delete result.image;
  fs.writeFileSync(path.join(destination,job.id+'.json'),JSON.stringify({...ready,...result,job,seconds:(Date.now()-before)/1000,logs:messages},null,2));
  console.log('FRAME_DONE '+job.id);
 }
} finally {await browser.close();await server.close();}
