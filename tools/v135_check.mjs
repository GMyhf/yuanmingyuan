import fs from 'node:fs';
import assert from 'node:assert/strict';
import { PNG } from 'pngjs';
const root='out/v135/';
const results={};
for (const stage of ['before','after']) {
  const base='../'+root+stage+'/project/src/';
  const {waterGrid,waterSDF,heightAt,gardenSD}=await import(base+'world/heightfield.js');
  const L=await import(base+'world/layout.js');
  const {crossing}=await import(base+'sites/changchun/site.js');
  const {nx, nz, x0,z0,cell,data}=waterGrid();
  const png=new PNG({width:nx,height:nz});
  const labels=new Int32Array(data.length),queue=new Int32Array(data.length);
  let label=0, outside=0;
  for(let i=0;i<data.length;i++){
    assert(Number.isFinite(data[i]));
    const x=x0+cell*(i%nx),z=z0+cell*Math.floor(i/nx),inside=gardenSD(x,z)<0;
    const water=data[i]<0;
    if(water&&!inside)outside++;
    png.data.set([...(water?[48,121,145]:inside?[236,228,203]:[198,193,173]),255],4*i);
    if(labels[i])continue;
    labels[i]=++label;queue[0]=i;
    for(let head=0,end=1;head<end;head++){
      const j=queue[head];
      for(const k of [j-nx,j+nx,j-1,j+1]){
        if(k<0||k>=data.length||labels[k]||(data[k]<0)!==water||Math.abs(j%nx-k%nx)>1)continue;
        labels[k]=label;queue[end++]=k;
      }
    }
  }
  const point=([x,z])=>({x,z,d:waterSDF(x,z),label:labels[Math.round((z-z0)/cell)*nx+Math.round((x-x0)/cell)]});
  const islands=L.NINE_ISLANDS.map(s=>point(s.center));
  const lakes=[[0,0],[0,300],[702,0],[1340,500],[1680,480],[1750,750],[2050,850],[1360,900],[1060,1030]].map(point);
  const sites=Object.values(L.QICHUN_SITES).map(s=>({name:s.name,...point(s.center)}));
  const bridges=[[1610,858,180],[1570,800,270],[1450,545,180],[1800,440,0],[1990,872,180]].map(([x,z,b])=>{
    const [a,c,length]=crossing([x,z],b);
    return {a,c,length,ends:[a,c].map(p=>[waterSDF(...p),heightAt(...p)])};
  });
  results[stage]={outside,islands,lakes,sites,bridges};
  console.log(stage,outside,islands.map(s=>s.label),lakes.map(s=>[s.label,Math.round(s.d)]),sites.filter(s=>s.d<0),bridges.map(s=>s.length));
  fs.writeFileSync(root+stage+'.png',PNG.sync.write(png));
}
const a=results.after;
assert.equal(a.outside,0);
assert(a.islands.every(p=>p.d>0) && new Set(a.islands.map(p=>p.label)).size===9);
assert(a.lakes.every(p=>p.d<0));
assert(a.lakes.slice(0,3).every(p=>p.label===a.lakes[0].label));
assert(a.lakes.slice(3).every(p=>p.label===a.lakes[3].label));
assert(a.sites.every(p=>p.d>0));
assert(a.bridges.every(b=>b.ends.every(([d,h])=>d>0&&h>0)));
const {waterSDF,heightAt}=await import('../out/v135/after/project/src/world/heightfield.js');
const frame=JSON.parse(fs.readFileSync(root+'after/frames/01.json'));
a.ringBridges=frame.halls.map(({bridge})=>bridge.map(([x,z])=>({x,z,d:waterSDF(x,z),h:heightAt(x,z)})));
console.log('ring bridges',a.ringBridges.length);
assert(a.ringBridges.length>=2 && a.ringBridges.flat().every(p=>p.d>0&&p.h>0));
for(const x of [-105,105])assert(a.ringBridges.some(([p])=>p.x===x));
fs.writeFileSync(root+'geometry.json',JSON.stringify(results,null,2));
