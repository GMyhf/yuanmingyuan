// V13.4 工作园界（米）。共边只划分景区，不参与园外距离计算。见 refs/V134.md。
export const LIMITS = Object.freeze({
  west:-650, north:-700, south:650, joint:1200,
  east:2150, eastNorth:-780, eastSouth:1050, division:300,
});
export const WALL_INSET = 2.5;
const {west:w,north:n,south:s,joint:j,east:e,eastNorth:t,eastSouth:b,division:d}=LIMITS;
const box=(x,z,right,bottom)=>[[x,z],[right,z],[right,bottom],[x,bottom]];
// 调查记述自寺西向西南三百余米再向西；折点坐标与西段闭合均为工作假设。
export const SOUTHWEST = [[1278,b],[998,1180],[898,1180],[898,s]];
export const GARDENS = {
  yuanming:{name:'圆明园',poly:box(w,n,j,s)},
  changchun:{name:'长春园',poly:box(j,t,e,d)},
  qichun:{name:'绮春园',poly:[[j,d],[e,d],[e,b],...SOUTHWEST,[j,s]]},
};
export const OUTLINE = [[w,s],[w,n],[j,n],[j,t],[e,t],[e,b],...SOUTHWEST];

// 两条边向园内偏置同一距离，角平分线上求交。兼容斜段和凹角。
function inward([x,z],[u,v]) {
  const length=Math.hypot(u-x,v-z);
  return [(z-v)/length,(u-x)/length];
}
export const WALL_CORNERS = OUTLINE.map((p,i,a)=>{
  const [u,v]=inward(a[(i+a.length-1)%a.length],p);
  const [x,z]=inward(p,a[(i+1)%a.length]);
  const k=WALL_INSET/(1+u*x+v*z);
  return [p[0]+k*(u+x),p[1]+k*(v+z)];
});
