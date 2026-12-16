import { noiseA, noiseC, smoothstep } from '../core/noise.js';
import { waterSDF, hillsAt } from './heightfield.js';

// 沿同一水线读两侧的收放：凸岸两翼向水中退，凹湾两翼向陆上收。
// 水道狭窄处只取局部变化，避免把对岸也当成本岸。
export function bankHabitat(x,z,nx,nz) {
  const flank = t => waterSDF(x+nz*t,z-nx*t);
  const bend = Math.max(-1,Math.min(1,(flank(-9)+flank(9)-2*flank(0))/5));
  const bluff = smoothstep(.3,4,hillsAt(x+nx*9,z+nz*9));
  const patch = noiseA.fbm2(x/44+5,z/44,2)+.35*noiseC.noise2(x/13,z/13);
  const stone = smoothstep(-.2,.65,.7*bluff-.45*bend-patch);
  const canopy = smoothstep(-.42,.35,patch+.32*bend-.18*bluff);
  return {stone,canopy};
}
