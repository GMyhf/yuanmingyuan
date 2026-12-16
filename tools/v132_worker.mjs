// 原模型只读审查：固定构建与光照，逐机位渲染并导出可见建筑统计。
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import puppeteer from 'puppeteer-core';
import { CHROME,gpuArgs } from './browser.mjs';
import { startServer } from './serve.mjs';
const root=process.argv[2]||'out/v132';
const destination=path.resolve(root,'frames');fs.mkdirSync(destination,{recursive:true});
const server=await startServer(0,path.resolve(root,'project'));
const browser=await puppeteer.launch({executablePath:CHROME,headless:true,protocolTimeout:900000,args:[...gpuArgs(),'--no-sandbox','--disable-gpu-watchdog','--disable-background-timer-throttling','--js-flags=--max-old-space-size=16384'],defaultViewport:{width:1920,height:1080}});
try {
 const page=await browser.newPage();const messages=[];
 page.on('console',m=>{messages.push(`[${m.type()}] ${m.text()}`);console.log(m.text());});page.on('pageerror',e=>messages.push('[uncaught] '+e.stack));
 const start=Date.now();
 await page.goto(`http://127.0.0.1:${server.port}/?mode=still&quality=high&w=1920&h=1080&shot=11&guide=0`,{waitUntil:'load',timeout:900000});
 await page.waitForFunction('window.__READY || window.__RENDER_ERROR',{timeout:900000});
 const ready=await page.evaluate(()=>({error:window.__RENDER_ERROR,gpu:window.__GPU_INFO,stats:window.__STATS,modules:Object.keys(window.engine.moduleRoots||{}),sites:window.engine.registry.changchun,plaqueSlots:window.engine.slots.plaque,plaqueTexts:window.engine.registry.props?.plaques,plaqueAtlas:window.engine.registry.props?.plaqueAtlas,phase:window.engine.registry.phase,haiyue:window.engine.registry.haiyueCalibration,zhengjue:window.engine.registry.zhengjueCalibration,halls:window.engine.registry.auditedHalls,axis:window.engine.registry.jiuzhouAxis,flights:window.engine.registry.fanghuFlights,gardenWall:window.engine.registry.gardenWall,buildings:window.engine.registry.auditBuildings}));
 if(ready.error)throw Error(ready.error);
 if(/swiftshader|llvmpipe|software/i.test(JSON.stringify(ready.gpu)))throw Error('Software GPU fallback');
 console.log('READY',JSON.stringify({gpu:ready.gpu,build_seconds:(Date.now()-start)/1000}));
 for await(const line of readline.createInterface({input:process.stdin,crlfDelay:Infinity})) {
  if(!line.trim())continue;const job=JSON.parse(line);const before=Date.now();
  const result=await page.evaluate(async job=>{
   const THREE=await import('three');const shot=job.tour?window.__SHOTS.find(s=>s.id===job.tour):{...window.__SHOTS.find(s=>s.id===11),...job.camera,id:11};
   const hidden=(job.diagnosticHide||[]).flatMap(name=>window.engine.moduleRoots[name]||[]).map(o=>[o,o.visible]);
   for(const [o] of hidden)o.visible=false;
   let image;try{image=await window.__renderShotObj(shot,job.tour?1:16);}finally{for(const [o,v] of hidden)o.visible=v;}
const e=window.engine;e.camera.updateMatrixWorld(true);
   const frustum=new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(e.camera.projectionMatrix,e.camera.matrixWorldInverse));
   const buildings=(e.registry.auditBuildings||[]).map(b=>({...b,in_frustum:frustum.intersectsBox(new THREE.Box3(new THREE.Vector3(...b.min),new THREE.Vector3(...b.max)))}));
   const {closeStats}=await import('/src/arch-cn/close.js');return {image,buildings,camera:shot,near:closeStats()};
  },job);
  fs.writeFileSync(path.join(destination,job.id+'.png'),Buffer.from(result.image.split(',')[1],'base64'));
  delete result.image;
  fs.writeFileSync(path.join(destination,job.id+'.json'),JSON.stringify({...ready,...result,job,seconds:(Date.now()-before)/1000,logs:messages},null,2));
  console.log('FRAME_DONE '+job.id);
 }
} finally {await browser.close();await server.close();}
