import { noiseB } from '../core/noise.js';
import * as THREE from 'three';
import { Kit } from './kit.js';
import { box } from './geom.js';
import { buildPavingPath } from './bridge.js';
import { heightAt, waterSDF } from '../world/heightfield.js';

// 由实际桥头向外铺设。前两米做实心石台，逐皮接回坡地，余段沿地形铺砖。
export function approach(engine, groups, name, start, deck, width, route, style = 'pebble') {
  const [x,z] = start;
  const dx = route[0][0]-x, dz = route[0][1]-z, len = Math.hypot(dx,dz);
  const ux = dx/len, uz = dz/len;
  const reach = Math.min(2.2,len*.75);
  const end = [x+ux*reach,z+uz*reach];
  const lift = .055, target = heightAt(...end)+lift;
  const n = Math.max(3,Math.ceil(Math.abs(deck-target)/.14)+1);
  const kit = new Kit(name,{}), stone = kit.mb('bluestone');
  stone.push();
  stone.apply(new THREE.Matrix4().makeRotationY(Math.atan2(-uz,ux)).setPosition(x,0,z));
  for(let i=0;i<n;i++){
    const y = deck+(target-deck)*i/(n-1);
    const half = width/2+.13*(1-i/(n-1));
    box(stone,[i*reach/n,-.35,-half],[(i+1)*reach/n-.004,y,half],{aux:[.16,.65,.24,5.12]});
  }
  stone.pop();
  groups.push(kit.finalize());
  // 转角前后各退一段，避免牙子石在直角处挤到一起。
  const points = [end];
  for (let i=0;i<route.length-1;i++){
    const corner=route[i];
    for (const adjacent of [route[i-1] || end,route[i+1]]) {
      const dx=adjacent[0]-corner[0], dz=adjacent[1]-corner[1];
      const t=Math.min(.27,1.6/Math.hypot(dx,dz));
      points.push([corner[0]+dx*t,corner[1]+dz*t]);
    }
  }
  points.push(route.at(-1));
  const wear = (x,z,off) => .32+.18*noiseB.noise2(x/2,z/2)+.14*Math.abs(off)/width;
  groups.push(buildPavingPath(points,{style,width,heightAt,lift,step:.45,curb:true,name,wear}));
  engine.footprints.addPath([start,...points],width/2+.25,'path');
  (engine.registry.approaches ||= []).push({name,start,deck,width,points,step:Math.abs(deck-target)/(n-1)});
}

// 验证桥面全宽，而不只检查中心点。
export function dryEnd(x,z,ux,uz,width){
  return [-.5,0,.5].every(k=>waterSDF(x-uz*width*k,z+ux*width*k)>.6);
}
