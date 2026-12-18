// Deterministic grove candidates around existing roots, using the frozen layout heightfield.
import fs from 'node:fs';
import {heightAt,waterSDF,padSD} from '../out/v1335-export/source-17807e4/src/world/heightfield.js';
import {trailOffset,trailOK} from '../out/v1335-export/source-17807e4/src/terrain/masks.js';
const root=process.argv[2]||'out/v1337/assets-v2';if(fs.existsSync(root+'/landscape.json'))throw Error('Immutable assets already exist');fs.mkdirSync(root,{recursive:true});
const m=JSON.parse(fs.readFileSync('out/cycles/11.json')),b=fs.readFileSync('out/cycles/11.bin');const roots=new Map();
for(const [v,f,ins,name] of m.meshes){if(!name.startsWith('bark')&&!name.startsWith('foliage'))continue;let ymax=-Infinity;for(let i=0;i<v[1]/6;i++)ymax=Math.max(ymax,b.readFloatLE(v[0]+(i*6+1)*4));for(let j=0;j<ins[1]/19;j++){const o=ins[0]+j*76,p=[12,13,14].map(k=>b.readFloatLE(o+k*4));roots.set(p.map(x=>x.toFixed(3)).join(','),{p,name,height:ymax*b.readFloatLE(o+5*4)});}}
let seed=1337;const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};const grid=new Map();const key=(x,z)=>`${Math.floor(x/5)},${Math.floor(z/5)}`;const put=(x,z)=>{const k=key(x,z);if(!grid.has(k))grid.set(k,[]);grid.get(k).push([x,z]);};for(const {p} of roots.values())put(p[0],p[2]);
const free=(x,z)=>{const gx=Math.floor(x/5),gz=Math.floor(z/5);for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)for(const p of grid.get(`${gx+i},${gz+j}`)||[])if(Math.hypot(x-p[0],z-p[1])<3.8)return false;return true;};
const occ=JSON.parse(fs.readFileSync('out/v1337/occupancy/map.json'));const clear=fs.readFileSync('out/v1337/occupancy/clearance.bin');const clearance=(x,z)=>{const i=Math.floor((x-occ.box[0])/occ.cell),j=Math.floor((z-occ.box[1])/occ.cell);return i<0||j<0||i>=occ.width||j>=occ.height?0:clear.readFloatLE((j*occ.width+i)*4);};const info=Object.fromEntries(JSON.parse(fs.readFileSync('out/v1331/assets/vegetation.json')).map(p=>[p.name,p]));const radius=(name,h)=>{const p=info[name];return Math.hypot(Math.max(Math.abs(p.min[0]),Math.abs(p.max[0])),Math.max(Math.abs(p.min[1]),Math.abs(p.max[1])))/(p.max[2]-p.min[2])*h;};
const trees=[],shrubs=[];let eligible=0;
for(const {p:[x,y,z],name,height} of roots.values()){
 if(x<600||x>2250||z< -740||z>520||height<2||height>30)continue;
 const patch=(1+Math.sin(x*.014+Math.sin(z*.019))*Math.sin(z*.012+Math.cos(x*.016)))/2;if(patch<.57||random()>.36)continue;eligible++;
 for(let k=0;k<2;k++){
  const ang=random()*Math.PI*2,rad=7+random()*8,px=x+Math.cos(ang)*rad,pz=z+Math.sin(ang)*rad;const kind=random()<.72?'broad_mid':`conifer_far_${['a','b','c'][Math.floor(random()*3)]}`;const h=8+random()*5.5,canopy=radius(kind,h),s=waterSDF(px,pz);
  if(s<canopy+6||clearance(px,pz)<canopy+2||!free(px,pz)||trailOK(px,pz)&&Math.abs(s-trailOffset(px,pz))<canopy+2)continue;
  const py=y+heightAt(px,pz)-heightAt(x,z);trees.push({position:[px,py,pz],height:h,kind,angle:random()*Math.PI*2,canopy_radius_bound:canopy});put(px,pz);
  for(let q=0;q<2;q++){const a=random()*Math.PI*2,r=2.5+random()*4,sx=px+r*Math.cos(a),sz=pz+r*Math.sin(a);if(waterSDF(sx,sz)<3||clearance(sx,sz)<4||trailOK(sx,sz)&&Math.abs(waterSDF(sx,sz)-trailOffset(sx,sz))<3)continue;shrubs.push({position:[sx,py+heightAt(sx,sz)-heightAt(px,pz),sz],height:.8+random()*1.3,kind:q%2?'shrub_a':'shrub_b',angle:random()*Math.PI*2});}
 }
 if(trees.length>=1800)break;
}
const data={seed:1337,existing_roots:roots.size,eligible_cluster_roots:eligible,trees,shrubs,rules:'Existing roots unchanged. Coherent grove patches; actual geometry/court occupancy and water/path buffers use canopy radius. Runtime root ray check must hit actual ground. Conceptual landscape study, not historical planting reconstruction.'};fs.writeFileSync(root+'/landscape.json',JSON.stringify(data));console.log('GROVE_CANDIDATES',trees.length,shrubs.length);
