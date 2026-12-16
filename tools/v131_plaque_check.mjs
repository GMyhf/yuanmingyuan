// 回归容量溢出、144块截断和共享材质污染；只用2D画布，不启动GPU场景。
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
import {startServer} from './serve.mjs';
const server=await startServer(0);
const browser=await puppeteer.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true,args:['--disable-gpu']});
try {
 const page=await browser.newPage();await page.goto(`http://127.0.0.1:${server.port}/package.json`);
 const result=await page.evaluate(async()=>{
  // 模块依赖沿用项目import map。
  const map=document.createElement('script');map.type='importmap';map.textContent=JSON.stringify({imports:{three:'/node_modules/three/build/three.module.js'}});document.head.append(map);
  const {buildPlaques,buildPlaqueRelief}=await import('/src/props/plaque.js');
  const rows=[];
  for(const count of [0,48,49,145]) {
   const slots=Array.from({length:count},(_,i)=>({text:'试'+String.fromCharCode(0x4e00+i),pos:[i*3,3,0],facing:180,size:[2,.8],style:'blue'}));
   const p=buildPlaques(slots);
   if(p.count!==count||p.texts.length!==count)throw Error('Missing plaques '+count);
   if(new Set(p.assignments.map(x=>x.page+':'+x.cell)).size!==count)throw Error('Wrong text aliases '+count);
   if(p.pages.some(x=>x.assignments.length>48))throw Error('Overfull page');
   if(p.assignments.some((a,i)=>a.text!==slots[i].text||a.slot!==i))throw Error('Changed requested text');
   const mats=p.pages.map(x=>x.fieldMat);if(new Set(mats).size!==mats.length)throw Error('Texture material reused');
   for(const m of mats){if(!m.map && !m.userData)throw Error('Missing atlas material');}
   if(buildPlaqueRelief(p,()=>false)!==null)throw Error('Empty relief not empty');
   rows.push({count,pages:p.pages.length,uniqueCells:new Set(p.assignments.map(x=>x.page+':'+x.cell)).size});
  }
  const a=buildPlaques([{text:'三友轩',pos:[0,0,0],size:[2,.8]}]),b=buildPlaques([{text:'含经堂',pos:[0,0,0],size:[2,.8]}]);
  if(a.pages[0].fieldMat===b.pages[0].fieldMat)throw Error('Cross-build texture contamination');
  return rows;
 });
 fs.writeFileSync('out/v131/plaque-tests.json',JSON.stringify(result,null,2)+'\n');console.log(result);
} finally {await browser.close();await server.close();}
