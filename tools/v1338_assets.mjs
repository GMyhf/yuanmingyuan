// Controlled B-camera landscape study; same buildings, terrain and water outline.
import fs from 'node:fs';
import {heightAt,waterSDF} from '../out/v1335-export/source-17807e4/src/world/heightfield.js';
import {trailOffset,trailOK} from '../out/v1335-export/source-17807e4/src/terrain/masks.js';
const root='out/v1338/assets';fs.mkdirSync(root,{recursive:true});if(fs.existsSync(root+'/landscape.json'))throw Error('Frozen assets exist');
const data=JSON.parse(fs.readFileSync('out/v1337/assets-v3/landscape.json'));
const occ=JSON.parse(fs.readFileSync('out/v1337/occupancy/map.json')),buf=fs.readFileSync('out/v1337/occupancy/clearance.bin');
const clear=(x,z)=>{const i=Math.floor((x-occ.box[0])/occ.cell),j=Math.floor((z-occ.box[1])/occ.cell);return i<0||j<0||i>=occ.width||j>=occ.height?0:buf.readFloatLE((j*occ.width+i)*4);};
let seed=1338;const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
const baseTrees=data.trees.length,baseShrubs=data.shrubs.length;
// Groups along the main island perimeter; protected courts and paths remain open.
for(let x=1450;x<1950;x+=5)for(let z=-320;z<200;z+=5){
 const px=x+(rand()-.5)*4,pz=z+(rand()-.5)*4,s=waterSDF(px,pz),c=clear(px,pz);
 const patch=.5+.5*Math.sin(px*.049+Math.sin(pz*.027)*2)*Math.cos(pz*.041);
 if(s<1.8||s>22||c<3||patch<.39||rand()>.58||trailOK(px,pz)&&Math.abs(s-trailOffset(px,pz))<3)continue;
 data.shrubs.push({position:[px,heightAt(px,pz),pz],height:.65+rand()*1.25,kind:rand()<.5?'shrub_a':'shrub_b',angle:rand()*Math.PI*2,role:'shore-understory'});
}
// Varied outer groves, with open pockets instead of a uniform blanket of trees.
for(let x=1460;x<1940;x+=12)for(let z=-300;z<190;z+=12){
 const px=x+(rand()-.5)*9,pz=z+(rand()-.5)*9,s=waterSDF(px,pz),c=clear(px,pz);
 const patch=.5+.5*Math.sin(px*.027+Math.sin(pz*.023)*1.5)*Math.cos(pz*.031);
 const h=7+rand()*8,canopy=h*.55;
 if(s<canopy+4||s>65||c<canopy+3||patch<.62||rand()>.7||trailOK(px,pz)&&Math.abs(s-trailOffset(px,pz))<canopy+3)continue;
 if(data.trees.some(t=>Math.hypot(t.position[0]-px,t.position[2]-pz)<7))continue;
 data.trees.push({position:[px,heightAt(px,pz),pz],height:h,kind:'broad_mid',angle:rand()*Math.PI*2,role:'main-island-grove'});
}
data.v1338={seed:1338,added_trees:data.trees.length-baseTrees,added_shrubs:data.shrubs.length-baseShrubs,scope:'main-island shore understory and varied outer groves; conceptual, not historical planting evidence'};
fs.writeFileSync(root+'/landscape.json',JSON.stringify(data));const cfg=JSON.parse(fs.readFileSync('out/v1337/assets-v3/cases.json'));cfg.cases={'153':cfg.cases['153']};cfg.landscape_file=root+'/landscape.json';cfg.enhancement='v1338_landscape';cfg.baseline='out/v1337-stills/3840/11/0153.png';fs.writeFileSync(root+'/cases.json',JSON.stringify(cfg,null,2));console.log(data.v1338);
