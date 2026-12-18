// Spatial design fields from the frozen heightfield and actual hardscape clearance.
import fs from 'node:fs';
import {heightAt,waterSDF} from '../out/v1335-export/source-17807e4/src/world/heightfield.js';
import {trailOffset,trailOK} from '../out/v1335-export/source-17807e4/src/terrain/masks.js';
const root='out/v1347/assets';fs.mkdirSync(root,{recursive:true});
if(fs.existsSync(root+'/field.bin'))throw Error('Frozen field exists');
const occ=JSON.parse(fs.readFileSync('out/v1337/occupancy/map.json')),buf=fs.readFileSync('out/v1337/occupancy/clearance.bin');
function clearance(x,z){const i=Math.floor((x-occ.box[0])/occ.cell),j=Math.floor((z-occ.box[1])/occ.cell);return i<0||j<0||i>=occ.width||j>=occ.height?0:buf.readFloatLE((j*occ.width+i)*4);}
const box=[1460,-320,1950,195],w=491,h=516,field=new Float32Array(w*h*4);
for(let j=0;j<h;j++)for(let i=0;i<w;i++){
 const x=box[0]+i,z=box[1]+j,d=waterSDF(x,z),off=(j*w+i)*4;
 field[off]=d;field[off+1]=clearance(x,z);field[off+2]=trailOK(x,z)?Math.abs(d-trailOffset(x,z)):100;field[off+3]=heightAt(x,z);
}
fs.writeFileSync(root+'/field.bin',Buffer.from(field.buffer));
fs.writeFileSync(root+'/field.json',JSON.stringify({box,width:w,height:h,cell:1,channels:['water_signed_distance','hardscape_clearance','trail_clearance','source_height'],source:'frozen17807e43 heightfield and V13.37 actual-geometry hardscape raster'},null,2));
let seed=1347;const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};let plants=[];
for(let x=1470;x<1940;x+=2.4)for(let z=-310;z<185;z+=2.4){
 const px=x+(rand()-.5)*1.8,pz=z+(rand()-.5)*1.8,d=waterSDF(px,pz),c=clearance(px,pz);
 // Low, broken groundcover islands: open wet edge and paths remain exposed.
 const patch=.5+.5*Math.sin(px*.115+Math.sin(pz*.07)*1.8)*Math.cos(pz*.13);
 if(d<2.4||d>15||c<4||patch<.60||rand()>.60||trailOK(px,pz)&&Math.abs(d-trailOffset(px,pz))<3.5)continue;
 plants.push({position:[px,heightAt(px,pz),pz],height:.32+rand()*.45,kind:rand()<.55?'shrub_a':'shrub_b',angle:rand()*Math.PI*2});
}
fs.writeFileSync(root+'/low-cover.json',JSON.stringify(plants));
const cfg=JSON.parse(fs.readFileSync('out/v1345/assets/b-cases.json'));cfg.enhancement='v1347_bank';cfg.baseline='out/v1345-stills/3840/11/0153.png';cfg.note='Single static B153/scene150, V13.45 trees fixed; scoped landward terrain and groundcover trial; no historic planting claim.';fs.writeFileSync(root+'/b-cases.json',JSON.stringify(cfg,null,2));console.log('V1347_FIELD',w,h,'low cover candidates',plants.length);
