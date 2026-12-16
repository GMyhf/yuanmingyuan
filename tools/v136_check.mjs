import fs from 'node:fs';
import assert from 'node:assert/strict';
import {waterSDF,heightAt} from '../out/v136/final/project/src/world/heightfield.js';
import {buildTrails} from '../out/v136/final/project/src/terrain/masks.js';
const root='out/v136/';
const {approaches,bridges,banks}=JSON.parse(fs.readFileSync(root+'final/frames/01.json'));
const trails=buildTrails().flat();
const distance=([x,z],[u,v])=>Math.hypot(u-x,v-z);
const lines=approaches.map(({name,start,points,width,step})=>{
  let minDry=Infinity,minHeight=Infinity,length=0;
  const path=[start,...points];
  for(let i=1;i<path.length;i++){
    const a=path[i-1],b=path[i],l=distance(a,b);
    const ux=(b[0]-a[0])/l,uz=(b[1]-a[1])/l;
    length+=l;
    const n=Math.ceil(l/.25);
    for(let j=0;j<=n;j++)for(const k of [-1,-.5,0,.5,1]){
      const off=k*(width/2+.15);
      const x=a[0]+ux*l*j/n-uz*off,z=a[1]+uz*l*j/n+ux*off;
      minDry=Math.min(minDry,waterSDF(x,z));
      minHeight=Math.min(minHeight,heightAt(x,z));
    }
  }
  const end=points.at(-1);
  const nearestTrail=Math.min(...trails.map(p=>distance(end,p)));
  return {name,minDry,minHeight,step,length,nearestTrail,end};
});
const bridgeChecks=bridges.map(({ends:[a,b],width})=>{
  const len=distance(a,b),dx=(a[0]-b[0])/len,dz=(a[1]-b[1])/len;
  const minDry=Math.min(...[a,b].flatMap(([x,z])=>Array.from({length:21},(_,i)=>{
    const d=(i/20-.5)*width;return waterSDF(x-dz*d,z+dx*d);
  })));
  return {a,b,len,minDry};
});
console.log(banks,bridgeChecks.length);
console.table(lines.map(l=>[l.name,l.minDry.toFixed(2),l.step.toFixed(2),l.nearestTrail.toFixed(2)]));
assert(bridgeChecks.length===8 && bridgeChecks.every(b=>b.minDry>.5));
assert(lines.every(l=>l.minDry>0 && l.minHeight>0 && l.step<=.141));
const find=name=>lines.find(l=>l.name===name);
for(const name of ['西汊南堍','前湖东桥南','鉴碧亭南堍']) assert(find(name).nearestTrail<.1);
assert(distance(find('前湖西桥南').end,find('西汊北堍').end)<.01);
assert(banks.ribs>0 && banks.shrubs>0 && banks.trees>0);
assert(bridges.every(b=>b.ends.every(p=>approaches.some(a=>distance(a.start,p)<.01))));
fs.writeFileSync(root+'geometry.json',JSON.stringify({banks,bridgeChecks,lines,approaches},null,2));
