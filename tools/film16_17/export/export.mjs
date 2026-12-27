import { buildFanghu } from './src/sites/fuhai/fanghu.js';
import { Kit } from './src/sites/fuhai/kit.js';
import * as arch from './src/sites/fuhai/arch.js';
import { RNG } from './src/core/rng.js';
import * as T from 'three';
import fs from 'node:fs';
import path from 'node:path';
const engine = {rng:label=>new RNG(String(label)), quality:{detail:1}, params:new URLSearchParams(), registry:{fuhaiArch:arch, fuhaiFarLOD:false}, slots:{}, footprints:{addPath(){},addCircle(){},addRect(){}},add(){}};
const k = new Kit('fanghu');
const [S] = buildFanghu(engine,k);
console.log('fanghu groups',S.groups.length,'RAM MB',Math.round(process.memoryUsage().rss/1e6));
const master = new T.Matrix4().set(1,0,0,-900,0,0,-1,-430,0,1,0,0,0,0,0,1);
const scenes=[];
for (let i=0;i<S.groups.length;i++) {
 const group=S.groups[i]; group.updateMatrixWorld(true);
 group.traverse(o=>{
  if(o.isMesh)scenes.push({id:i,group:group.name,object:o.name, mat:o.material.name,geom:o.geometry,xform:master.clone().multiply(o.matrixWorld),keys:Object.keys(o.userData)});
 });
}
for(const [name,mb] of k.builders)if(!mb.empty)scenes.push({id:900,group:'masonry',object:name,mat:name,geom:mb.geometry(),xform:master.clone()});

const out=path.resolve('raw');fs.mkdirSync(out,{recursive:true});
const records=[];
const bin=fs.openSync(path.join(out,'geom.bin'),'w');
let offset=0;
function write(data) {
 const u=Buffer.from(data.buffer,data.byteOffset,data.byteLength);
 const start=offset; offset+=u.byteLength; fs.writeSync(bin,u);return start;
}
for (const {geom:g,xform:mx,id,group,object,mat} of scenes){
 const key=object.split(':').slice(1).join(':')||object;
 g.applyMatrix4(mx);
 const a=g.attributes;
 const faces=new Uint32Array(g.index.array);
 const tag={id,group,key,mat,n:a.position.count,F:faces.length/3,
    xyz:write(a.position.array),index:write(faces)};
 if(key.startsWith('tile:')) {
   const edge = new Uint8Array(tag.F);
   for(let p=0;p<edge.length;p++)edge[p]=a.aux.getZ(faces[3*p])>.5;
   tag.edge=write(edge);
 }
 if(key.startsWith('painted'))tag.uv=write(a.uv.array);
 if(mx.determinant()<0)throw Error('left handed');
 records.push(tag);
}
fs.closeSync(bin);
fs.writeFileSync(path.join(out,'map.json'),JSON.stringify(records));
console.log('geometry',offset,records.length);
fs.writeFileSync('sites.json',JSON.stringify(engine.slots));
