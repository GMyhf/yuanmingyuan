import fs from 'node:fs';
import {heightAt,waterSDF} from '../out/v1335-export/source-17807e4/src/world/heightfield.js';
import {trailOffset,trailOK} from '../out/v1335-export/source-17807e4/src/terrain/masks.js';
const root='out/v1350/assets',old=JSON.parse(fs.readFileSync(root+'/stone-candidates.json'));
fs.writeFileSync(root+'/stone-sites.json',JSON.stringify(old.map(x=>({...x,sdf:waterSDF(x.position[0],x.position[2]),ground:heightAt(x.position[0],x.position[2])}))));
const occ=JSON.parse(fs.readFileSync('out/v1337/occupancy/map.json')),buf=fs.readFileSync('out/v1337/occupancy/clearance.bin');
const clear=(x,z)=>{const i=Math.floor((x-occ.box[0])/occ.cell),j=Math.floor((z-occ.box[1])/occ.cell);return i<0||j<0||i>=occ.width||j>=occ.height?0:buf.readFloatLE((j*occ.width+i)*4);};
// Broad outer-garden patches, separated by open views; no formal courtyards filled.
const groves=JSON.parse(fs.readFileSync(root+'/grove-centers.json')).map(center=>({center,r:[20,16]}));
let seed=1350;const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};const trees=[],shrubs=[];
const score=(x,z)=>Math.max(...groves.map(g=>Math.exp(-(((x-g.center[0])/g.r[0])**2+((z-g.center[1])/g.r[1])**2)*1.8)));
for(let x=1450;x<1940;x+=1.2)for(let z=-315;z<180;z+=1.2){
 const px=x+(rand()-.5)*1.2,pz=z+(rand()-.5)*1.2,d=waterSDF(px,pz),q=score(px,pz);
 if(q<.20||d<3||clear(px,pz)<3||trailOK(px,pz)&&Math.abs(d-trailOffset(px,pz))<3||rand()>.90*q)continue;
 shrubs.push({position:[px,heightAt(px,pz),pz],height:.65+q*.9+rand()*.35,kind:rand()<.5?'shrub_a':'shrub_b',angle:rand()*Math.PI*2});
}
for(const g of groves)for(let k=0;k<100;k++){
 const a=rand()*Math.PI*2,r=Math.sqrt(rand())*.75,x=g.center[0]+Math.cos(a)*g.r[0]*r,z=g.center[1]+Math.sin(a)*g.r[1]*r,h=9+rand()*4,d=waterSDF(x,z);
 if(d<6||clear(x,z)<6||trailOK(x,z)&&Math.abs(d-trailOffset(x,z))<6||trees.some(t=>Math.hypot(t.position[0]-x,t.position[2]-z)<6))continue;
 trees.push({position:[x,heightAt(x,z),z],height:h,asset:['island_tree_01','island_tree_02','jacaranda_tree'][trees.length%3],angle:rand()*Math.PI*2,grove:g.center});
 if(trees.filter(t=>t.grove===g.center).length>=8)break;
}
fs.writeFileSync(root+'/planting.json',JSON.stringify({groves,trees,shrubs,seed:1350,rule:'actual hardscape/court clearance, water/trail clearance; runtime ground/view checks; conceptual visual design'}));
const cfg=JSON.parse(fs.readFileSync('out/v1348/assets-final/b-cases.json'));cfg.enhancement='v1350_landscape';cfg.baseline='out/v1348-final/3840/11/0153.png';fs.writeFileSync(root+'/b-cases.json',JSON.stringify(cfg,null,2));console.log('PLANTING_CANDIDATES',trees.length,shrubs.length);
