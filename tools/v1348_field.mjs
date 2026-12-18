import fs from 'node:fs';
import {waterSDFExact} from '../out/v1335-export/source-17807e4/src/world/heightfield.js';
const root='out/v1348/assets',box=[1820,-270,1925,-150],cell=.25,w=421,h=481,a=new Float32Array(w*h);
if(fs.existsSync(root+'/distance.bin'))throw Error('Frozen field exists');
for(let j=0;j<h;j++)for(let i=0;i<w;i++)a[j*w+i]=waterSDFExact(box[0]+i*cell,box[1]+j*cell);
fs.writeFileSync(root+'/distance.bin',Buffer.from(a.buffer));fs.writeFileSync(root+'/distance.json',JSON.stringify({box,cell,width:w,height:h,source:'frozen source waterSDFExact, bypass2m cache'},null,2));
console.log('EXACT_DISTANCE_READY',w*h);
