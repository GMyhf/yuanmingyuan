// V13.18 灰瓦亮点诊断（四）：射线命中三角形的部件 aux.w（0 板瓦 / 1 筒瓦）与命中 uv。
import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer-core';
import { CHROME, gpuArgs } from './browser.mjs';
import { startServer } from './serve.mjs';
const ROOT='out/v1318/diag';
const CAM={name:'灰瓦亮点A',close:true,pos:[-10,18,233],target:[0,9,218],fov:37};
const rc=JSON.parse(fs.readFileSync(`${ROOT}/raycast.json`,'utf8'));
const PTS=rc.pts;
const server=await startServer(0,path.resolve('out/v1317/after/project'));
const browser=await puppeteer.launch({executablePath:CHROME,headless:true,protocolTimeout:900000,args:[...gpuArgs(),'--no-sandbox','--disable-gpu-watchdog','--disable-background-timer-throttling','--js-flags=--max-old-space-size=16384'],defaultViewport:{width:1920,height:1080}});
try{
 const page=await browser.newPage();
 await page.goto(`http://127.0.0.1:${server.port}/?mode=still&quality=high&w=1920&h=1080&shot=11&guide=0`,{waitUntil:'load',timeout:900000});
 await page.waitForFunction('window.__READY || window.__RENDER_ERROR',{timeout:900000});
 const out=await page.evaluate(async (cfg)=>{
  const THREE=await import('three');
  const base=window.__SHOTS.find(s=>s.id===11);
  window.engine.applyShot({...base,...cfg.cam,id:11});
  window.engine.camera.updateMatrixWorld(true);
  window.engine.scene.updateMatrixWorld(true);
  const raycaster=new THREE.Raycaster();
  const res=[];
  for(const [py,px] of cfg.pts){
   const ndc=new THREE.Vector2((px+0.5)/1920*2-1,-((py+0.5)/1080*2-1));
   raycaster.setFromCamera(ndc,window.engine.camera);
   const hit=raycaster.intersectObjects(window.engine.scene.children,true)[0];
   const g=hit.object.geometry, idx=g.index?g.index.array:null, aux=g.attributes.aux, uv=g.attributes.uv;
   const corners=[0,1,2].map(k=>{const i=idx?idx[hit.faceIndex*3+k]:hit.faceIndex*3+k;return {part:+aux.getW(i).toFixed(1),uv:[+uv.getX(i).toFixed(2),+uv.getY(i).toFixed(2)]};});
   res.push({px,py,uv:hit.uv?[+hit.uv.x.toFixed(2),+hit.uv.y.toFixed(2)]:null,corners,mat:hit.object.material.name});
  }
  return res;
 },{cam:CAM,pts:PTS});
 fs.writeFileSync(`${ROOT}/parts2.json`,JSON.stringify(out,null,2));
 for(const r of out) console.log((r.px+','+r.py),'uv',JSON.stringify(r.uv),'parts',JSON.stringify(r.corners.map(c=>c.part)));
 const parts=out.flatMap(r=>r.corners.map(c=>c.part));
 console.log('summary: barrel(1)=',parts.filter(p=>p===1).length,'pan(0)=',parts.filter(p=>p===0).length);
}finally{await browser.close();await server.close();}
console.log('part2 done');
