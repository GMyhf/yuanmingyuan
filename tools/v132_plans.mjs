// 自制工作模型平面与关系图；原始论文图像不进入交付包。
import fs from 'node:fs';
import {HAIYUE,ZHENGJUE,crossPlan} from '../src/world/calibration.js';
const root='out/v132';
const start=(vb,title)=>`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}" width="1200" height="${1200*Number(vb.split(' ')[3])/Number(vb.split(' ')[2])}" role="img" aria-label="${title}"><style>text{font-family:system-ui,sans-serif;fill:#e9eee8} .axis{stroke:#afc5cd;stroke-width:.15;stroke-dasharray:1 1}</style>`;
let s=start('-53 -53 146 110','海岳开襟工作平面：非原址实测图')+'<rect x="-53" y="-53" width="146" height="110" fill="#192429"/>';
s+='<text x="-49" y="-47" font-size="3.4">海岳开襟 · V13.2 工作平面</text><text x="-49" y="-42" font-size="1.9">形制据转引记载；尺度跨期参考；亭廊位置为推测方案</text>';
s+=`<circle r="${HAIYUE.lowerRadius}" fill="#566664" stroke="#a3bfce" stroke-width=".35"/><circle r="${HAIYUE.upperRadius}" fill="#75817a" stroke="#a3bfce" stroke-width=".35"/>`;
s+='<path class="axis" d="M-44,0 H44 M0,-40 V40"/><text x="1" y="-39" font-size="2">北 ↑</text>';
s+=`<polygon points="${crossPlan(3.8,7.7).map(p=>p.join(',')).join(' ')}" fill="#d3a261" stroke="#ffe5b0" stroke-width=".3"/>`;
s+='<text x="-5" y="1" font-size="1.5">四出轩正楼</text>';
// 与当前生成器的开间递减一致：3.8 + 2×3.52 = 10.84m；非原址精测。
for(const sz of [-1,1])s+=`<rect x="-5.42" y="${sz*HAIYUE.annexZ-3.8}" width="10.84" height="7.6" fill="#d3a261" stroke="#ffe5b0" stroke-width=".2"/><text x="-4" y="${sz*HAIYUE.annexZ+.5}" font-size="1.5">三间穿堂</text>`;
for(const sx of [-1,1])for(const sz of [-1,1]){
 const pts=Array.from({length:10},(_,i)=>{const a=HAIYUE.corridorStart+(HAIYUE.corridorEnd-HAIYUE.corridorStart)*i/9;return [sx*28*Math.sin(a),sz*28*Math.cos(a)];});
 s+=`<polyline points="${pts.map(p=>p.join(',')).join(' ')}" fill="none" stroke="#c1a5bd" stroke-width="2.2"/>`;
 for(const [x,z] of pts)s+=`<circle cx="${x}" cy="${z}" r=".22" fill="#fff"/>`;
 const x=sx*28*Math.sin(HAIYUE.pavilionAngle),z=sz*28*Math.cos(HAIYUE.pavilionAngle);
 s+=`<rect x="${x-1.9}" y="${z-1.9}" width="3.8" height="3.8" fill="#d3a261" stroke="#c1a5bd" stroke-width=".5"/>`;
}
for(const [x,z,rot] of [[0,36,0],[0,-36,0],[36,0,90],[-36,0,90]])s+=`<rect x="-5.1" y="-1" width="10.2" height="2" fill="#d3a261" transform="translate(${x},${z}) rotate(${rot})"/>`;
s+='<text x="-49" y="45" font-size="2">下台D78m；上台D62.6m：工作尺度，非1790实测</text><path d="M-45 50 h10" stroke="white" stroke-width=".5"/><text x="-45" y="54" font-size="1.7">10m（模型单位）</text>';
const lines=['证据分层','金色：记载所列建筑类型','蓝线：台地尺度参考','紫色：亭廊位置推测','主楼：三层、四出轩','南北配殿：各三间','重檐方亭：四座','弧廊：四段，各九间','牌楼：四座，各三间','未加入缺乏乾隆文字支持','的咸丰东西配殿方案。','柱高、台阶及装饰待校测。'];
lines.forEach((t,i)=>s+=`<text x="46" y="${-30+i*5}" font-size="${i?2:2.8}">${t}</text>`);s+='</svg>';fs.writeFileSync(root+'/haiyue-plan.svg',s);
let t=start('1160 680 460 560','正觉寺与园墙关系：模型约束调整，非测绘位移');
t+='<rect x="1160" y="680" width="460" height="560" fill="#192429"/><rect x="1200" y="680" width="420" height="370" fill="#334a3d"/>';
t+='<text x="1172" y="704" font-size="13">正觉寺与园墙 · 相对关系校准</text><text x="1172" y="725" font-size="8">保留近似园界；纠正寺在园内的旧模型关系</text>';
t+='<path d="M1200 750V1050H1600" fill="none" stroke="#afc5cd" stroke-width="3"/><text x="1430" y="1028" font-size="11">园内（北侧）</text><text x="1430" y="1080" font-size="11">园外（南侧）</text>';
t+='<rect x="1282" y="732" width="80" height="110" fill="none" stroke="#dc8c7f" stroke-width="2" stroke-dasharray="5 3"/><text x="1368" y="792" font-size="9">旧模型位置</text>';
t+='<path d="M1322 852V1030 l-6 -10 m6 10 l6 -10" fill="none" stroke="#dc8c7f" stroke-width="2"/><text x="1335" y="912" font-size="8">模型坐标修正</text><text x="1335" y="928" font-size="8">不等于实测迁移量</text>';
t+=`<rect x="1282" y="${ZHENGJUE.northWallZ}" width="80" height="110" fill="#6a6452" stroke="#dfbc77" stroke-width="2"/>`;
for(const dx of ZHENGJUE.northGateOffsets)t+=`<rect x="${ZHENGJUE.x+dx-2}" y="1044.5" width="4" height="6" fill="#b8e5ee"/>`;
t+='<text x="1285" y="1110" font-size="10">正觉寺</text><text x="1172" y="1183" font-size="9">浅蓝为工作连接口：数量、间距、造型尚待原图核证</text><text x="1172" y="1202" font-size="9">北门通园、主体墙外已落实；绝对坐标未作测绘标定</text></svg>';
fs.writeFileSync(root+'/temple-wall-plan.svg',t);
console.log('Two labelled original model diagrams written');
