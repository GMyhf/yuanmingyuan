// V13.9 审查 worker：在 v138_worker.mjs 基础上把 ready 的 xiyanglou 换成完整登记 + probe 统计：
//   probe.gateVeg = 线法山东西门楼矩形（世界 4.1 × 9.7 m 半幅）内树干数；probe.pathVeg = 盘山道中线 1.05 m 内树干数；
//   probe.buildings/pools/levels = registry.xiyanglou 的建筑包围盒、水池、台地标高，供 check 做轴线与间距断言。
// 由 tools/v139_setup.py 复制到快照的 project/tools/v132_worker.mjs（队列按该文件名启动）。
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import puppeteer from 'puppeteer-core';
import { CHROME,gpuArgs } from './browser.mjs';
import { startServer } from './serve.mjs';
const root=process.argv[2]||'out/v139';
const destination=path.resolve(root,'frames');fs.mkdirSync(destination,{recursive:true});
const server=await startServer(0,path.resolve(root,'project'));
const browser=await puppeteer.launch({executablePath:CHROME,headless:true,protocolTimeout:900000,args:[...gpuArgs(),'--no-sandbox','--disable-gpu-watchdog','--disable-background-timer-throttling','--js-flags=--max-old-space-size=16384'],defaultViewport:{width:1920,height:1080}});
try {
 const page=await browser.newPage();const messages=[];
 page.on('console',m=>{messages.push(`[${m.type()}] ${m.text()}`);console.log(m.text());});page.on('pageerror',e=>messages.push('[uncaught] '+e.stack));
 const start=Date.now();
 await page.goto(`http://127.0.0.1:${server.port}/?mode=still&quality=high&w=1920&h=1080&shot=11&guide=0`,{waitUntil:'load',timeout:900000});
 await page.waitForFunction('window.__READY || window.__RENDER_ERROR',{timeout:900000});
 const ready=await page.evaluate(()=>({worker:'v139',error:window.__RENDER_ERROR,gpu:window.__GPU_INFO,stats:window.__STATS,modules:Object.keys(window.engine.moduleRoots||{}),phase:window.engine.registry.phase,gardenWall:window.engine.registry.gardenWall,probe:(()=>{const e=window.engine;const xy=e.registry.xiyanglou||{};const veg=e.registry.vegetation;const c=[1854,-579];const pts=[];for(let i=0;i<=144;i++){const t=i/144,a=t*3.2*Math.PI*2+Math.PI,r=30+(4.6-30)*t;pts.push([c[0]+Math.sin(a)*r,c[1]-Math.cos(a)*r]);}const dPath=(x,z)=>{let d=1e9;for(let i=0;i<pts.length-1;i++){const[ax,az]=pts[i],[bx,bz]=pts[i+1];const ex=bx-ax,ez=bz-az;const t=Math.max(0,Math.min(1,((x-ax)*ex+(z-az)*ez)/(ex*ex+ez*ez||1)));d=Math.min(d,Math.hypot(x-ax-ex*t,z-az-ez*t));}return d;};const gateVeg={west:0,east:0};let pathVeg=0,nVeg=0;for(const v of veg?.variants||[]){for(const it of v.inst||[]){nVeg++;if(Math.abs(it.x-1792)<4.1&&Math.abs(it.z+579)<9.7)gateVeg.west++;if(Math.abs(it.x-1906)<4.1&&Math.abs(it.z+579)<9.7)gateVeg.east++;if(Math.abs(it.x-1854)<33&&Math.abs(it.z+579)<33&&dPath(it.x,it.z)<1.05)pathVeg++;}}return{buildings:xy.buildings,pools:xy.pools,levels:xy.levels,tris:xy.triangles,gateVeg,pathVeg,nVeg};})()}));
 if(ready.error)throw Error(ready.error);
 if(/swiftshader|llvmpipe|software/i.test(JSON.stringify(ready.gpu)))throw Error('Software GPU fallback');
 console.log('READY',JSON.stringify({gpu:ready.gpu,build_seconds:(Date.now()-start)/1000,probe:{gateVeg:ready.probe.gateVeg,pathVeg:ready.probe.pathVeg,nVeg:ready.probe.nVeg}}));
 for await(const line of readline.createInterface({input:process.stdin,crlfDelay:Infinity})) {
  if(!line.trim())continue;const job=JSON.parse(line);const before=Date.now();
  const result=await page.evaluate(async job=>{
   const THREE=await import('three');
   const base=window.__SHOTS.find(s=>s.id===(job.tour??job.shotId??11));
   const shot=job.tour||job.shotId?{...base}:{...base,...job.camera,id:11};
   let image;try{image=await window.__renderShotObj(shot,job.tour?1:16);}catch(e){throw e;}
   const e=window.engine;e.camera.updateMatrixWorld(true);
   return {image,camera:shot};
  },job);
  fs.writeFileSync(path.join(destination,job.id+'.png'),Buffer.from(result.image.split(',')[1],'base64'));
  delete result.image;
  fs.writeFileSync(path.join(destination,job.id+'.json'),JSON.stringify({...ready,...result,job,seconds:(Date.now()-before)/1000,logs:messages},null,2));
  console.log('FRAME_DONE '+job.id);
 }
} finally {await browser.close();await server.close();}
