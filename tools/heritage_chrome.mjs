import puppeteer from 'puppeteer-core';
import {CHROME} from './browser.mjs';
import fs from 'node:fs';
import crypto from 'node:crypto';
const root='out/heritage/';
const load=n=>fs.existsSync(root+n+'.json')?JSON.parse(fs.readFileSync(root+n+'.json')):[];
const rows=load('chrome'),seen=new Set([...load('commons'),...load('extra'),...rows].map(r=>r.title));
const browser=await puppeteer.launch({executablePath:CHROME,headless:true,args:['--proxy-server=http://127.0.0.1:7897']});
try {
 const p=await browser.newPage();
 await p.setRequestInterception(true);
 p.on('request',r=>r.resourceType()==='document'?r.continue():r.abort());
 const jobs=new Map();
 for(let i=1;i<=20;i++){
  const title='圆明园铜版画册-'+i+'.jpg';
  if(seen.has(title)||[3,8,11,12,17,20].includes(i))continue;
  const k=crypto.createHash('md5').update(title).digest('hex');
  jobs.set(title,{title,page:'https://commons.wikimedia.org/wiki/File:'+encodeURIComponent(title),group:'Xiyang_Lou_in_art',file:'w'+k.slice(0,14)+'.jpg',url:'https://upload.wikimedia.org/wikipedia/commons/'+k[0]+'/'+k.slice(0,2)+'/'+encodeURIComponent(title)});
 }
 if(!process.argv.includes('--plates'))for(const group of 'Maps_of_the_Old_Summer_Palace Dashuifa_and_Yuanyingguan Haiyantang Forty_Scenes_of_the_Yuanmingyuan Old_Summer_Palace_bronze_heads Xiyang_Lou_in_art Xiyang_Lou Lakes_in_Old_Summer_Palace Xieqiqu Fangwaiguan Huanghuazhen Yangquelong Xianfashan History_of_the_Xiyang_Lou'.split(' ')){
  try{
   const res=await p.goto('https://commons.wikimedia.org/wiki/Category:'+group,{waitUntil:'domcontentloaded',timeout:12000});
   const links=await p.$$eval('.gallerybox a.mw-file-description',aa=>aa.map(a=>a.href));
   console.log(res.status(),group,links.length);
   for(const page of links){
    const title=decodeURIComponent(page.split('/wiki/File:')[1]||'');
    if(!/\.(jpe?g|png)$/i.test(title)||seen.has(title)||/Man_eating|selfie/i.test(title))continue;
    const k=crypto.createHash('md5').update(title).digest('hex');
    const url='https://upload.wikimedia.org/wikipedia/commons/'+k[0]+'/'+k.slice(0,2)+'/'+encodeURIComponent(title);
    jobs.set(title,{title,page,group,url,file:'w'+k.slice(0,14)+title.slice(title.lastIndexOf('.')).toLowerCase()});
   }
  }catch(e){console.log(e.message.slice(0,80))}
 }
 const todo=[...jobs.values()];console.log('pending',todo.length);
 let paused=false;
 async function worker(){
  const tab=await browser.newPage();
  while(todo.length&&!paused){
   const r=todo.shift();
   try{
    const res=await tab.goto(r.url,{waitUntil:'load',timeout:18000});
    if(res.status()===429){console.log('rate limited');paused=true;break}
    if(!res.ok()){console.log('http',res.status(),r.title);continue}
    const [width,height]=await tab.evaluate(()=>[document.images[0]?.naturalWidth,document.images[0]?.naturalHeight]);
    if(!width||Math.min(width,height)<450)continue;
    const buf=await res.buffer();
    fs.writeFileSync(root+r.file,buf);
    rows.push({...r,width,height,sha256:crypto.createHash('sha256').update(buf).digest('hex')});
    fs.writeFileSync(root+'chrome.json',JSON.stringify(rows,null,2));console.log('ok',rows.length,r.title);
   }catch(e){console.log(e.message.slice(0,80))}
  }
 }
 await Promise.allSettled([worker(),worker()]);
}finally{await browser.close()}
