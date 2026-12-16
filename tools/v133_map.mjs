// 从这一轮的两套实际渲染快照采样，防止后续代码变更污染对照。
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {PNG} from 'pngjs';
import * as L from '../out/v133/after/project/src/world/layout.js';
import {OUTLINE, WALL_CORNERS} from '../out/v133/after/project/src/world/boundary.js';
import {gardenSD,waterSDF,heightAt} from '../out/v133/after/project/src/world/heightfield.js';
import * as old from '../out/v133/before/project/src/world/layout.js';
import {gardenSD as previous} from '../out/v133/before/project/src/world/heightfield.js';
import {crossing} from '../out/v133/after/project/src/sites/changchun/site.js';
const root='out/v133/', record=JSON.parse(fs.readFileSync(root+'after/frames/01.json'));
const {gates,runs}=record.gardenWall;
assert.equal(gates.length,6);
const segments=runs.flatMap(r=>r.slice(1).map((b,i)=>[r[i],b]));
function distance([x,z],[[a,b],[c,d]]){
  const u=c-a,v=d-b,t=Math.max(0,Math.min(1,((x-a)*u+(z-b)*v)/(u*u+v*v||1)));
  return Math.hypot(x-a-u*t,z-b-v*t);
}
const gateChecks=gates.map(({name,pos:[x,,z]})=>{
  const clearance=Math.min(...segments.map(s=>distance([x,z],s)));
  assert(clearance>1 && Math.abs(gardenSD(x,z)+2.5)<.01);
  return {name,x,z,clearance};
});
let wet=0,minDry=Infinity;
for(const [[a,b],[c,d]] of segments){
  const n=Math.ceil(Math.hypot(c-a,d-b))||1;
  for(let i=0;i<=n;i++){
    const w=waterSDF(a+(c-a)*i/n,b+(d-b)*i/n);
    minDry=Math.min(w,minDry);if(w<0)wet++;
  }
}
assert.equal(wet,0);
const bridges=[];
for(const [key,dx,dz,bearing] of [['danhuaitang',0,-40,0],['xiaoyoutian',0,10,180],['yulinglong',20,0,90],['fuchuntang',0,58,180],['fuchuntang',-40,0,270],['fenglinzhou',0,20,180],['jianbiting',0,12,180]]){
  const {center:[x,z],name,heading}=L.CHANGCHUN_SITES[key]||L.QICHUN_SITES[key];
  assert.equal(heading,180);
  const c=crossing([x+dx,z+dz],bearing);
  if(!c){bridges.push({name,bearing,status:'未检出跨水段'});continue;}
  const banks=c.slice(0,2).map(p=>({p,shore:waterSDF(...p),height:heightAt(...p)}));
  bridges.push({name,bearing,banks,status:banks.every(b=>b.shore>=0)?'两端落岸':'需核对'});
}
const sites=[L.HOUHU,L.QIANHU,L.FUHAI,L.DAGONGMEN,L.ZHENGDA_GUANGMING,L.JIUZHOU_QINGYAN,L.SHANGXIA_TIANGUANG,L.FANGHU_SHENGJING,...L.NINE_ISLANDS.filter(s=>![1,6].includes(s.id)),...Object.values(L.XIYANGLOU).filter(s=>s.center),...Object.values(L.CHANGCHUN_SITES),...Object.values(L.QICHUN_SITES)].map(({name,center})=>({name,center,sd:gardenSD(...center)}));
const collisions=record.buildings.filter(({min,max})=>segments.some(([a,b])=>[0,2].every((k,i)=>Math.min(a[i],b[i])<=max[k]&&Math.max(a[i],b[i])>=min[k]))).map(b=>b.name);
const bounds=[-800,-960,2400,1320],width=1600,height=1140,png=new PNG({width,height});
let changed=0;
for(let j=0;j<height;j++)for(let i=0;i<width;i++){
  const x=bounds[0]+2*i+1,z=bounds[1]+2*j+1,d=gardenSD(x,z);
  const inside=Object.values(L.GARDENS).some(({poly:p})=>x>p[0][0]&&x<p[2][0]&&z>p[0][1]&&z<p[2][1]);
  assert.equal(inside,d<0);
  if((previous(x,z)<0)!==inside)changed++;
  const color=waterSDF(x,z)<0?[65,129,149]:inside?[40,72,63]:[24,44,45];
  png.data.set([...color,255],4*(j*width+i));
}
assert(gardenSD(1200,0)<-600&&gardenSD(1326,-716.5)<0);
const report={bounds,sites,outline:OUTLINE,corners:WALL_CORNERS,old:old.GARDENS,current:L.GARDENS,gateChecks,bridges,collisions,wet,minDry,wall:runs,gridPoints:width*height,changed};
fs.writeFileSync(root+'ground.png',PNG.sync.write(png));
fs.writeFileSync(root+'geometry.json',JSON.stringify(report,null,2));
console.log({changed,wet,minDry,collisions,bridges:bridges.map(b=>[b.name,b.status]),outside:sites.filter(s=>s.sd>0)});
