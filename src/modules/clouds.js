// 天空与云（lookdev）：北京初夏晴日的淡积云 + 少量高空卷云。
// 云本身在 src/core/sky.js 的天空穹顶里光线步进（每个镜头、水面倒影、IBL 都共用），
// 本模块负责：
//   * build(engine)：按镜头摆放云的"天气图"偏移（SKY.uCloudOffset），让画面上方有成形的云而不是空白或糊成一片；
//   * test(engine)：单独看云的几个视角（平视 / 仰视 / 高空俯瞰 / 逆光）。
// 参考 athenaion 的 clouds 模块（山间云带、谷雾），圆明园是平原园林，没有移植那部分体积雾。
import { SKY } from '../core/sky.js';

export async function build(engine) {
  const t0 = performance.now();
  engine.registry.clouds = { SKY };
  console.log(`[clouds] sky cumulus ready (${Math.round(performance.now() - t0)} ms)`);
}

// 测试视角：地面是测试场景的 4 km 平板；天空就是正式的天空
export async function test(engine) {
  const sun = { azimuth: 125, elevation: 38 };
  const far = 60000;
  return {
    views: [
      // 0 平视偏上（西洋楼镜头的天空）：向北
      { pos: [0, 3, 0], target: [0, 260, -1000], fov: 50, sun, far },
      // 1 仰视 35°，侧光
      { pos: [0, 3, 0], target: [-1000, 700, -300], fov: 60, sun, far },
      // 2 高空俯瞰（镜头 11 那样）：向西北
      { pos: [700, 900, 1200], target: [-300, 300, -400], fov: 50, sun, far },
      // 3 逆光：朝太阳方向
      { pos: [0, 3, 0], target: [800, 450, 600], fov: 55, sun, far },
      // 4 平视地平线：远处的云与霾
      { pos: [0, 3, 0], target: [1000, 60, 0], fov: 45, sun, far },
    ],
  };
}
