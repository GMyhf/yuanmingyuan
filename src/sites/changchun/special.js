// 长春园特殊构筑：海岳开襟（两层圆台、四出轩正楼和有证据分层的亭廊方案）与法慧寺多宝琉璃塔。
// 归属：changchun 代理。几何写入园共享的 ARCH.Kit（按材质合并）；楼阁、牌楼、亭用 arch-cn。
import * as THREE from 'three';
import {HAIYUE} from '../../world/calibration.js';
import {buildHaiyueTower} from './haiyue.js';
import { box, cylinder, disk } from '../../arch-cn/geom.js';
import { balustrade } from '../../arch-cn/parts.js';

/** 圆形石台：外壁（青白石）+ 顶面（方砖）+ 沿边石栏杆 + 四向踏跺 */
function roundTerrace(kit, cx, cz, r, y0, y1, o = {}) {
  const segs = o.segs ?? 40;
  const M = new THREE.Matrix4().makeTranslation(cx, 0, cz);
  const st = kit.mb(o.wall || 'bluestone');
  st.push(); st.apply(M);
  cylinder(st, r, r - 0.05, y0, y1 - 0.18, segs, { aux: [0.25, 0.4, 0.6, 0] });
  // 压面石（略挑出的一圈）
  cylinder(st, r + 0.18, r + 0.18, y1 - 0.18, y1, segs, { aux: [0.1, 0.7, 0.3, 0] });
  st.pop();
  const pv = kit.mb(o.top || 'paving');
  pv.push(); pv.apply(M);
  disk(pv, r + 0.18, y1, segs, true, [0.1, 0.2, 0.1, 0]);
  pv.pop();
  // 栏杆：沿圆周分段，四向踏跺处留口
  if (o.balustrade !== false) {
    const gap = (o.stepW ?? 5) / 2 / r;
    for (let q = 0; q < 4; q++) {
      const a0 = q * Math.PI / 2 + gap, a1 = (q + 1) * Math.PI / 2 - gap;
      const n = Math.max(3, Math.round(((a1 - a0) * r) / 2.2));
      const pts = [];
      for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * (i / n); pts.push([cx + Math.cos(a) * (r - 0.2), y1, cz + Math.sin(a) * (r - 0.2)]); }
      balustrade(kit, pts, { matKey: 'marble', detail: o.detail ?? 0.4, height: 0.9, postSp: 2.2 });
    }
  }
  // 踏跺：四向，从 y0 逐级升到 y1
  const yg = o.ground ?? y0, H = y1 - yg, nSt = Math.max(3, Math.round(H / 0.16)), run = 0.32, W = o.stepW ?? 5;
  for (let q = 0; q < 4; q++) {
    const a = q * Math.PI / 2;
    const m = new THREE.Matrix4().makeTranslation(cx + Math.cos(a) * r, 0, cz + Math.sin(a) * r).multiply(new THREE.Matrix4().makeRotationY(-a + Math.PI / 2));
    st.push(); st.apply(m);
    // 局部 +z 指向圆外
    for (let k = 0; k < nSt; k++) {
      const yTop = y1 - (k * H) / nSt;
      box(st, [-W / 2, yg - 0.3, -0.5], [W / 2, yTop, k * run + run], { aux: [0.1, 0.6, 0.3, 0], faces: { bottom: false } });
    }
    // 垂带
    for (const s of [-1, 1]) box(st, [s * W / 2 - 0.25, yg - 0.3, -0.5], [s * W / 2 + 0.25, y1 - 0.05, nSt * run * 0.6], { aux: [0.1, 0.6, 0.3, 0], faces: { bottom: false } });
    st.pop();
  }
}

/** V13.2：形制与工作尺寸分层登记，见 world/calibration.js 与 refs/V132.md。 */
export function haiyueKaijin(S, o = {}) {
  const C=HAIYUE,kit=S.kit,[cx,cz]=S.w(0,0),g0=S.y0-.1;
  const r1=C.lowerRadius,r2=C.upperRadius,y1=g0+C.terraceRises[0],y2=y1+C.terraceRises[1];
  roundTerrace(kit,cx,cz,r1,g0-1.8,y1,{detail:S.detail,stepW:5,ground:g0,segs:96});
  roundTerrace(kit,cx,cz,r2,y1-.4,y2,{detail:S.detail,stepW:4,wall:'marble',ground:y1,segs:96});
  S.engine.footprints.addCircle(cx,cz,r1+1.5,'changchun-court');
  const main=buildHaiyueTower();
  S._place(main,0,0,'S',{y:y2,name:'海岳开襟正楼',kind:'cross-tower',near:true,spec:{storeys:3,plan:'四出轩',roof:'十字脊',workingEnvelope:15.4,measured:false}});
  // 乾隆分期的两座三间重檐穿堂配殿，替换旧四座对角通用配房。
  for(const sign of [-1,1])S.hall(0,sign*C.annexZ,sign<0?'S':'N',{
    n:3,bw:3.8,depth:7.6,roof:'xieshan',tiers:2,tiles:'yellow_green_edge',dougong:'sandou',painting:'hexi',
    doors:{front:'open',back:'open',sides:'windows'},platform:{height:.35,material:'bluestone',steps:'both'}
  },{y:y2,name:sign<0?'海岳北穿堂':'海岳南穿堂',near:true});
  const pavilionPoints=[],corridors=[];
  // 亭的位置属于研究方案推测；每段弧廊按九个柱间离散，保留东西视线缺口。
  for(const sx of [-1,1])for(const sz of [-1,1]){
    const x=sx*C.corridorRadius*Math.sin(C.pavilionAngle),z=sz*C.corridorRadius*Math.cos(C.pavilionAngle);
    pavilionPoints.push([x,z]);
    S.pav(x,z,'S',{shape:'square',size:C.pavilionSize,tiers:2,columnHeight:3,tiles:'yellow_green_edge',painting:'hexi',platform:{height:.3,material:'bluestone',steps:1}}, {y:y2,name:'海岳重檐方亭'});
    const points=Array.from({length:C.corridorBays+1},(_,i)=>{const a=C.corridorStart+(C.corridorEnd-C.corridorStart)*i/C.corridorBays;return [sx*C.corridorRadius*Math.sin(a),sz*C.corridorRadius*Math.cos(a)];});
    corridors.push(points);
    S.corridor(points,{y:y2,width:2.2,height:2.55,bay:2.1,wall:'none',seats:'both',tiles:'yellow_green_edge',painting:'hexi'});
  }
  const dirs=[[0,1,'S'],[1,0,'E'],[0,-1,'N'],[-1,0,'W']];
  for(const [dx,dz,face] of dirs)S.paifang(dx*C.paifangRadius,dz*C.paifangRadius,face,{bays:3,width:3.8,sideWidth:3.2,height:6.2,tiles:'yellow',painting:'hexi'},{y:y1,name:'海岳码头牌楼'});
  // 树位为美术布置，数量仅作为文献描述的工作参考；四向通道留空。
  for(let q=0;q<24;q++){const a=(q+.5)*Math.PI*2/24;S.tree(Math.cos(a)*43,Math.sin(a)*43,'baipi',8.5);}
  S.engine.registry.haiyueCalibration={...C,center:[cx,cz],levels:[y1,y2],pavilions:pavilionPoints,corridors,
    counts:{main:1,annexes:2,pavilions:4,corridors:4,paifang:4},hypothesis:'亭廊位置与细部为标注的研究方案；尺度非1790实测'};
  return {y1,y2};
}

/**
 * 多宝琉璃塔：八角七层，须弥座 + 逐层收分的塔身（黄、绿、蓝琉璃相间）+ 琉璃腰檐 + 鎏金塔刹。
 * 写入 kit（世界坐标）。返回塔高。
 */
export function glazedPagoda(kit, x, y, z, o = {}) {
  const N = o.storeys ?? 7, segs = 8;
  const M = new THREE.Matrix4().makeTranslation(x, y, z).multiply(new THREE.Matrix4().makeRotationY(Math.PI / 8));
  const mar = kit.mb('marble');
  mar.push(); mar.apply(M);
  // 须弥座（两层）
  cylinder(mar, 6.4, 6.4, -0.8, 0.5, segs, { aux: [0.2, 0.5, 0.5, 0] });
  disk(mar, 6.4, 0.5, segs, true);
  cylinder(mar, 5.6, 5.6, 0.5, 1.6, segs, { aux: [0.2, 0.5, 0.5, 0] });
  disk(mar, 5.6, 1.6, segs, true);
  mar.pop();
  const bodyKeys = ['tile:yellow:yellow', 'tile:green:green', 'tile:blue:blue'];
  let yb = 1.6, rb = o.r ?? 4.0;
  for (let i = 0; i < N; i++) {
    const h = (i === 0 ? 3.8 : 2.9) * (1 - 0.04 * i);
    const r = rb * (1 - 0.075 * i);
    const body = kit.mb(i === 0 ? 'redwall' : bodyKeys[i % 3]);
    body.push(); body.apply(M);
    cylinder(body, r, r * 0.97, yb, yb + h, segs, { aux: [0.1, 0.3, 0.4, 0] });
    body.pop();
    // 平坐 / 腰檐：琉璃瓦檐，外挑 1.3 m，起翘以檐口下垂表达
    const ey = yb + h;
    const re = r + 0.95;
    const tl = kit.mb('tile:yellow:green');
    tl.push(); tl.apply(M);
    // 檐口一圈（薄）+ 檐面（陡坡回收到塔身）
    cylinder(tl, re, re - 0.1, ey - 0.2, ey + 0.02, segs, { aux: [0.1, 0.3, 0.2, 0] });
    cylinder(tl, re - 0.1, r * 0.92, ey + 0.02, ey + 0.75, segs, { aux: [0.1, 0.3, 0.2, 0] });
    disk(tl, re, ey - 0.2, segs, false);
    tl.pop();
    // 檐下斗栱带（彩画）
    const pt = kit.mb('painted');
    pt.push(); pt.apply(M);
    cylinder(pt, r * 1.02, r * 1.06, ey - 0.55, ey - 0.12, segs, { aux: [0.2, 0.2, 0.1, 0] });
    pt.pop();
    yb = ey + 0.55;
  }
  // 顶层攒尖 + 塔刹
  const rt = rb * (1 - 0.075 * (N - 1));
  const tl = kit.mb('tile:yellow:yellow');
  tl.push(); tl.apply(M);
  cylinder(tl, rt + 0.9, 0.3, yb - 0.1, yb + 2.4, segs, { aux: [0.1, 0.3, 0.2, 0] });
  tl.pop();
  const gd = kit.mb('gold');
  gd.push(); gd.apply(M);
  cylinder(gd, 0.55, 0.45, yb + 2.5, yb + 3.0, 8);
  for (let k = 0; k < 5; k++) cylinder(gd, 0.42 - k * 0.04, 0.42 - k * 0.04, yb + 3.1 + k * 0.5, yb + 3.3 + k * 0.5, 8, { capTop: true });
  cylinder(gd, 0.12, 0.02, yb + 5.6, yb + 7.0, 6);
  gd.pop();
  return yb + 7.0;
}
