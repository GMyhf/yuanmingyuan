// Recover the existing terrain shader masks on CPU. No scene coordinates change.
import fs from 'node:fs';
import {PNG} from 'pngjs';
import {buildMaskData} from '../src/terrain/masks.js';
import {heightAt,waterSDF,padSD} from '../src/world/heightfield.js';
import {GLAZE} from '../src/materials/glazed.js';
const root=process.argv[2]||'out/v1334/assets';
if(fs.existsSync(`${root}/terrain-mask.png`))throw Error('Assets already frozen');
fs.mkdirSync(root,{recursive:true});
const m=buildMaskData(3072);const png=new PNG({width:m.width,height:m.height});png.data=Buffer.from(m.data);
fs.writeFileSync(`${root}/terrain-mask.png`,PNG.sync.write(png));
fs.writeFileSync(`${root}/terrain-mask.json`,JSON.stringify({width:m.width,height:m.height,box:m.box,channels:['SDF=(R*64)-16 metres','revetment','trail distance/8m','building pad'],source:'src/terrain/masks.js'}));
fs.writeFileSync(`${root}/roof-colors.json`,JSON.stringify(GLAZE));
const manifest=JSON.parse(fs.readFileSync('out/cycles/11.json'));const bin=fs.readFileSync('out/cycles/11.bin');let seed=1334;const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
const roots=new Map();for(const [v,idx,ins,name] of manifest.meshes){if(!name.startsWith('bark'))continue;for(let i=0;i<ins[1]/19;i++){const o=ins[0]+i*76;const p=[12,13,14].map(k=>bin.readFloatLE(o+k*4));roots.set(p.map(x=>x.toFixed(2)).join(','),p);}}
const candidates=[];for(const [x,y,z] of roots.values()){
 if(Math.hypot(x-2480,z+560)>2100||x<450||x>2220||z>550||z< -760)continue;
 for(let i=0;i<3;i++){const a=random()*Math.PI*2,r=2+random()*4,px=x+r*Math.cos(a),pz=z+r*Math.sin(a),s=waterSDF(px,pz);if(s<2.2||padSD(px,pz,30)<14)continue;
 const u=Math.floor((px-m.box[0])/(m.box[2]-m.box[0])*m.width),v=Math.floor((pz-m.box[1])/(m.box[3]-m.box[1])*m.height);if(u<0||v<0||u>=m.width||v>=m.height||m.data[(v*m.width+u)*4+2]<110)continue;
 candidates.push([px,y+heightAt(px,pz)-heightAt(x,z),pz,.65+random()*.9,random()*Math.PI*2]);
 }
}
fs.writeFileSync(`${root}/understory.json`,JSON.stringify({seed:1334,roots:roots.size,candidates,rule:'Near existing tree roots; outside water, pads and mapped paths. Runtime ground ray check rejects paving/structures.'}));
console.log('CPU_ASSETS',m.width,m.height,'understory candidates',candidates.length);
