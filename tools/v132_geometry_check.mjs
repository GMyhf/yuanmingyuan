// 在无GPU的DOM环境校验新结构有限性、尺寸与近景拓扑，不把测试渲染当成果。
import puppeteer from 'puppeteer-core';import fs from 'node:fs';
import {startServer} from './serve.mjs';
const server=await startServer(0);const b=await puppeteer.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true,args:['--disable-gpu']});
try{const p=await b.newPage();await p.goto(`http://127.0.0.1:${server.port}/package.json`);const r=await p.evaluate(async()=>{
 const map=document.createElement('script');map.type='importmap';map.textContent=JSON.stringify({imports:{three:'/node_modules/three/build/three.module.js'}});document.head.append(map);
 const THREE=await import('three');const {buildHaiyueTower}=await import('/src/sites/changchun/haiyue.js');
 const results=[];for(const close of [false,true]){const g=buildHaiyueTower({close});let triangles=0;
 g.traverse(o=>{if(!o.isMesh)return;for(const key of ['position','normal','uv'])if(![...o.geometry.attributes[key].array].every(Number.isFinite))throw Error('Nonfinite '+key);if(o.geometry.index){triangles+=o.geometry.index.count/3;for(const i of o.geometry.index.array)if(i>=o.geometry.attributes.position.count)throw Error('Bad index');}});
 const box=new THREE.Box3().setFromObject(g);if(box.max.y>19||box.min.y< -1e-6||box.max.x>10||box.min.x< -10)throw Error('Unexpected envelope '+JSON.stringify({min:box.min.toArray(),max:box.max.toArray()}));results.push({close,triangles,min:box.min.toArray(),max:box.max.toArray()});}
 if(results[1].triangles<=results[0].triangles)throw Error('Missing detailed geometry');return results;
 });fs.writeFileSync('out/v132/geometry-tests.json',JSON.stringify(r,null,2)+'\n');console.log(r);
}finally{await b.close();await server.close();}
