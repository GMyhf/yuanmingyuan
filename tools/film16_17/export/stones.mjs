/* Fixed geometry for shot 17. Use the repo's Fuhai close-up profile on the
   original flight anchors. Export both contracts for a triangle-exact swap. */
import { Kit } from './src/sites/fuhai/kit.js';
import { offsetPoly, splitAt, balustrade, railStairs } from './src/sites/fuhai/masonry.js';
import { nearBalustrade, nearRailStairs } from './src/sites/fuhai/closeup.js';
import { FANGHU_SHENGJING } from './src/world/layout.js';
import * as T from 'three';
import fs from 'node:fs';
const [cx,cz]=FANGHU_SHENGJING.center;
const w=(x,z)=>[cx+x,cz+z], wp=arr=>arr.map(([x,z])=>w(x,z));
const cp=[[-7,76],[7,76],[7,82],[13,82],[13,96],[7,96],[7,102],[-7,102],[-7,96],[-13,96],[-13,82],[-7,82]];
const cu=[[-6.2,82.8],[6.2,82.8],[6.2,95.2],[-6.2,95.2]];
const flights=[[-4.65,2.35],[0,3.6],[4.65,2.35]];
const ring=(p,d)=>{let rr=offsetPoly(p,d); return wp([...rr,rr[0]])};
const path=splitAt(ring(cp,-.3),[[w(0,61.8+14.2),3.4],[w(12.7,89),2.5],[w(-12.7,89),2.5],...flights.map(([x,d])=>[w(x,101.7),d/2+.4])]);
const path2=splitAt(ring(cu,-.25),[[w(0,94.95),2],[w(0,83.05),2]]);
const opt={segments:true};
const yf=2.6,yu=yf+.85;
const kit=new Kit('close17');
let seed=8729;
const old=kit.b('marble');
const high=new Kit('close17fine').b('marble');
for (const args of [[path,yf,opt],[path2,yu,{...opt,h:.85,spacing:1.3}]]) {
    balustrade(kit,...args);
    nearBalustrade(high,...args);
}
for (const args of [[...w(0,95.2),0,3,yu,yf],[...w(0,82.8),Math.PI,3,yu,yf],
                     [...w(13,89),Math.PI/2,4.2,yf,.05],[...w(-13,89),-Math.PI/2,4.2,yf,.05],
                     ...flights.map(([x,t])=>[...w(x,102),0,t,yf,.05])]) {
    const a=railStairs(kit,...args);
    const b=nearRailStairs(high,...args,{seed:seed++});
    if (Math.abs(a-b)>1e-6)throw new Error('Flight length changed');
}
for(const [id,mb] of [['simple',old],['fine',high]]) {
    const g=mb.geometry();
    g.applyMatrix4(new T.Matrix4().set(1,0,0,-900,0,0,-1,-430,0,1,0,0,0,0,0,1));
    const p=g.attributes.position.array, f=new Uint32Array(g.index.array);
    console.log(id,p.length/3,f.length/3);
    fs.writeFileSync('raw/stones-'+id+'.xyz',Buffer.from(p.buffer,p.byteOffset,p.byteLength));
    fs.writeFileSync('raw/stones-'+id+'.tri',Buffer.from(f.buffer,f.byteOffset,f.byteLength));
}
