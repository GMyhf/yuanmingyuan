# 参考图出处

全部取自 Wikimedia Commons。`refN.png` 是从原图裁切缩放得到的 1672×941（16:9）版本，与镜头 N
（`src/world/shots.js`）一一对应；`orig/` 是原图。参考图只用于对齐**构图、比例、建筑形制**，
颜色另按 `docs/ART_BIBLE.md` 的写实目标（铜版画为黑白，四十景图为绢本设色，不作调色依据）。

| 镜头 | 内容 | 原作 | 许可（Commons 标注） | 页面 |
|---|---|---|---|---|
| 1 | 正大光明 | 《圆明园四十景图咏》，唐岱、沈源绘，1744 | CC BY-SA 3.0 | https://commons.wikimedia.org/wiki/File:Hall_of_Rectitude_and_Honor.jpg |
| 2 | 九州清晏 | 同上 | CC BY-SA 3.0 | https://commons.wikimedia.org/wiki/File:Emperor%E2%80%99s_Private_Residence.jpg |
| 3 | 上下天光 | 同上 | CC BY-SA 3.0 | https://commons.wikimedia.org/wiki/File:Island_of_Heavenly_Light.jpg |
| 4 | 蓬岛瑶台 | 同上 | CC BY-SA 3.0 | https://commons.wikimedia.org/wiki/File:Jade_Terrace_of_Paradise_Island.jpg |
| 5 | 方壶胜境 | 同上 | 公有领域 | https://commons.wikimedia.org/wiki/File:Beautiful_Scene_of_the_Square_Pot.jpg |
| 6 | 谐奇趣南面 | 西洋楼铜版画二十幅，伊兰泰据郎世宁等绘稿，1783–1786 | 公有领域 | https://commons.wikimedia.org/wiki/File:%E5%9C%86%E6%98%8E%E5%9B%AD%E9%93%9C%E7%89%88%E7%94%BB%E5%86%8C-17.jpg |
| 7 | 花园正面（黄花阵/万花阵） | 同上 | 公有领域 | https://commons.wikimedia.org/wiki/File:%E5%9C%86%E6%98%8E%E5%9B%AD%E9%93%9C%E7%89%88%E7%94%BB%E5%86%8C-3.jpg |
| 8 | 海晏堂西面 | 同上 | 公有领域 | https://commons.wikimedia.org/wiki/File:%E5%9C%86%E6%98%8E%E5%9B%AD%E9%93%9C%E7%89%88%E7%94%BB%E5%86%8C-8.jpg |
| 9 | 大水法正面 | 同上 | 公有领域 | https://commons.wikimedia.org/wiki/File:%E5%9C%86%E6%98%8E%E5%9B%AD%E9%93%9C%E7%89%88%E7%94%BB%E5%86%8C-12.jpg |
| 10 | 远瀛观正面 | 同上 | 公有领域 | https://commons.wikimedia.org/wiki/File:%E5%9C%86%E6%98%8E%E5%9B%AD%E9%93%9C%E7%89%88%E7%94%BB%E5%86%8C-11.jpg |

`plans/xiyanglou-plan.jpg`：Gartenplan der Xiyang Lou，作者 Chumwa（德语维基百科），CC BY-SA 2.5，
https://commons.wikimedia.org/wiki/File:Gartenplan_der_Xiyang_Lou.png （带 100 m 比例尺，西洋楼布局依据）。

标注 CC BY-SA 的图像，再分发时须署名并以相同许可共享；本目录内的这些文件沿用其原许可。

## 《水法遗影》新增镜头

- [故宫博物院：长春书屋](https://www.dpm.org.cn/lemmas/239338.html)记载九州清晏有同名御用书房。镜头 91、92 中的空间、家具与笔墨由程序生成，案上笔画不代表历史文献。
- [清华大学：在数字世界里，“重现”昔日圆明园](https://www.tsinghua.edu.cn/info/1182/97060.htm)介绍了西洋楼的三维激光扫描工作。本片未使用该团队的扫描数据；镜头 90 从大水法场景删减构件表现残迹，不代表遗址现状。
## 大水法 V2 测试机位

环境光使用 Poly Haven 的 Kloofendal 48d Partly Cloudy Pure Sky。以下命令在项目根目录运行，需先准备机位 9 的导出文件、Chrome、Node 依赖、Python 的 bpy 和 numpy。

```sh
node tools/cycles-export.mjs 9
curl -fL https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/2k/kloofendal_48d_partly_cloudy_puresky_2k.hdr -o out/sky.hdr
export DASHUIFA_V2=1 CYCLES_DEVICE=GPU
python tools/cycles-render.py 90 3840 16 60
python tools/cycles-render.py 9 3840 16 180 315
```

输出在 `out/v2/3840` 下。315 是独立近景测试机位。断柱、铜像比例、石座与喷流为视觉推演，不作为考古复原依据。

## V3 逐帧片头与全片预剪

片头 14 秒用 144 张遗址帧和 228 张复原帧，重叠 36 帧。第 224、326 帧在首次合成中缺失水流，使用 Metal 单帧重渲替换。海晏堂参考本仓库 `refs/ref8.png` 与 `src/xiyang/haiyantang.js` 的空间布局。午正报时是动画演绎，不代表对原机械或水压的实测；喷流为三维轨迹投影后叠加。预剪第 14 秒以后以 Cycles 静帧运镜为主，不能当作全片逐帧三维渲染。

在上述环境准备机位 8、9 的导出数据和天空 HDR。另需 macOS、FFmpeg、OpenCV、Pillow、`out/score.wav` 及机位 17、13、91、92、16、4、5、11 的 `out/cycles/<机位>-3840.png`。以下命令使用 Bash：

```bash
export DASHUIFA_V3=1 CYCLES_DEVICE=GPU DASHUIFA_OUTPUT=out/v3-final
python tools/cycles-render.py 90 3840 32 {0..143}
python tools/cycles-render.py 9 3840 32 {108..335}
python tools/opening-film.py 3840 1 out/v3-final
HAIYAN_CLOCK=1 python tools/cycles-render.py 8 3840 24
DASHUIFA_MOVIE=out/v3-final/3840/dashuifa.mp4 python tools/cycles-film.py --v3-preview
```

## V9.2 · 模型与图像考证

- MakeHuman HM08： https://github.com/makehumancommunity/makehuman/blob/master/makehuman/data/3dobjs/base.obj ，文件头载明 CC0，保留原文件头。取头颈与下肢拓扑，服饰、动作、手部仍为项目自制；非清代人物扫描。
- Poly Haven Tree Small 02：https://polyhaven.com/a/tree_small_02 ，资产许可 https://polyhaven.com/license 。从 https://api.polyhaven.com/files/tree_small_02 获取 blend / 1k 与全部依赖，主文件保存为 out/v92/assets/tree.blend，贴图放 textures/，HM08 放同级 base.obj。实例用于冠层表现，不证明原园树种。
- MIT Visualizing Cultures 三册：https://visualizingcultures.mit.edu/garden_perfect_brightness/gallery/index.htm 、https://visualizingcultures.mit.edu/garden_perfect_brightness_02/gallery/index.htm 、https://visualizingcultures.mit.edu/garden_perfect_brightness_03/gallery/index.htm 。加 Wikimedia Commons 逐张来源，见 V92-catalog.csv。保留研究用途，不据此推定统一开放许可。
- Chrome 通过 Studio 的 Clash Verge HTTP 代理 127.0.0.1:7897 补采 Commons。运行 uv run --with pillow tools/heritage.py、node tools/heritage_chrome.mjs、uv run --with pillow tools/heritage_index.py；完整目录 out/heritage/。历史采集清单以 V92-catalog.csv 为准。六镜头考证见 V92-GUIDE.md；全景及局部对比见 out/v92。

- V13.55 舟行船夫：沿用上列 HM08 基础网格，加入 MakeHuman 官方仓库 `makehuman/data/targets/macrodetails/` 下 `asian-male-young.target`（57%）和 `asian-male-old.target`（43%），两份文件头均注明 CC0。来源及锁定的 SHA-256 见 `tools/v1355_model.py`，原文件含声明保留在 `out/v1355-human/`。头颈、头皮与双手使用形态数据，手部依骨节重新摆位，衣装、斗笠、躯干运动和竹篙沿用项目资产。不是历史人物扫描或身份复原。

- V13.58 穿廊试样：Poly Haven [Island Tree 01](https://polyhaven.com/a/island_tree_01)，Rob Tuytel（扫描及处理）、Rico Cilliers（清理及处理），CC0。沿用 out/v1344/catalog 的记录和 assets-clean/island_tree_01.blend，清理版哈希锁定于 tools/v1358.py。仅对照整株形态，不能据此认定历史树种。
- V13.58 船夫：MakeHuman [Skins 02](https://static.makehumancommunity.org/assets/assetpacks/skins02.html) 中 Mindfront 的 Aksel，使用 [CC0 包](https://files.makehumancommunity.org/asset_packs/skins02/skins02_cc0.zip) 中 diffuse、NRM、SPEC 三张图。压缩包哈希和 HM08 逐面 UV 对应见 tools/v1358_cast.py；仅头、手使用，保留既有成人形态及撑篙动作。

- V13.59 穿廊：Poly Haven [Chinese Hackberry Bark](https://polyhaven.com/a/chinese_hackberry_bark)，Charlotte Baglioni，CC0。使用 out/v12/library/chinese_hackberry_bark 的 4K Diffuse 和 Displacement，来源及 SHA-256 见 verified.json。按 1.8 米世界坐标投影到 V13.58 的树干，仅材质试验，不据此推断园内树种。

- V17.5 船夫裤子：William Alexander, *Picturesque Representations of the Dress and Manners of the Chinese*（London, 1814），[Project Gutenberg 59677](https://www.gutenberg.org/ebooks/59677)。看图取形：[图版 46](https://www.gutenberg.org/cache/epub/59677/images/pl46.jpg) 纤夫、[图版 8](https://www.gutenberg.org/cache/epub/59677/images/pl08.jpg) 拾粪孩童、[图版 35](https://www.gutenberg.org/cache/epub/59677/images/pl35.jpg) 船夫、[图版 3](https://www.gutenberg.org/cache/epub/59677/images/pl03.jpg) 渔夫。所画为使团途中所见的民间人物，不是圆明园中人，读到的正文也没有描述船工衣着；图像不入库。园中驾船人衣着**待核**。
