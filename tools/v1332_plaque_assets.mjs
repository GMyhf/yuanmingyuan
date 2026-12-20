// Rebuild project plaque canvases and UVs on CPU; never create a WebGL renderer.
import fs from 'node:fs';
import puppeteer from 'puppeteer-core';
import {CHROME} from './browser.mjs';
import {startServer} from './serve.mjs';
const root=process.argv[2]||'out/v1332/assets';
if(fs.existsSync(`${root}/plaques.json`))throw Error('Refusing to overwrite a prepared atlas: '+root);
fs.mkdirSync(root,{recursive:true});
const gate=process.argv.includes('--hall13') ? 13 : process.argv.includes('--gate16') ? 16 : 0;
const referencePoints=[];
if(!gate){
const scene=JSON.parse(fs.readFileSync('out/cycles/5.json','utf8'));const binary=fs.readFileSync('out/cycles/5.bin');
for(const [v,,ins,name] of scene.meshes){
 if(name!=='props-plaque-field')continue;
 for(let j=0;j<ins[1]/19;j++){
  const m=Array.from({length:16},(_,k)=>binary.readFloatLE(ins[0]+(j*19+k)*4));
  for(let i=0;i<v[1]/6;i++){
   const p=[0,1,2].map(k=>binary.readFloatLE(v[0]+(i*6+k)*4));
   referencePoints.push([0,1,2].map(k=>p[0]*m[k]+p[1]*m[4+k]+p[2]*m[8+k]+m[12+k]));
  }
 }
}
}
const server=await startServer(0);const browser=await puppeteer.launch({executablePath:CHROME,headless:true,args:['--disable-gpu','--js-flags=--max-old-space-size=8192']});
try {
 const page=await browser.newPage();await page.goto(`http://127.0.0.1:${server.port}/package.json`);
 const result=await page.evaluate(async(referencePoints,gate)=>{
  const map=document.createElement('script');map.type='importmap';map.textContent=JSON.stringify({imports:{three:'/node_modules/three/build/three.module.js'}});document.head.append(map);
  const THREE=await import('three');const {RNG}=await import('/src/core/rng.js');const {Footprints}=await import('/src/core/footprints.js');
  const {Kit}=await import('/src/sites/fuhai/kit.js');const arch=await import('/src/sites/fuhai/arch.js');const {buildFanghu}=await import('/src/sites/fuhai/fanghu.js');
  const engine={params:new URLSearchParams('fhFar=0'),quality:{detail:1},registry:{fuhaiArch:arch,fuhaiFarLOD:false},slots:{},footprints:new Footprints(),rng:s=>new RNG(s),add:()=>{},scene:new THREE.Scene()};
  // Shot 16: measured front gate board, not the main hall (refs/V138.md).
  // src/sites/jiuzhou/sites.js: S.bld(70,-16), matching the exported south plaque.
  if(gate===13)engine.slots.plaque=[{pos:[70,5.03,458.93],size:[2.16,.72],facing:180,text:'勤政親賢',style:'blue'}];
  else if(gate===16)engine.slots.plaque=[{pos:[809,5.057667,-27.04],size:[1.566965,.522322],facing:180,text:'鏡中閣',style:'blue'}];
  else buildFanghu(engine,new Kit('fanghu-texture-recovery'));
  const styleRecovery=[];
  for(const s of engine.slots.plaque||[]){
   const a=Math.PI-(s.facing??180)*Math.PI/180,h=s.size[1];let outer=0,inner=0;
   for(const p of referencePoints){
    const dx=p[0]-s.pos[0],dy=p[1]-s.pos[1],dz=p[2]-s.pos[2];const x=Math.cos(a)*dx-Math.sin(a)*dz,z=Math.sin(a)*dx+Math.cos(a)*dz;
    if(Math.abs(x)>=2.2||Math.abs(dy)>=h/2+.01)continue;
    if(Math.abs(z-.11)<.002)outer=Math.max(outer,Math.abs(x));
    if(Math.abs(z-.075)<.002)inner=Math.max(inner,Math.abs(x));
   }
   if(outer&&inner){const fw=outer-inner;const blue=Math.min(.17*h+.02,.26),black=Math.min(.13*h+.02,.18);s.style=Math.abs(fw-blue)<Math.abs(fw-black)?'blue':'black';styleRecovery.push({pos:s.pos,style:s.style,measured_frame_width:fw});}
  }
  const {buildPlaques}=await import('/src/props/plaque.js');const p=buildPlaques(engine.slots.plaque||[]);
  return {styleRecovery,slots:engine.slots.plaque,assignments:p.assignments,pages:p.pages.map((p,i)=>{
   const m=p.group.children.find(o=>o.name==='props-plaque-field');const g=m.geometry;const tris=[];const pos=g.attributes.position,uv=g.attributes.uv;
   for(let k=0;k<g.index.count;k+=3){const ids=[0,1,2].map(j=>g.index.getX(k+j));tris.push({positions:ids.map(i=>[pos.getX(i),pos.getY(i),pos.getZ(i)]),uv:ids.map(i=>[uv.getX(i),uv.getY(i)])});}
   return {atlas:`plaque-${i}.png`,png:p.canvas.toDataURL('image/png').split(',')[1],triangles:tris};
  })};
 },referencePoints,gate);
 for(const p of result.pages){fs.writeFileSync(`${root}/${p.atlas}`,Buffer.from(p.png,'base64'));delete p.png;}
 fs.writeFileSync(`${root}/styles.json`,JSON.stringify(result.styleRecovery,null,2));
 fs.writeFileSync(`${root}/plaques.json`,JSON.stringify(result));console.log('CPU_PLAQUES',result.slots.length,result.pages.length);
}finally{await browser.close();await server.close();}
