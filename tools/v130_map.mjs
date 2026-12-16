// 按当前模型的水体距离场绘制审查底图，不能作为历史测绘图。
import fs from 'node:fs';
import {PNG} from 'pngjs';
import {waterSDF} from '../src/world/heightfield.js';
const bounds=[1180,-740,2190,1100],width=404,height=736;
const p=new PNG({width,height});
for(let y=0;y<height;y++)for(let x=0;x<width;x++){
 const wx=bounds[0]+(x+.5)/width*(bounds[2]-bounds[0]),wz=bounds[1]+(y+.5)/height*(bounds[3]-bounds[1]);
 const wet=waterSDF(wx,wz)<0,c=wet?[48,100,125]:[53,73,60],i=(y*width+x)*4;
 p.data[i]=c[0];p.data[i+1]=c[1];p.data[i+2]=c[2];p.data[i+3]=255;
}
fs.writeFileSync('out/v130/water-layout.png',PNG.sync.write(p));
fs.writeFileSync('out/v130/map-bounds.json',JSON.stringify({bounds,width,height,source:'src/world/heightfield.js waterSDF, current model only'})+'\n');
