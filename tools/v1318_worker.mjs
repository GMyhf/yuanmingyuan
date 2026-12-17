// V13.18 审查 worker（灰瓦亮点连续移动镜头检验）：job.spp 可选（默认 16；q 组 1 spp 模拟运动帧）。probe 沿用 V13.14 字段。
//   probe.axis = registry.jiuzhouAxis（九州清晏殿七间 + 三间后抱厦、backEdge）
//   probe.flights = registry.fanghuFlights（方壶中亭前三跑出阶宽度）
//   probe.ringCrossings = 岛际／前湖桥（ends/width/deck）；probe.approaches = 接坡列表（name/start/deck/width/step）
//   probe.ponds = 九州院内水池数；probe.nVeg = 植被实例总数
// 由 tools/v1310_setup.py 复制到快照的 project/tools/v132_worker.mjs（队列按该文件名启动）。
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import puppeteer from 'puppeteer-core';
import { CHROME,gpuArgs } from './browser.mjs';
import { startServer } from './serve.mjs';
const root=process.argv[2]||'out/v1318';
const destination=path.resolve(root,'frames');fs.mkdirSync(destination,{recursive:true});
const server=await startServer(0,path.resolve(root,'project'));
const browser=await puppeteer.launch({executablePath:CHROME,headless:true,protocolTimeout:900000,args:[...gpuArgs(),'--no-sandbox','--disable-gpu-watchdog','--disable-background-timer-throttling','--js-flags=--max-old-space-size=16384'],defaultViewport:{width:1920,height:1080}});
try {
 const page=await browser.newPage();const messages=[];
 page.on('console',m=>{messages.push(`[${m.type()}] ${m.text()}`);console.log(m.text());});page.on('pageerror',e=>messages.push('[uncaught] '+e.stack));
 const start=Date.now();
 await page.goto(`http://127.0.0.1:${server.port}/?mode=still&quality=high&w=1920&h=1080&shot=11&guide=0`,{waitUntil:'load',timeout:900000});
 await page.waitForFunction('window.__READY || window.__RENDER_ERROR',{timeout:900000});
 const ready=await page.evaluate(()=>({worker:'v1318',error:window.__RENDER_ERROR,gpu:window.__GPU_INFO,stats:window.__STATS,modules:Object.keys(window.engine.moduleRoots||{}),phase:window.engine.registry.phase,gardenWall:window.engine.registry.gardenWall,xiyanglou:window.engine.registry.xiyanglou?.levels,probe:(()=>{const e=window.engine;const r=e.registry;let nVeg=0;for(const v of r.vegetation?.variants||[])nVeg+=v.inst?.length||0;return{year:r.phase?.year,decisions:(r.phase?.decisions||[]).map(d=>({key:d.key,from:d.from,included:d.included,source:d.source})),qichunSites:(r.changchun?.sites||[]).map(s=>s.name),nVeg};})()}));
 if(ready.error)throw Error(ready.error);
 if(/swiftshader|llvmpipe|software/i.test(JSON.stringify(ready.gpu)))throw Error('Software GPU fallback');
 console.log('READY',JSON.stringify({gpu:ready.gpu,build_seconds:(Date.now()-start)/1000,probe:{decisions:ready.probe.decisions.length,qichunSites:ready.probe.qichunSites.length,nVeg:ready.probe.nVeg}}));
 for await(const line of readline.createInterface({input:process.stdin,crlfDelay:Infinity})) {
  if(!line.trim())continue;const job=JSON.parse(line);const before=Date.now();
  const result=await page.evaluate(async job=>{
   const base=window.__SHOTS.find(s=>s.id===(job.tour??job.shotId??11));
   const shot=job.tour||job.shotId?{...base}:{...base,...job.camera,id:11};
   const image=await window.__renderShotObj(shot,job.tour?1:(job.spp??16));
   const e=window.engine;e.camera.updateMatrixWorld(true);
   return {image,camera:shot};
  },job);
  fs.writeFileSync(path.join(destination,job.id+'.png'),Buffer.from(result.image.split(',')[1],'base64'));
  delete result.image;
  fs.writeFileSync(path.join(destination,job.id+'.json'),JSON.stringify({...ready,...result,job,seconds:(Date.now()-before)/1000,logs:messages},null,2));
  console.log('FRAME_DONE '+job.id);
 }
} finally {await browser.close();await server.close();}
