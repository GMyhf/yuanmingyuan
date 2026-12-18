// CPU-only, isolated hero rebuild from the frozen layout source. No WebGL renderer.
import fs from 'node:fs';import puppeteer from 'puppeteer-core';
import {CHROME} from './browser.mjs';import {startServer} from './serve.mjs';
const root=process.argv[2]||'out/v1336/assets';if(fs.existsSync(root+'/hero.json'))throw Error('Immutable assets already exist');fs.mkdirSync(root,{recursive:true});
const baseline='out/v1335-export/source-17807e4';const manifest=JSON.parse(fs.readFileSync('out/cycles/11.json'));const binary=fs.readFileSync('out/cycles/11.bin');const trees=new Map();
for(const [v,idx,ins,name] of manifest.meshes){if(!name.startsWith('bark'))continue;for(let j=0;j<ins[1]/19;j++){const o=ins[0]+j*76;const p=[12,13,14].map(k=>binary.readFloatLE(o+4*k));if(p[0]>1649&&p[0]<1731&&p[2]>-24&&p[2]<23)trees.set(p.map(x=>x.toFixed(3)).join(','),p);}}
const server=await startServer(0);const browser=await puppeteer.launch({executablePath:CHROME,headless:true,protocolTimeout:900000,args:['--disable-gpu','--js-flags=--max-old-space-size=8192']});
let file=fs.openSync(root+'/hero.bin','wx');
try{
 const page=await browser.newPage();await page.setRequestInterception(true);page.on('request',req=>{const p=new URL(req.url()).pathname;if(p.startsWith('/src/'))req.respond({status:200,contentType:'application/javascript',body:fs.readFileSync(baseline+p,'utf8')});else req.continue();});
 await page.goto(`http://127.0.0.1:${server.port}/package.json`);await page.exposeFunction('saveChunk',s=>fs.writeFileSync(file,Buffer.from(s,'base64')));
 const result=await page.evaluate(async(treeRoots)=>{
  const im=document.createElement('script');im.type='importmap';im.textContent=JSON.stringify({imports:{three:'/node_modules/three/build/three.module.js'}});document.head.append(im);
  const THREE=await import('three');const ARCH=await import('/src/arch-cn/index.js');const {box}=await import('/src/arch-cn/geom.js');const {CSite}=await import('/src/sites/changchun/site.js');const {buildChangchun}=await import('/src/sites/changchun/changchun.js');const {Footprints}=await import('/src/core/footprints.js');const {RNG}=await import('/src/core/rng.js');
  const engine={params:new URLSearchParams(),quality:{detail:1},registry:{},slots:{},footprints:new Footprints(),rng:s=>new RNG(s),add:()=>{},scene:new THREE.Scene()};const out={groups:[],kit:new ARCH.Kit('capture-ground'),stats:{buildings:0,slots:0,bridges:0}};
  let hero=null,court=null,site=null;const place=CSite.prototype._place,courtFn=CSite.prototype.court;
  CSite.prototype._place=function(g,x,z,face,o={}){const obj=place.call(this,g,x,z,face,o);if(o.name==='含经堂'){if(hero)throw Error('Hero duplicated');hero=obj;site=this;}return obj;};
  CSite.prototype.court=function(x0,z0,x1,z1,mat='paving',o={}){if(this.name==='含经堂'&&x0===-43&&z0===54&&x1===43&&z1===104.5){const original=this.kit;this.kit=new ARCH.Kit('hero-original-court');courtFn.call(this,x0,z0,x1,z1,mat,o);court=this.kit.finalize();this.kit=original;}else courtFn.call(this,x0,z0,x1,z1,mat,o);};
  buildChangchun(engine,out);if(!hero||!court||!hero.userData.closeRebuild)throw Error('Missing hero capture');
  const detailed=hero.userData.closeRebuild();detailed.position.copy(hero.position);detailed.quaternion.copy(hero.quaternion);detailed.scale.copy(hero.scale);detailed.name='V1336 Hanjingtang detail';
  // Preserve the V13.35 material definitions, rather than swapping to close-up shaders.
  detailed.traverse(o=>{if(o.isMesh&&o.userData.matKey)o.material=ARCH.materialFor(o.userData.matKey.replace(/~c$/,''));});
  // Keep the existing roof shell/ornament envelope exactly; upgrade the frame beneath it.
  const roofParts=[];hero.traverse(o=>{if(o.isMesh&&o.userData.matKey?.startsWith('tile:'))roofParts.push(o);});
  for(const o of [...detailed.children])if(o.isMesh&&o.userData.matKey?.startsWith('tile:'))detailed.remove(o);
  for(const o of roofParts){const copy=o.clone();copy.geometry=o.geometry.clone();detailed.add(copy);}
  const kit=new ARCH.Kit('V1336 front court');const cx=site.cx,cz=site.cz;const h=site.y0+.1;const x0=cx-43,x1=cx+43,z0=cz+54,z1=cz+104.5;
  const pits=treeRoots.filter(p=>Math.abs(p[1]-h)<.8).map(p=>({center:p,rect:[p[0]-1.25,p[2]-1.25,p[0]+1.25,p[2]+1.25]}));
  const drains=[[x0+.65,z0,x0+.95,z1],[x1-.95,z0,x1-.65,z1]];const cuts=[...pits.map(p=>p.rect),...drains];
  function subtract(a,b){const l=Math.max(a[0],b[0]),r=Math.min(a[2],b[2]),t=Math.max(a[1],b[1]),d=Math.min(a[3],b[3]);if(l>=r||t>=d)return[a];const q=[];if(a[0]<l)q.push([a[0],a[1],l,a[3]]);if(r<a[2])q.push([r,a[1],a[2],a[3]]);if(a[1]<t)q.push([l,a[1],r,t]);if(d<a[3])q.push([l,d,r,a[3]]);return q;}
  const surface=x=>h-.08*Math.abs(x-cx)/43;
  const gap=.018;let slabs=0;
  for(let z=z0;z<z1-.01;z+=1.2)for(let x=x0;x<x1-.01;x+=2){let rects=[[x+gap/2,z+gap/2,Math.min(x+2,x1)-gap/2,Math.min(z+1.2,z1)-gap/2]];for(const c of cuts)rects=rects.flatMap(a=>subtract(a,c));for(const [a,b,c,d] of rects){if(c-a<.015||d-b<.015)continue;const mb=kit.mb('paving'),ya=surface(a),yc=surface(c),base=Math.min(ya,yc)-.09;
   mb.quad([a,ya,d],[c,yc,d],[c,yc,b],[a,ya,b],[[a,d],[c,d],[c,b],[a,b]],[.15,.25,0,0]);
   mb.quad([a,base,d],[c,base,d],[c,yc,d],[a,ya,d]);mb.quad([c,base,b],[a,base,b],[a,ya,b],[c,yc,b]);mb.quad([a,base,b],[a,base,d],[a,ya,d],[a,ya,b]);mb.quad([c,base,d],[c,base,b],[c,yc,b],[c,yc,d]);slabs++;
  }}
  // Shallow open channels; no unverified underground hydraulic system is invented.
  for(const [a,b,c,d] of drains){const y=surface((a+c)/2);box(kit.mb('bluestone'),[a,y-.10,b],[c,y-.065,d],{faces:{bottom:false}});for(let z=b;z<d;z+=1.2)box(kit.mb('bluestone'),[a,y-.065,z+.51],[c,y-.025,Math.min(d,z+.61)],{faces:{bottom:false}});}
  for(const pit of pits){const [a,b,c,d]=pit.rect;const y=surface(pit.center[0]);for(const q of [[a-.16,b-.16,a,d+.16],[c,b-.16,c+.16,d+.16],[a,b-.16,c,b],[a,d,c,d+.16]])box(kit.mb('bluestone'),[q[0],y-.06,q[1]],[q[2],y+.10,q[3]],{faces:{bottom:false}});}
  const newCourt=kit.finalize();
  for(const pit of pits){const [a,b,c,d]=pit.rect,[x,y,z]=pit.center;const mb=new ARCH.MeshBuilder();const rim=surface(x)+.025;const corners=[[a,rim,b],[a,rim,d],[c,rim,d],[c,rim,b]];for(let i=0;i<4;i++)mb.tri(corners[i],corners[(i+1)%4],[x,y-.002,z]);const mat=new THREE.MeshStandardMaterial({color:0x3c3020,roughness:1});mat.name='V1336-soil';const soil=new THREE.Mesh(mb.geometry(),mat);soil.name='bounded tree soil';newCourt.add(soil);}

  const oldBox=new THREE.Box3().setFromObject(hero),newBox=new THREE.Box3().setFromObject(detailed);
  const audit={source:'17807e43 isolated source, same as V13.35',hero_position:hero.position.toArray(),footprint_before:hero.userData.footprint,footprint_after:detailed.userData.footprint,eave_before:hero.userData.eaveY,eave_after:detailed.userData.eaveY,ridge_before:hero.userData.ridgeY,ridge_after:detailed.userData.ridgeY,bounds_before:[oldBox.min.toArray(),oldBox.max.toArray()],bounds_after:[newBox.min.toArray(),newBox.max.toArray()],triangles_before:hero.userData.triangles,triangles_after:(()=>{let n=0;detailed.traverse(o=>{if(o.isMesh)n+=(o.geometry.index?.count||o.geometry.attributes.position.count)/3;});return n;})(),court:{bounds:[x0,z0,x1,z1],original_top:h,max_crossfall:.08,paver_gap:gap,slabs,tree_pits:pits,drains},roof_shell_preserved:true,scope:'Only main hall and original front-court slab; no camera, other building, tree-root or material-palette changes.'};
  const meshes=[],attributes={};let offset=0;const bytes=new Uint8Array(1024*1024);let used=0;
  async function flush(){await window.saveChunk(bytes.subarray(0,used).toBase64());used=0;}
  async function pack(a){const v=new Uint8Array(a.buffer,a.byteOffset,a.byteLength),start=offset;for(let p=0;p<v.length;){const n=Math.min(v.length-p,bytes.length-used);bytes.set(v.subarray(p,p+n),used);p+=n;used+=n;if(used===bytes.length)await flush();}offset+=v.length;return[start,a.length];}
  for(const [role,g] of [['old_hall',hero],['old_court',court],['new_hall',detailed],['new_court',newCourt]]){
   g.updateMatrixWorld(true);const objects=[];g.traverseVisible(o=>{if(o.isMesh)objects.push(o);});
   for(const o of objects){const geo=o.geometry,mat=o.material,n=geo.attributes.position.count,V=new Float32Array(n*6),N=new Float32Array(n*3),P=new THREE.Vector3(),Q=new THREE.Vector3(),C=new THREE.Color();const nm=new THREE.Matrix3().getNormalMatrix(o.matrixWorld);
    for(let i=0;i<n;i++){P.fromBufferAttribute(geo.attributes.position,i).applyMatrix4(o.matrixWorld).toArray(V,i*6);Q.fromBufferAttribute(geo.attributes.normal,i).applyMatrix3(nm).normalize().toArray(N,i*3);C.setRGB(1,1,1);if(geo.attributes.color&&mat.vertexColors)C.fromBufferAttribute(geo.attributes.color,i);if(mat.color)C.multiply(mat.color);C.toArray(V,i*6+3);}
    const I=geo.index?new Uint32Array(geo.index.array):Uint32Array.from({length:n},(_,i)=>i);const identity=new Float32Array([...new THREE.Matrix4().elements,1,1,1]);const row=[await pack(V),await pack(I),await pack(identity),mat.name||'',mat.userData.cgUniforms?.uRC?.value?.toArray()];meshes.push(row);
    const a={name:row[3],role,object_name:o.name,roughness:mat.roughness,metalness:mat.metalness,uniforms:{},normals:{spec:await pack(N),width:3}};
    for(const k of ['aux','uv'])if(geo.attributes[k]){const attr=geo.attributes[k],flat=new Float32Array(n*attr.itemSize);for(let i=0;i<n;i++)for(let j=0;j<attr.itemSize;j++)flat[i*attr.itemSize+j]=attr.getComponent(i,j);a[k]={spec:await pack(flat),width:attr.itemSize};}
    for(const [k,u] of Object.entries(mat.userData.cgUniforms||{})){const v=u.value;if(typeof v==='number')a.uniforms[k]=v;else if(v?.isVector2||v?.isVector3||v?.isVector4||v?.isColor)a.uniforms[k]=v.toArray();}
    attributes[row[0][0]]=a;
   }
  }
  if(used)await flush();return{meshes,attributes,audit};
 },[...trees.values()]);
 fs.closeSync(file);file=null;fs.writeFileSync(root+'/hero.json',JSON.stringify(result));fs.writeFileSync(root+'/audit.json',JSON.stringify(result.audit,null,2));console.log(JSON.stringify(result.audit,null,2));
}finally{if(file!==null)fs.closeSync(file);await browser.close();await server.close();}
