import fs from 'node:fs';
import assert from 'node:assert/strict';
import {OUTLINE,GARDENS,SOUTHWEST,WALL_CORNERS,WALL_INSET} from '../out/v134/after/project/src/world/boundary.js';
import {gardenSD,sdPolygon,waterSDF} from '../out/v134/after/project/src/world/heightfield.js';
import {phaseFor,includeDated} from '../out/v134/after/project/src/world/period.js';
const root='out/v134/';
const len=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const leg=len(SOUTHWEST[0],SOUTHWEST[1]);
assert(leg>300&&leg<320);
const [p,q,t]=SOUTHWEST;
assert(p[0]>q[0]&&p[1]<q[1]&&q[0]>t[0]&&q[1]===t[1]);
let samples=0,wetSamples=0;
for(let z=-850.25;z<=1230;z+=3)for(let x=-725.25;x<=2250;x+=3){
  const zone=Object.values(GARDENS).filter(g=>sdPolygon(x,z,g.poly)<0);
  assert(zone.length<=1 && (gardenSD(x,z)<0)===(zone.length===1));
  samples++;
}
for(const [i,a] of WALL_CORNERS.entries()){
  const b=WALL_CORNERS[(i+1)%OUTLINE.length],u=OUTLINE[i],v=OUTLINE[(i+1)%OUTLINE.length];
  for(const c of [a,b])assert(Math.abs(((v[0]-u[0])*(c[1]-u[1])-(v[1]-u[1])*(c[0]-u[0]))/len(u,v)-WALL_INSET)<1e-6);
  if(i>=6&&i<9)for(let j=0;j<=Math.ceil(len(a,b));j++){
    const k=j/Math.ceil(len(a,b));
    if(waterSDF(a[0]+k*(b[0]-a[0]),a[1]+k*(b[1]-a[1]))<1.5)wetSamples++;
  }
}
assert.equal(wetSamples,0);
assert(gardenSD(1322,1105.5)>0&&gardenSD(1120,1060)<0);
const all={params:new URLSearchParams('period=all-recorded'),registry:{}};
assert(phaseFor(all).year===null&&includeDated(all,'嘉庆',1796,'refs/V134.md'));
const report={leg,wetSamples,samples,outline:OUTLINE,corners:WALL_CORNERS};
console.log(report);
fs.writeFileSync(root+'geometry.json',JSON.stringify(report,null,2));
