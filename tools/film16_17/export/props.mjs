import * as T from 'three';
import { stoneLantern,palaceLantern } from './src/props/lantern.js';
import { crane,deer } from './src/props/bronze.js';
import { buildPine } from './src/vegetation/pine.js';
import { buildJuniper } from './src/vegetation/juniper.js';
import { buildTree } from './src/vegetation/trees.js';
import { buildWillow } from './src/vegetation/willow.js';
import fs from 'node:fs';
const file=fs.openSync('raw/garden.bin','w'),desc=[];let offset=0;
const master=new T.Matrix4().makeRotationX(Math.PI/2);
function write(data) {
 const u=Buffer.from(data.buffer,data.byteOffset,data.byteLength);
 const start=offset; offset+=u.byteLength; fs.writeSync(file,u);return start;
}
function bake(name,k,g,H=1){
 if(!g || !g.attributes.position?.count)return;
 g.applyMatrix4(master);
 const a=g.attributes;
 const faces=g.index?new Uint32Array(g.index.array):Uint32Array.from({length:a.position.count},(_,i)=>i);
 const tag={name,k,H,n:a.position.count,F:faces.length/3,xyz:write(new Float32Array(a.position.array)),index:write(faces)};
 if(k==='card')tag.uv=write(new Float32Array(a.uv.array));
 desc.push(tag);
}
for (const [n,fn] of Object.entries({stone:stoneLantern,lantern:palaceLantern,crane,deer})) {
 const parts=await fn(n==='deer'?1:0);
 for(const {key,geo} of parts)bake(n,key,geo);
 console.log(n,parts.map(a=>a.key));
}
for (const [n,fn] of Object.entries({
 pine:(i)=>buildPine('dusk-cloud-'+i,['old','tiered','leaning','old'][i]),
 willow:i=>buildWillow('dusk-water-'+i),
 cypress:i=>buildJuniper('dusk-upright-'+i),
 locust:i=>buildTree('huai','dusk-garden-'+i),
 peach:i=>buildTree('peach','dusk-yard-'+i)
}))for(let i=0;i<(n==='peach'?2:4);i++){
 const t=fn(i);
 if(!i)console.log(n,t.H,t.lods.map(l=>l.tris));
 const l=t.lods[0];
 for(const key of ['bark','card','blob'])bake(n+i,key,l[key],t.H);
}
fs.closeSync(file);fs.writeFileSync('raw/garden.json',JSON.stringify(desc));console.log('bytes',offset);
