// Geometry regression: one walking surface, same plan coverage at crossings.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {CSite,spanOf,bays} from '../src/sites/changchun/site.js';
const cases=[{x:0,z:16,w:60,d:54,main:{n:5,bw:3.9,depth:9}},{x:15,z:-4,w:44,d:44},{x:-20,z:6,w:46,d:38},{x:0,z:0,w:52,d:42,wings:false},{x:0,z:0,w:60,d:54,pave:'full'}];
const area=r=>(r[2]-r[0])*(r[3]-r[1]);const overlap=(a,b)=>Math.max(0,Math.min(a[2],b[2])-Math.max(a[0],b[0]))*Math.max(0,Math.min(a[3],b[3])-Math.max(a[1],b[1]));
const results=[];
for(const o of cases){
 const rects=[];const noop=()=>{};const fake={name:'test',clear:noop,hall:noop,tower:noop,tree:noop,wall:noop,gate:noop,court:(x0,z0,x1,z1,mat)=>rects.push({rect:[x0,z0,x1,z1],mat})};
 CSite.prototype.courtyard.call(fake,o);
 let sum=0;for(let i=0;i<rects.length;i++)for(let j=i+1;j<rects.length;j++)sum+=overlap(rects[i].rect,rects[j].rect);
 assert.ok(sum<1e-9,'coplanar walking surfaces overlap');
 let preserved=true;
 if(o.pave!=='full'&&o.wings!==false){
  const depth=o.main?.depth??8,half=bays(o.main?.n??5,o.main?.bw??3.6),mz=o.z-o.d/2+depth/2+2.2,fz=mz+depth/2,gz=o.z+o.d/2,wzc=(fz+gz)/2+.5;
  const old=[[o.x-spanOf(half)*.32,fz-.5,o.x+spanOf(half)*.32,fz+3.2],[o.x-1.3,fz+3.2,o.x+1.3,gz-.4],[o.x-o.w/2+6,wzc-1.1,o.x+o.w/2-6,wzc+1.1]];
  const oldUnion=old.reduce((s,r)=>s+area(r),0)-overlap(old[1],old[2]);const actual=rects.reduce((s,r)=>s+area(r.rect),0);assert.ok(Math.abs(actual-oldUnion)<1e-8);
  // Check actual coverage, not only the aggregate area.
  for(let x=o.x-o.w/2;x<=o.x+o.w/2;x+=.37)for(let z=o.z-o.d/2;z<=o.z+o.d/2;z+=.41){const hit=r=>x>=r[0]&&x<=r[2]&&z>=r[1]&&z<=r[3];assert.equal(old.some(hit),rects.some(r=>hit(r.rect)));}
 }
 results.push({case:o,overlap_area:sum,plan_coverage_preserved:preserved,rectangles:rects});
}
fs.writeFileSync('out/v1334-review/path-generator-check.json',JSON.stringify({passed:true,cases:results,note:'Source generator fixed for future exports. Frozen out/cycles/11.bin and current review scene are deliberately unchanged.'},null,2));
console.log('CROSSING_COVERAGE_AND_NO_OVERLAP_OK',cases.length);
