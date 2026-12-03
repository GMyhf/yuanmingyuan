// MASSING（阶段 0 占位）：在主要景点锚点放置体块，用来校验镜头构图与尺度。
// 第 1 轮各建筑代理接手后删除本模块（从 world/index.js 的 MODULE_ORDER 移除）。
import * as THREE from 'three';
import * as L from '../world/layout.js';
import { heightAt } from '../world/heightfield.js';

const ANCHORS = () => {
  const X = L.XIYANGLOU;
  return [
    [L.DAGONGMEN.center, [30, 10, 14], 'cn'], [L.ZHENGDA_GUANGMING.center, [38, 16, 20], 'cn'],
    [L.JIUZHOU_QINGYAN.center, [40, 14, 22], 'cn'], [L.SHANGXIA_TIANGUANG.center, [24, 16, 16], 'cn'],
    [L.PENGDAO_YAOTAI.center, [30, 13, 22], 'cn'], [L.FANGHU_SHENGJING.center, [60, 20, 30], 'cn'],
    ...L.NINE_ISLANDS.filter((s) => s.id !== 1).map((s) => [s.center, [26, 10, 16], 'cn']),
    [X.xieqiqu.center, [60, 16, 24], 'xy'], [X.haiyantang.center, [40, 18, 70], 'xy'],
    [X.yuanyingguan.center, [36, 22, 24], 'xy'], [X.dashuifa.center, [40, 9, 6], 'xy'],
    [X.fangwaiguan.center, [20, 14, 16], 'xy'], [X.yangquelong.center, [20, 10, 50], 'xy'],
  ];
};

export async function build(engine) {
  const mats = {
    cn: new THREE.MeshStandardMaterial({ color: 0x7a2a20, roughness: 0.8 }),     // 朱红体块
    xy: new THREE.MeshStandardMaterial({ color: 0xc9c2b2, roughness: 0.7 }),     // 汉白玉体块
  };
  for (const [[x, z], [w, h, d], kind] of ANCHORS()) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mats[kind]);
    m.position.set(x, heightAt(x, z) + h / 2, z);
    engine.add(m, { castShadow: true, receiveShadow: true });
  }
}
