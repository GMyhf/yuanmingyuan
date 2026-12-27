# 取景、输入与复原范围

## 两个机位

两镜都先比较三条摄影机路径的起幅、中段和落幅。第 16 镜选 C，第 17 镜选 B。其他路径参数仍保留在各镜的 optics.py。两条随附的 MP4 均为本次独立渲染结果，画面没有拼入参考片。

**纸上春秋**　93 mm 近摄，焦点在第 9 至 35 帧从笔锋移至卷末。兼毫由毫心和 2,050 根毫丝组成。青玉笔山、卷轴、窗棂和投影枝叶都有实际几何。宣纸纤维、少量金屑、墨迹渗化和朱印由 [paper.py](ink/paper.py) 生成。卷上八行沿用[项目的景物诗](../scroll_v4.py)，按繁体自右向左排印。诗、题字效果与装饰印均为画面设计，不能据此认定为历史手迹。

**方壶胜境落日**　37.5 mm、f/5.6，摄影机在水面上方向右前方横移。远处西亭与落日分开，近处中亭逐渐靠近中央。水面用连续波形、材质和镜面反射表现光带。主殿与三亭另计 11,613 段独立筒瓦，檐角、斗栱、雀替、门扇和脊座都按几何计算。中亭两圈石栏、七处踏跺沿用 [近景构件](../../src/sites/fuhai/closeup.js)，逐三角面匹配后用 855,088 面替换 30,604 面。

## 依据和待核事项

- 初始对照版本为 [cycles-v152](https://github.com/GMyhf/yuanmingyuan/releases/tag/cycles-v152)，参看[该版审片记录](../../docs/V152_REVIEW.md)。[V16.0](../../docs/V160_RELEASE.md) 已独立更新第 16 至 20 镜。这里保留此前候选的云层、暮色和岸雾，未套用新版全片调色。
- 建筑布局、七开间和两重檐取自 [方壶场地](../../src/sites/fuhai/fanghu.js) 及项目收录的四十景资料。整体关系另参考[圆明园遗址公园](https://www.yuanmingyuanpark.cn/cgll/zyjd/ymy/fhjq/201101/t20110105_231470.html)。檐下出挑与脊端连接参考故宫博物院的[保和殿](https://www.dpm.org.cn/explore/building/236434.html)和[龙吻](https://www.dpm.org.cn/collection/sculpture/233702.html)。
- 三亭宝顶和戗脊沿用 [v141_fanghu.py](../v141_fanghu.py) 与 [v141_beasts.mjs](../v141_beasts.mjs)。五只走兽的选择、宝顶尺度、牌匾挂法、门扇开度、灯具和木构细节仍为推演。山形、花影与天气服从镜头设计。
- 第 16 镜用本地 FZSTK.TTF 排印，匾额用本地 STKAITI.TTF 排出「哕鸾殿」，右起横书。字体及字形中间文件留在生成端。重建时请选用有权使用、覆盖相应文字的字体，换字体会改变排印效果。

## 生成步骤

[prepare.py](prepare.py) 在忽略的 out 目录中准备输入。第 17 镜的生成步骤如下。

1. 在场地源码的临时副本上让阶台线脚共享角点，保留项目源码。由 Three.js 导出几何、彩画 UV、挂点、植被与陈设。
2. 按 [v141_fanghu.py](../v141_fanghu.py) 换入脊兽和宝顶，在中亭匹配近景石作。场地坐标转换为以米计的 X 东、Y 北、Z 上。省略镜内不可见的部分远景构件。
3. 用浏览器离线运行[彩画](../../src/materials/painted.js)和[树叶](../../src/vegetation/atlas.js)绘制逻辑。Blender 把指定额匾的三字转为本地网格。构建场景时另校正 16 根椽头的高度。
4. 从第 9 镜的[材质清单](../film9/inputs.json)读取以下四份文件的地址、大小和 SHA-256。它们合计约 16.3 MB，适用 [Poly Haven CC0](https://polyhaven.com/license)。

| 文件 | 素材及作者 |
| --- | --- |
| `kloofendal_38d_partly_cloudy_puresky.hdr` | [Kloofendal 38d Partly Cloudy Pure Sky](https://polyhaven.com/a/kloofendal_38d_partly_cloudy_puresky) · Greg Zaal、Jarod Guest |
| `marble_rock_01_Diffuse.jpg` | [Marble Rock 01](https://polyhaven.com/a/marble_rock_01) · Amal Kumar |
| `old_sandstone_02_Diffuse.jpg` | [Old Sandstone 02](https://polyhaven.com/a/old_sandstone_02) · Dimitrios Savva |
| `rock_pitted_mossy_Diffuse.jpg` | [Rock Pitted Mossy](https://polyhaven.com/a/rock_pitted_mossy) · Dimitrios Savva、Rico Cilliers |

以上 CC0 标注只适用于表中的四项素材。项目代码、原始资料及字体各自保留相应权利信息。
