// 海岳正楼的三层、四出轩与十字脊结构代理；不以通用矩形塔冒充校准结果。
import * as THREE from 'three';
import {Kit} from '../../arch-cn/kit.js';
import {box,extrudeXY,sweep} from '../../arch-cn/geom.js';
import {column,paintedBeam} from '../../arch-cn/parts.js';
import {woodRailing} from '../../arch-cn/joinery.js';
import {atlasRect} from '../../materials/painted.js';
import {crossPlan} from '../../world/calibration.js';

function tube(mb,path,r,n){sweep(mb,path,Array.from({length:n},(_,i)=>[r*Math.cos(i*2*Math.PI/n),r*Math.sin(i*2*Math.PI/n)]),{caps:true});}
function slab(kit,plan,y){
 const mb=kit.mb('paving'),base=y<1?0:y-.22;mb.push();mb.translate(0,base,0);mb.rotateX(-Math.PI/2);
 extrudeXY(mb,plan.map(([x,z])=>[x,-z]),[],0,y-base);mb.pop();
}
function ring(kit,plan,y,h,det,enclosed=false){
 const count=plan.length,seen=new Set();
 for(let k=0;k<count;k++){
  const a=plan[k],b=plan[(k+1)%count],dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz);
  const reach=Math.max(...plan.flat().map(Math.abs));
  const end=Math.abs(Math.abs((a[0]+b[0])/2)-reach)<1e-6||Math.abs(Math.abs((a[1]+b[1])/2)-reach)<1e-6;
  const n=count===4?3:end?3:1;
  const matrix=new THREE.Matrix4().makeRotationY(Math.atan2(dz,-dx)).setPosition((a[0]+b[0])/2,0,(a[1]+b[1])/2);
  for(let j=0;j<=n;j++){
   const x=a[0]+dx*j/n,z=a[1]+dz*j/n,key=x.toFixed(4)+','+z.toFixed(4);
   if(!seen.has(key)){column(kit,x,z,y,h,.15,{color:'red',detail:det,base:y<1});seen.add(key);}
  }
  paintedBeam(kit,-len/2,len/2,y+h-.4,y+h,0,.3,'hexi',0,{matrix});
  if(enclosed){
   const frame=kit.mb('painted');frame.push();frame.apply(matrix);
   for(let j=0;j<n*3;j++){
    const x0=-len/2+.12+(len-.24)*j/(n*3),x1=-len/2+.12+(len-.24)*(j+1)/(n*3);
    box(frame,[x0,y+.12,-.06],[x1,y+h-.45,.06],{uv:fi=>fi<=1?atlasRect('leaf',0,2):atlasRect('swatch','red',4)});
   }
   frame.pop();
  }
 }
}
function skirt(kit,outer,inner,low,high,det){
 const mb=kit.mb('tile:yellow:green'),rows=det>.7?12:6;
 for(let k=0;k<outer.length;k++){
  const j=(k+1)%outer.length;
  const point=(p,q,t)=>[p[0]+(q[0]-p[0])*t,low+(high-low)*Math.pow(t,1.45),p[1]+(q[1]-p[1])*t];
  for(let n=0;n<rows;n++){
   const t0=n/rows,t1=(n+1)/rows;
   const len=Math.hypot(outer[k][0]-outer[j][0],outer[k][1]-outer[j][1]),run=Math.hypot(outer[k][0]-inner[k][0],outer[k][1]-inner[k][1]);
   mb.quad(point(outer[k],inner[k],t0),point(outer[k],inner[k],t1),point(outer[j],inner[j],t1),point(outer[j],inner[j],t0),[[0,t0*run],[0,t1*run],[len/.3,t1*run],[len/.3,t0*run]],[0,0,n===0?1:0,0]);
  }
  // 沿檐口铺圆瓦，曲线与裙檐同高，避免使用平面贴片。
  const len=Math.hypot(outer[k][0]-outer[j][0],outer[k][1]-outer[j][1]);
  if(det>.7)for(let n=0;n<=Math.floor(len/.30);n++){
   const t=n/Math.max(1,Math.floor(len/.30));const a=outer[k].map((v,i)=>v+(outer[j][i]-v)*t),b=inner[k].map((v,i)=>v+(inner[j][i]-v)*t);
   tube(mb,Array.from({length:9},(_,i)=>point(a,b,i/8)),.055,5);
  }
 }
}
function crossRoof(kit,half,y,det){
 const mb=kit.mb('tile:yellow:green'),steps=det>.7?32:16,step=2*half/steps;
 const height=(x,z)=>y+2.3*Math.pow(1-Math.min(Math.abs(x),Math.abs(z))/half,1.35);
 for(let i=0;i<steps;i++)for(let j=0;j<steps;j++){
  const x=-half+i*step,z=-half+j*step;
  const alongZ=Math.abs(x+step/2)<Math.abs(z+step/2);const uv=(a,b)=>alongZ?[b/.3,half-Math.abs(a)]:[a/.3,half-Math.abs(b)];
  mb.quad([x,height(x,z),z],[x,height(x,z+step),z+step],[x+step,height(x+step,z+step),z+step],[x+step,height(x+step,z),z], [uv(x,z),uv(x,z+step),uv(x+step,z+step),uv(x+step,z)],[0,0,Math.max(Math.abs(x+step/2),Math.abs(z+step/2))>half-.4?1:0,0]);
 }
 // 十字正脊，两条正交脊线；交点共高，不叠两套完整屋顶。
 tube(mb,[[-half,y+2.38,0],[0,y+2.38,0],[half,y+2.38,0]],.14,6);
 tube(mb,[[0,y+2.38,-half],[0,y+2.38,0],[0,y+2.38,half]],.14,6);
 // 四面山花：独立闭合，避免顶层屋面悬空。
 const red=kit.mb('red');
 for(let q=0;q<4;q++){
  red.push();red.rotateY(q*Math.PI/2);
  for(let i=0;i<steps;i++){
   const x0=-half+i*step,x1=x0+step;
   red.quad([x0,y,half],[x1,y,half],[x1,height(x1,half),half],[x0,height(x0,half),half]);
  }red.pop();
 }
}
export function buildHaiyueTower(o={}){
 const det=o.close ? .95 : .5,kit=new Kit('海岳开襟正楼',{tileKey:'tile:yellow:green',close:!!o.close});
 const levels=[{a:3.8,b:7.7,y:.6,h:4.2},{a:3.2,b:6.5,y:6.2,h:3.6},{a:2.7,b:2.7,y:11.6,h:3}];
 for(let k=0;k<levels.length;k++){
  const l=levels[k],plan=k<2?crossPlan(l.a,l.b):[[-l.a,-l.a],[l.a,-l.a],[l.a,l.a],[-l.a,l.a]];
  slab(kit,plan,l.y);
  if(k===0){const st=kit.mb('bluestone');for(let q=0;q<4;q++){st.push();st.rotateY(q*Math.PI/2);for(let n=0;n<3;n++)box(st,[-1.2,0,l.b+n*.3],[1.2,.6-n*.2,l.b+(n+1)*.3]);st.pop();}}
  ring(kit,plan,l.y,l.h,det);
  const enclosed=k<2?crossPlan(l.a-.8,l.b-.8):plan.map(([x,z])=>[x*.82,z*.82]);ring(kit,enclosed,l.y,l.h,det,true);
  if(k===1)woodRailing(kit,[...plan,plan[0]].map(([x,z])=>[x,l.y,z]),{height:.85,detail:det,lod:o.close?'near':'far',frame:'red',lattice:'green',pattern:'wan'});
  if(k<2){
   const next=levels[k+1];const outer=crossPlan(l.a+1.0,l.b+1.0);
   // 两个裙檐使用相同拓扑；顶层方楼落在中心，内环折线仅作为被楼体遮住的屋面接合。
   const inner=crossPlan(Math.max(next.a-.2,1),Math.max(next.b-.2,next.a+.01));
   skirt(kit,outer,inner,l.y+l.h-.15,next.y-.15,det);
  }else crossRoof(kit,l.a+1.0,l.y+l.h-.15,det);
 }
 const g=kit.finalize();g.userData.kind='cross-tower';g.userData.footprint={hw:9,hd:9};
 g.userData.slots={};g.userData.height=17.2;
 if(!o.close)g.userData.closeRebuild=()=>buildHaiyueTower({close:true});
 g.userData.haiyue={levels:3,plan:'四出轩',roof:'十字脊',workingEnvelope:15.4,measured:false};
 return g;
}
