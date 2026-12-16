import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {MeshBuilder, stoneTread} from '../src/arch-cn/geom.js';
import {MeshBuilder as StoneBuilder} from '../src/sites/fuhai/geom.js';
import {revetment, stairs} from '../src/sites/fuhai/masonry.js';

function vertices(m) {
  const rows = [];
  for (let i=0; i<m.count; i++) {
    const p=m.P.array.slice(i*3,i*3+3), n=m.N.array.slice(i*3,i*3+3);
    assert([...p,...n].every(Number.isFinite) && Math.abs(Math.hypot(...n)-1)<1e-5);
    rows.push({p,n,a:m.A.array.slice(i*4,i*4+4)});
  }
  return rows;
}

const treads=[];
for(const width of [1.2,3,6,8.4]) {
  const seams=[];
  for(let row=0;row<2;row++) {
    const m=new MeshBuilder();
    stoneTread(m,width,-.16,0,0,.32,row);
    const v=vertices(m);
    for(const {p,n} of v) {
      assert(Math.abs(p[0])<=width/2+1e-6 && p[1]<=0 && p[2]<=.320001);
      if(Math.abs(n[0])>.9999) assert(p[0]*n[0]>0);
      if(Math.abs(n[1])>.9999) assert(n[1]>0);
    }
    seams.push([...new Set(v.filter(({p})=>p[2]===0 && p[1]<0 && p[1]>-.015).map(({p})=>p[0]))]);
  }
  if(width>=3) assert(seams[0].length && seams[0].every(x=>seams[1].every(y=>Math.abs(x-y)>.2)));
  treads.push({width,seams});
}
const mb=new StoneBuilder();
stairs({b:()=>mb},0,0,0,3,1,0);
const slopes=vertices(mb).filter(({p,n})=>Math.abs(p[0])>=1.5 && Math.abs(n[2])>.1 && Math.abs(n[1])>.85);
assert(slopes.length===8 && slopes.every(({n})=>n[1]>0));
const banks=[];
for(const open of [true,false]){
  const m=new StoneBuilder();
  revetment({b:()=>m},[[0,0],[6,0],[6,5],[0,5]],1.2,{open,center:[3,2.5]});
  const caps=vertices(m).filter(v=>v.a[2]===1);
  const bevel=caps.filter(({n})=>n[1]>.1 && n[1]<.99);
  assert(bevel.length>0);
  for(const {p,a} of bevel) {
    assert(caps.some(v=>(v.n[1]===0 || v.n[1]===1) &&
      a[0]===v.a[0] && p.every((x,k)=>x===v.p[k])));
  }
  banks.push({open,bevelFaces:bevel.length/4});
}
const report={treads,banks,cheekFaces:slopes.length/4};
writeFileSync('out/v137/geometry.json',JSON.stringify(report,null,2)+'\n');
console.log(report);
