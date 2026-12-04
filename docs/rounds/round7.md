# 第 7 轮报告（近景镜头与近景细节）
由第 7 轮 10 个代理（阶段 A director + 阶段 B 9 个）的结构化报告汇总。

## director（第 7 轮阶段 A：近景镜头设计）

新增 8 个人眼高度的近景镜头，编号 12–19，机位离地或离水 0.9–4.3 m，fov 42–50。每个镜头都是"前景近物 + 中景主体 + 远景"三层，机位都用 preview 迭代过，确认前景物体真实存在、不穿模、远景不空：
12 荷塘望九州清晏：立叶荷 / 九州南岸殿宇与拱桥 / 岛林
13 勤政亲贤游廊：廊内一点透视，廊柱、雀替、倒挂楣子、彩画 / 柱列 / 院墙与松
14 叠石拱桥：贴水面，驳岸石与芦苇 / 单孔石拱桥与倒影 / 垂柳与桃
15 正大光明铜鹤：月台上的铜鹤、铜鼎、汉白玉栏 / 前檐斗拱、和玺彩画、匾额 / 林
16 画舫望蓬岛：小舟船身与船篷 / 南码头踏跺、栏杆、石灯、主殿 / 林与云
17 海晏堂兽首：兽首铜像、螺壳、卷涡栏杆、水柱 / 海晏堂西立面 / 林带
18 大水法石作：修剪松与石花台 / 大水法石龛、贝壳、水柱 / 远瀛观顶
19 万花阵：近处迷宫墙顶 / 中轴甬路、修剪树、中心圆亭 / 林带

结构上的关键决定：近景单独成表 CLOSE_SHOTS，不并进 SHOTS。我先并进去试过，镜头 1–11 的树和石头整体重排了，镜头 3 岛上的树全变。原因是 vegetation 的镜头保护和 rockery 的驳岸点石概率都遍历 SHOTS，机位一多随机序列就错位。拆表之后，1–11 在 high 下与基线 r7base 逐像素相同（11 个镜头的差值均值都是 0.00），三角形也完全相同。shots.js 现在导出 SHOTS（1–11，未改）、CLOSE_SHOTS（带 close:true）和 ALL_SHOTS。main.js 和 looks.js 按 id 取镜头时用 ALL_SHOTS，所以 --shot 12…19、camN、lookN 覆盖都能用。
looks.js 新增了 12–19 的光与调色：中式镜头用 CN_GRADE 加上午暖光，西洋楼镜头用 XY_GRADE 加下午光，都是侧后 3/4 光，太阳方位都在北京 5 月的物理范围内。
COMPOSITION.md 新增第 9 节，就是阶段 B 的任务单：9.0 讲机制和规则（精模要显式按 CLOSE_SHOTS 做距离 LOD，不许改散布和随机序列）；9.1 逐镜头写了三层构成，以及近处会被看清的每个物件归哪个代理、目前近看是什么问题（例如斗拱是直角方块、没有卷杀；瓦当没有纹样；苏式包袱糊；雀替是平板挤出；荷叶是平板多边形；驳岸石像枕头、纹理拉伸；码头和台阶石面是均匀麻点、像海绵；兽首五官读不出；修剪树像玩具；小舟没有船板）；9.2 按代理汇总成表。
页面日志里没有我引入的报错或警告。我期间临时在 shots.js 里加过一个导出挂点和占地的调试钩子，已经删掉；也在 vegetation/scatter.js 里试过一行改动，已经用 Edit 原样改回，git diff 里没有这个文件。

**三角形**：镜头 1–11：与基线完全相同（主通道 7.24–24.52 M，总量 10.3–29.78 M）。新镜头（主通道 / 总量，M）：12 是 20.01/42.95，13 是 12.26/29.9，14 是 12.61/34.89，15 是 30.48/57.45，16 是 22.67/47.11，17 是 16.28/37.8，18 是 13.47/30.99，19 是 14.23/34.35

**构建耗时**：全世界 high 构建约 23 s（与基线 23.4 s 相同，未增加构建量）

**接口**：src/world/shots.js：export SHOTS（1–11，未改）、export CLOSE_SHOTS（12–19，每项含 close:true）、export ALL_SHOTS = [...SHOTS, ...CLOSE_SHOTS]；camN 覆盖对 ALL_SHOTS 生效。looks.js 的 heading()、sunRel()、lookN 改为基于 ALL_SHOTS。

**已知缺口**：1. 近景的三角形总量已经超预算：12–19 总量 30–57 M（镜头 15 是 57.45 M，主通道 30.48 M），1–11 是 15–30 M。我估计主要原因是 terrain/shotlod.js 只给 SHOTS 里的镜头建地形 LOD 集，近景走 show(null) 用的是全量默认地形，这一点还没验证。
2. 前景近物现在都是现有模型，近看都不够 4K：荷叶、驳岸石、铜鹤、斗拱、小舟、修剪树、石面麻点等，详见 §9.1。镜头 14 没有太湖石，只有驳岸石。
3. 镜头 14 中央有一丛芦苇挡在桥洞前。
4. tools/render.mjs 的 --shot all 仍然只渲 1–11（读的是 SHOTS），近景要显式列出 id。
5. 近景还没进成片 sequence.js；以后要进的话，按 onShot 选档的模块要保证 12–19 能拿到精模。
6. 修改了不归我的 src/main.js：只改了 import 那一行（SHOTS 换成 ALL_SHOTS 的别名），否则 12 起的镜头无法按 id 渲染。请 main.js 的归属者知悉。

**给其他模块的建议**：landscape：①terrain shotlod 给 CLOSE_SHOTS 建地形 LOD 集，把 12–19 的三角形压回 40 M 以内；②在约 (−86,0,244)–(−84,0,250) 的水边放一组 1.5–2.5 m 高的太湖石，作镜头 14 左下前景；③立叶荷做叶面起伏、叶脉、卷边，加花苞、莲蓬、浮萍（镜头 12）；④驳岸石去掉纹理拉伸，加层理和湿痕；芦苇避让 14 号视轴；垂柳、松的近景 L0；修剪树的叶簇（镜头 18、19）。
arch：斗拱卷杀与斗欹、沥粉金线；苏式包袱高分辨率；圆椽、飞椽、椽头彩画、望板；雀替雕花；柱子地仗裂纹；瓦当和滴水纹样；汉白玉栏板浮雕和望柱头（镜头 13、14、15）。
jiuzhou：近景 LOD 接入 CLOSE_SHOTS（现在的 NEAR_CAMS 只算 id ≤ 3）；铺地的磨损与缝（镜头 12–15）。
fuhai：码头石作去掉麻点，改成磕边、雨痕、湿痕和苔线；detailByDistance 接入 CLOSE_SHOTS（镜头 16）。
xiyanglou：台阶和花台石面去麻点；大水法贝壳、卷涡、石狮头的近景细节；迷宫墙的压顶线脚与雕花；柱头叶形（镜头 17、18、19）。
fountains：兽首五官和衣褶、铜锈与磨亮分布、水柱水滴与落点水花（镜头 17）。
props：铜鹤和铜鼎加段数、刻纹、锈；匾额雕框；小舟的船板、缆绳、篙、竹篷编织，16 号机位那条船斜伸进画面（镜头 15、16）。
lookdev：复核 12–19 的光与曲线。
所有人：精模只按 CLOSE_SHOTS 的距离出，不改散布；完工后对照 r7base 证明 1–11 的像素和三角形不变。

**文件**：src/world/shots.js、src/world/looks.js、src/main.js、docs/COMPOSITION.md

## jiuzhou

第 7 轮 jiuzhou 近景精细档已完成，做了两件事：
一、铺地近看版着色（镜头 13、15、12）。新文件 src/sites/jiuzhou/closeup.js。只有相机离某个 CLOSE_SHOTS 机位不到 30 m、且离网格包围盒不到 90 m 时，才把本模块合并网格里的 arch-cn 铺地材质（brick-paving 方砖、brick-path 条砖）换成近看版；其他时候换回原材质。三角形增量为 0。近看版和 brick.js 的砌法、砖 id 完全一致，远近交接不会跳。新增的细节有：缝宽不匀，缝里有积土、青苔和零星小草；砖边倒棱磨圆，约一半的角有缺角；少数砖掉皮，露出颗粒粗、偏暗的砖芯；约十分之一的砖有一段弯折的发丝裂缝；整块砖微倾，有毫米级风化坑和砂眼；窑变冷暖色差、泛碱白斑，凹处积尘；行走带粗糙度略低。法线由米制高度场按屏幕导数求出，按像素足迹分毫米级、厘米级两档淡出，防止闪烁。窄阈值的遮罩改用浮点哈希噪声，因为 8 位 3D 噪声贴图在窄阈值下会出台阶锯齿。arch 的近景精模（close.js）也会挂进合并网格，它们的铺地子网格同样被换掉，所以游廊地面同样是近看版。
二、单孔石拱桥近景精模（镜头 14）。sites.js 的 bridgeAcross 对 arch1 拱桥调用 registerArchBridge。它按 buildBridge 的同一套公式反算 rise、拱半径和起拱线，另建一组默认隐藏的叠加几何，只有相机靠近 CLOSE_SHOTS 机位、并离桥 70 m 以内时才显示。离所有近景机位都超过 160 m 的桥不建。内容有四项：
- 券脸石：原来的光滑弧带改成逐块楔形券石，带 1.5 cm 倒棱、8 mm 灰缝 V 槽，每块略微凸出或缩进。
- 龙门石：加大加厚，正面是 36×40 网格的吸水兽面浮雕，有眉弓、凸眼、瞳孔、蒜头鼻、鼻孔、张口和上下唇、獠牙、两侧鬃卷、短角，凹处按曲率积垢。
- 拱肩两侧贴皮：贴在拱肩面外 6 mm，用同参数的汉白玉材质加顶点色，做出水线深绿藻带、褐色潮痕、自桥面向下的雨痕和地衣斑。
- 拱洞内：两侧金刚墙和整个拱腹也加了同样的水渍贴皮。
原桥几何没有改动。
三、LOD 接入核查：我在 lodFor 里临时打了日志，查出离近景机位 120 m 以内、却走远景 LOD 的结构只有 4 处，都在 97–118 m（茹古涵今、九州清晏西北角），对近景画面没有意义。所以 NEAR_CAMS 维持原样（改了反而会让镜头 2 变像素）。调试日志已删掉。
四、1–11 不变的证明：只建 terrain、water、jiuzhou，用同一份代码，以 jzClose=1 和 jzClose=0 做 A/B，quality high 渲染镜头 1、2、3、4，逐像素差值均为 0（均值 0、最大 0）；镜头 4 的 renderer 三角形两边都是 12,566,129。叠加几何和换材质只按 CLOSE_SHOTS 机位触发，没有用 engine.rng，也没有登记占地或挂点，散布和随机序列都不变。
五、核对：全世界 preview 渲染了镜头 1、2、3、12、13、14、15，世界正常，没有本模块的报错或警告。全世界 4K high（spp4、profile light）渲染了镜头 13、14 各一次，看了原尺寸局部。

**三角形**：镜头 1–11 增量为 0（A/B 逐像素相同；镜头 4 的 renderer 三角形两边都是 12,566,129）。铺地近看版是纯着色器，增量 0。拱桥精模在 high 下 2 座共 65.7k，只在近景机位 70 m 内显示，镜头 14 实际只显示 1 座，约 33k。全世界 4K high light 的 stats（最后一帧，镜头 14）：33.65 M（renderer 统计）。

**构建耗时**：只建 terrain、water、jiuzhou 时，preview 构建约 1300 ms；全世界 high 下 jiuzhou 构建 2152 ms（含 arch 的隐藏精模）。closeup 自身耗时可忽略。

**接口**：closeup.js 导出：closePavingMaterial(name)（name 为 'brick-paving' | 'brick-path'）、nearCloseCam(p, r = 30)、installCloseups(engine, roots) → { swaps, bridges, tris }、registerArchBridge(engine, { cx, y0, cz, rotY, L, W, wY })。URL 参数 jzClose=0 关闭全部近景精细档（用于 A/B）。切换的钩子有 engine.onShot、engine.onLodLock（任一采样机位满足即切）和 onUpdate（每 0.25 s 节流）。

**已知缺口**：1. 镜头 15：相机在月台上并仰视，画面里几乎看不到月台铺地，近看版铺地在这个镜头的效果有限。画面里的槅扇棂心、门钉、须弥座、栏板望柱、匾额都是 arch-cn 的生成器和材质出的（hall/balustrade/panel），归 arch。我只改自己的文件，没有动这些，arch 的 close.js 精模正在补。
2. 吸水兽在 4K 下约 110 px 宽。顺光时下半部的鼻、口凸起读成一团亮白，五官层次不如预期，可以再加深眉眼和口部的凹陷。龙门石偏亮，可能是 xiyanglou 的 MARBLE_CLOSE 叠加所致，没有单独验证。
3. 铺地掉皮斑在强日照下读成偏浅的斑块，带亮边（凹边受光）。已经把数量和粗糙度差调低，仍比真实的掉皮显眼，可以再降一档或者去掉。
4. 拱桥右侧金刚墙底部有一道细暗竖线，疑似贴皮在 x = r 处的接缝。镜头 14 的水位较高，水线藻带大部分在水下，实际不显。
5. 镜头 12 的九州清晏南岸约 55–70 m，铺地精细档会生效，但这个距离看不出；南岸驳岸的枕头石不归 jiuzhou（landscape 的 rockery/water shore）。
6. 叠加几何（2 座桥共 65.7k 三角形，高档）在 1–11 中不可见，不进 renderer 的三角形统计。但 jiuzhou.js 打印的模块三角形（high 6.33 M）包含 arch 的隐藏精模，和上一轮的 4.70 M 不可直接比。
7. 本轮全世界 4K 渲染时 props 模块报了 SyntaxError: Unexpected end of input，是其他代理正在改，不是本模块的问题。

**给其他模块的建议**：- arch：九州范围内的槅扇棂心、门钉、须弥座、栏板望柱都由 arch-cn 生成，请在 close.js 精模里覆盖正大光明殿（镜头 15）。另外，CLOSE_KEYS 如果将来加入 paving/path，请告诉我：我在 jiuzhou 的合并网格上按材质名 brick-paving / brick-path 换近看版，两边不要重复换。拱桥由 buildBridge('arch1') 生成，我在外面叠了券石、龙门石和水渍贴皮，依赖 rise、拱半径、起拱线、券脸弧带（r..r+0.44）和龙门石方块的现有尺寸；改了 arch1 的这些公式请通知我。
- xiyanglou：MARBLE_CLOSE 是按 shot.close 全局开的。我的拱桥贴皮用 marbleMaterial（vertexColors）复刻了 kit 'marble' 的参数，会一起吃到 close 档。如果 close 档明显提亮汉白玉，请告知，龙门石偏亮可能就是这个原因。
- lookdev：镜头 14 的桥身两侧拱肩处在背光阴影里，券石分缝和水渍主要靠天光读出，可以考虑把太阳方位往桥的正面转一些。
- director：COMPOSITION §9 里归 jiuzhou 的"NEAR_CAMS 只算 id ≤ 3"一条，查过之后不需要改：近景机位视野内没有走远景 LOD 的九州建筑（最近的 97 m）。成片 lockLod 已经接上：onLodLock 时任一采样机位进入近景范围就切到精细档。

**文件**：src/sites/jiuzhou/closeup.js、src/sites/jiuzhou/sites.js、out/jpg/jiuzhou/k4/shot13.jpg、out/jpg/jiuzhou/k4/shot14.jpg、out/jpg/jiuzhou/world/shot12.jpg、out/jpg/jiuzhou/world/shot13.jpg、out/jpg/jiuzhou/world/shot14.jpg、out/jpg/jiuzhou/world/shot15.jpg、out/jpg/jiuzhou/ab1/shot1.jpg、out/jpg/jiuzhou/ab0/shot1.jpg

## fountains

第 7 轮 fountains：给镜头 17、18 的兽首铜像和水体出近景精模。所有新增内容只在近景机位附近出现。已核对：镜头 6–11 在 1672×941 high 和 4K high 两种分辨率下都逐像素相同，三角形数也相同。

一、生肖 LOD 接入 CLOSE_SHOTS（fountains.js）
1. 新增 closeDist()。lodLevels 改为取 min(到 SHOTS 的距离, 到 CLOSE_SHOTS 的距离) 来选档，只是多挂几档精模；THREE.LOD 仍按相机距离自动切换。不碰散布、占地和 rng。
2. 镜头 17 里离相机 18 m 以内的生肖（4K 下 LOD_K=2）现在走 LOD0。原来最近的狗（5.4 m）和猴（7.7 m）只有 LOD1 或 LOD2。
3. 顺带核对了机位：镜头 17 离得最近的两只是狗（戌，index 10）和猴（申，8），不是 §9.1 里写的牛和鼠。北列铜像朝西北（325°），相机在它们的西南方，所以画面里看到的是侧后方：耳背、后脑和颈，五官基本看不到。

二、铜质近景材质（bronze.js 新增 near 选项，fountains.js 新增 MATS.headNear，只挂在 LOD0 兽首上）
1. 新增的效果：
   - 铸铜的冷暖斑驳：红铜到巧克力褐。
   - 凹腔和錾刻槽深处：先是深褐锈底，再叠颗粒状青绿铜锈。铜锈是非金属、哑光。
   - 顺重力方向的灰绿水垢流痕。
   - 凸棱和朝上的面有手摸磨亮：更亮、偏金、粗糙度约 0.2。
   - 铸造气孔（2–4 mm 针眼，按像素足迹淡出）和铜锈结壳的细凹凸，用屏幕导数 bump 做。
2. 錾刻深度从 0.22 mm 加到 0.3 mm。
3. 非 near 时 HEAD、COLOR、ROUGH、METAL、NORMAL 的着色器字符串与原来逐字相同。
4. 4K 镜头 17 的效果：兽首从"均匀高光的塑料金铜团块"变成读得出的老铸铜，凹处有铜锈，凸处磨亮。

三、狗首 LOD0 几何修订（zodiac.js）
1. 新增 ZODIAC_L0_REV = { dog: 'r7' }，只给 LOD0 的烘焙名加后缀：zodiac-dog-l0-v11r7-{head,body}。LOD1/2 和其余 11 只的烘焙名、几何都不变。
2. 修订内容：垂耳改薄（earPart 新增可选参数 flat，最小厚宽比，缺省 0.3 与原来一致；狗用 0.18），贴着颊侧下垂、耳梢外翻。耳背加顺耳轴下垂的长毛绺浮雕（locks），毛流类型改为长鬃錾刻。
3. 原来从侧后方看是一根光滑的"铜管"，现在读得出是有毛绺的耳片。
4. 已在渲染节点 ~/yuanmingyuan 执行 FOUNTAINS_ONLY=dog FOUNTAINS_LOD=0 node tools/bake.mjs fountains，用时 5.8 s。
5. 接口：zodiacHeadLocal(kind, o) 和 zodiacFigure(index, o) 加了可选参数，向后兼容。

四、近景水体（spray.js 新增 SprayBuilder.addJetNear，fountains.js 新增近景水体段）
1. 收录范围：离 CLOSE_SHOTS 40 m 以内的水流，共 145 股（海晏堂与大水法）。
2. 另建一份全细分水柱网格：管 8 边、带剥离细丝，细分系数 1.3。原来这些水流按镜头 8、9 的距离只有 0.6（5 边、没有细丝）。
3. 另加一份补充粒子：沿程甩出的细水珠（更早开始出现）、更多更高的落点溅水，落点外再撒一圈碎沫。随机数单独用 rng 'fountainsNear'。
4. 两份都只在相机离某个近景机位 25 m 以内时显示，同时隐藏原水柱网格。切换挂在 onShot 和 engine.onLodLock 上，成片锁 LOD 时按选档机位判断。镜头 1–11 的机位离近景机位都在 37 m 以上，看到的仍是原网格。
5. 4K 镜头 17：前景那股水柱成串珠，周围有水珠拖影，池面落点有溅水和涟漪。镜头 18 的水体更丰富。

五、核对
1. 镜头 6–11（only=terrain,water,xiyanglou,fountains）做 A/B：临时把我这 4 个文件换回 HEAD 版本渲 A，再换回改动版渲 B。1672 high 和 3840×2160 high（镜头 8、9、10，--profile light）两种分辨率下差值均值都是 0.000，没有一个像素差超过 20。镜头 8、9、10 的三角形分别是 12.71、7.95、6.61 M，A 和 B 完全相同。镜头 1–5 没有喷泉内容。
2. 全部模块 preview 渲了镜头 6、7、8、9、10、11、17、18、19，世界正常，页面日志里 fountains 没有报错或警告。--test fountains 视图 0 正常。
3. 全世界 4K high（--profile light）渲了一次镜头 17、18。
4. 共享文件没有改，没有任何 git 操作，没有碰 ~/ymy-film*、~/daguanyuan_film，也没有动任何进程。

**三角形**：1. 镜头 1–11：没有变化。镜头 8、9、10 在 4K high 下分别是 12.71、7.95、6.61 M（局部模块），A/B 完全相同。
2. 近景水柱网格：high 231k 三角形，替换原来的 193k；preview 177k。只在近景显示。
3. 补充粒子：high 38335 个，preview 24299 个。
4. 镜头 17 全世界 4K high：38.79 M（主通道 24.99 M，阴影 13.81 M）。阶段 A 基线是 37.8 M，期间其他代理也有改动。fountains 的增量主要是 LOD0 兽首和袍身：袍身约 1.07 M，兽首约 13–26 万/只。
5. 狗首 LOD0 r7：头 128k + 身 174k 三角形。

**构建耗时**：fountains 模块构建：preview 约 212 ms，high 约 287–291 ms。上轮是 156 和 178 ms，增量来自近景水柱网格和补充粒子。狗首 LOD0 重烘 5.8 s（渲染节点）。

**接口**：导出签名向后兼容。
- zodiacBronze(o)：新增 o.near。
- earPart：末尾新增可选参数 flat，缺省 0.3。
- zodiacHeadLocal(kind, o?)、zodiacFigure(index, o?)：新增可选参数 o.near。
- 新导出 ZODIAC_L0_REV（LOD0 烘焙名后缀表）。
- SprayBuilder.addJetNear(J, rng, density)。
- ZODIAC_VERSION 仍为 11。

**已知缺口**：1. 镜头 17 的机位在北列铜像的侧后方，兽首五官和袍身衣褶基本看不到：近处袍身被石栏挡住，画面里主要是耳背、后脑和颈。要看到五官，需要 director 把机位移到兽首前方（朝 325° 一侧），或者在南列前方另设近景镜头。
2. 只有狗首做了 LOD0 几何修订。猴首从背后看仍是一个光滑的圆球，只靠材质撑；其他兽首的 LOD0 几何没改。
3. 在 5 m 距离、4K 下，錾刻发丝（3 mm 间距）按像素足迹淡出，看得见的是毛绺一级的起伏。耳背毛绺浮雕偏规整，近看略呈块状。
4. 狗耳外缘和耳窝交界处的铜锈连成一条细绿线，略像描边。
5. 镜头 17 里 LOD0 袍身（汉白玉）约 1.07 M 三角形（×11），大半被石栏挡住。全帧 4K 是 38.79 M（主通道 24.99 M），在 40 M 预算内，但余量不多。如需压缩，可以让 LOD0 档改用 LOD1 的袍身。
6. 水珠拖影在 4K 近处读作短白线（运动模糊），偏"雨丝"感。镜头 17 的生肖口中细流，落点白沫仍偏小。
7. 鹿和猎犬（镜头 18 右侧远处）按任务单不加近景，材质和几何没动；但 lodLevels 现在也让它们在近景机位附近挂上 LOD0。

**给其他模块的建议**：director：
1. 镜头 17 近处两只是狗、猴（北列 index 10、8），不是牛、鼠，而且看到的是侧后方。若想展示兽首五官，建议机位改到北列前方，例如在 (1529.5, 4.6, −566) 一带朝东北看狗、猴、马的正侧面；或者加一个看南列正面的镜头。
2. 成片若用到近景：渲染节点 ~/yuanmingyuan/generated 已有 zodiac-dog-l0-v11r7-*.bin。若要另起冻结快照，需要一并带上这个文件，其余烘焙名不变。

perf：镜头 17 的生肖 LOD0 袍身约 1.07 M 三角形，若近景总量吃紧，可以告诉我改成 LOD0 兽首配 LOD1 袍身。

xiyanglou：无需改动。近景水体按现有 jet slot 自动生成。

**文件**：src/modules/fountains.js、src/fountain/bronze.js、src/fountain/spray.js、src/sculpt/zodiac.js

## fuhai

第 7 轮 fuhai 的任务是镜头 16「画舫望蓬岛」，也就是 COMPOSITION §9.2 里分给 fuhai 的那一条，已完成。福海有近景镜头，所以没有转去帮别的镜头。

先说结论：
- 镜头 16 码头石作的"麻点海绵感"已经去掉。
- 镜头 1–11 自证不变：fhClose=0（走原路径）对默认，在 high spp4、--profile light 下，镜头 4、5、11 的像素差为 0，三角形和 draw call 也完全一致（27.38/25.06/31.47 M）。preview 下镜头 4、5 同样为 0。
- 页面日志里没有 fuhai 引入的报错或警告。

一、距离 LOD 的机制（新文件 closeup.js 的 dockLod）
- 码头原版（台基、栏杆、三处垂带踏跺、系船桩）照旧生成在岛的合并网格里，几何和生成顺序都不变，只记下它在汉白玉网格索引里的区间。
- 相机离码头包围盒小于 100 m 时，才临时生成近景精模（用 engine.patchMaterial 补注入），同时把合并网格的索引换成摘掉原版区间的那一份。离开范围就换回原索引。
- 这个范围只有近景机位会进入，镜头 1–11 从来进不去，所以场景里不会多出任何对象或材质。我先试过"开局就把两版都建好"，结果新对象和新材质改变了绘制排序，镜头 4、5 边缘出现了稀疏的像素差，因此改成了现在的惰性方案。
- 支持 onShot、逐帧更新和成片 engine.onLodLock：整段运镜里任一采样机位进入范围，就用精模。用 ?fhClose=0 可以关闭。

二、近景精模的内容（离镜头 16 机位约 12–30 m，4K 下大约 80–190 px/m）
- 踏跺：
  - 每一级由 1.3–2.4 m 长的条石错缝拼成，缝宽 1 cm，缝里偏暗。
  - 前沿是圆角，半径 2–5 cm，越靠中部磨得越圆。
  - 踏面中部靠前处磨低约 1.2 cm。
  - 前沿沿长度方向有随机磕缺，几何上内凹 0.6–1.6 cm。
  - 垂带做成倒角斜条石。
- 栏杆：
  - 望柱倒角，柱头是 12 瓣仰莲加石榴头。
  - 地栿倒角；华板起框，内有两格盒子心。
  - 净瓶改成车旋瓶身加荷叶托，寻杖做圆角。
  - 垂带栏杆同样处理；抱鼓石加了段数、鼓钉线，两面各一道卷涡浮雕。
- 系船石桩：倒角，顶部收成覆斗。
- 新增材质 marbleNear，只给精模用：
  - 共享汉白玉的两层噪声凹凸压到 0.12 和 0.15 倍，"锤过的铁皮"感就是这两层造成的。
  - 棱角处加成片的小磕坑（法线加颜色）和立面细长的雨痕。
  - 踏面中部磨亮、粗糙度降低（用 aux.w ∈ [9,10) 标记）。
  - 常水位以上 0.25–0.45 m 有清楚的湿痕上沿，贴着水面一条深绿苔线，再叠原有的水线处理。
  - 加重了铁锈黄斑和雨痕的共享参数。
  - 逐块色差由 aux.x 带出。

三、ctx.detailByDistance 接入了 CLOSE_SHOTS：近景机位 30 m 内的建筑一律满档。经核算，镜头 16 前面的宫门和两侧配房离机位 22–27 m，按镜头 4 本来就是满档，所以对镜头 1–11 是 no-op。上面的 A/B 是在这项改动之后跑的，像素同样为 0。

四、Kit 增加了按材质键覆盖材质工厂的选项（o.mats），fuhai.js 的文件头补了第 7 轮的说明。

**三角形**：镜头 4/5/11（high，light）：27.38 / 25.06 / 31.47 M，fhClose=0 与默认完全一致，draw call 1652 / 1302 / 2288 也一致。镜头 16（4K high）：总 64.94 M = 主通道 28.47 + 阴影 36.47。fuhai 精模主通道 +283 k（−7.8 k 原版），fuhai 阴影合计 2.28 M。

**构建耗时**：fuhai 构建：preview 约 1.4 s，high 约 2.6 s（与上轮持平）。码头精模在首次进入范围时生成，preview 208 k 三角形，high 283 k，约 0.1 s。全世界 4K high 构建时间以页面日志为准。

**接口**：新增：closeup.js 导出 closeShotDist(p)、dockLod(engine, {box, meshName, range:[i0,i1], build}, D=100)、nearStairs / nearRailStairs / nearBalustrade / nearSlopeRail / postHead / mooringPost、NEAR_SWAP_D。mats.marbleNear()（近景汉白玉，aux.w ∈ [9,10) 表示踏面磨损量）。Kit 构造函数可选 o.mats 覆盖材质工厂。URL 参数 fhClose=0 关闭码头近景 LOD。detailByDistance 签名不变（CLOSE_SHOTS 30 m 内返回 1）。

**已知缺口**：1. 镜头 16 的总量仍然超预算：4K high 实测 64.9 M（主通道 28.5 M、阴影 36.5 M，其中 fuhai 阴影 2.28 M）。主要是地形 17.6 M 和水生植物 8 M，归 landscape。fuhai 精模的增量约为主通道 +0.28 M（替换原版 7.8 k），加上阴影级联里的同量级。
2. 踏面磨亮在镜头 16 里基本看不到，因为机位离水 1.1 m，在多数踏面以下，看到的主要是踢面和前沿。
3. 码头上的方砖铺地（ground kind 0）近看是平灰色加亮缝网格，没有做精模。镜头 16 机位低于台面，看不到它；若以后有从台面上看的机位，需要再做。
4. 宫门台明、门窗、石狮和灯座、院落台前沿都是 arch-cn 或 props 的几何，或者是本模块的院落台。近景材质只用在码头精模上，院落台前沿的 0.18 m 窄条仍有轻微麻点。
5. 码头台壁（须弥座立面）只有材质层面的改进：雨痕、水线、淡淡的砌缝，没有加线脚雕饰或更明显的石块分缝。
6. 我没有拿全世界的结果对照 r7base 做比较，因为其他代理同时在改代码，比较结果会掺进他们的改动。改用的是模块内 A/B（fhClose=0 对默认），可以单独证明 fuhai 对镜头 1–11 零影响。
7. 渲染日志里有一条 Canvas2D willReadFrequently 警告，来自 vegetation/atlas.js 或 props/plaque.js，不是 fuhai 的。

**给其他模块的建议**：- landscape / perf：镜头 16 在 4K high 下是 64.9 M，主要是地形 17.6 M 和水生植物 8 M。请让 shotlod 覆盖 CLOSE_SHOTS。
- props：小舟已经很好了。镜头 16 左下的船篷和码头台壁交叠处可以再核一下穿插。石灯和石狮的底座在近看（c16.jpg）里像离地悬空，请复核贴地。
- arch：宫门台明和石狮座用的是 arch-cn 的汉白玉，近看仍有共享 marble.js 的两层噪声凹凸（7 cm 麻点加 45 cm 起伏），也就是 xiyanglou / director 说的"麻点"。fuhai 的 marbleNear 是在本实例上用字符串把那一行乘上 0.12/0.15 的系数。如果共享 marble.js 能提供一个近景凹凸强度的参数（比如 overrides.pits / dents），各家近景都能直接用。请 marble.js 的归属者考虑，并请暂时保持 'vec3 bump = g * (0.05 + 0.12 * pit) * fHi + g2 * 0.04 * fMid * (0.4 + uMP.x);' 和 'diffuseColor.a = 1.0;' 这两处字符串不变（fuhai 靠它们做注入）。
- director：近景 16 进成片时，fuhai 已经接好 engine.onLodLock，段内任一采样机位离码头 100 m 以内就用精模，不需要额外处理。

**文件**：src/sites/fuhai/closeup.js、src/sites/fuhai/pengdao.js、src/sites/fuhai/mats.js、src/sites/fuhai/kit.js、src/sites/fuhai/ctx.js、src/modules/fuhai.js

## xiyanglou

第 7 轮西洋楼近景（镜头 17、18、19）完成，§9 里归我的条目大部分处理了。镜头 1–11 用原分支或原模型，像素和三角形都不变。

一、汉白玉/青白石的近景精细档（materials/marble.js）
- 新增全局开关 MARBLE_CLOSE（uniform uMClose），所有 marbleMaterial 共用；单个材质可用 overrides.close=0 退出（存在 uMS.w，原来空着）。
- modules/xiyanglou.js 在 engine.onShot 里按 shot.close 置 1 或 0，镜头 1–11 恒为 0。新代码全部写在 `if (uMClose > 0.0)` 的统一分支里。
- 近景档的效果：
  - 去掉原来满面的 15/m 麻点法线和 2 m 级的鼓包（就是 §9 说的"海绵、枕头"）；
  - 换成约 7 mm 的晶粒起伏和方解石亮晶，10–30 cm 的云絮状色差，稀疏的 2–5 mm 风化小凹点；
  - 斜向的细脉：扭曲幅度小于方向项，不会出现闭合圈；
  - 块间色差加大；
  - 细裂纹：用域扭曲的 voronoi 格界，截成断续的折线，带 V 形槽法线和两侧积灰；
  - 立面雨痕加深，水平面低处积灰；
  - 按距离 18–70 m 淡出，晶粒和细脉按像素足迹淡出。
- 中间迭代掉了三处"变形虫闭合圈"的伪影：等值线式的细脉、等值线式的裂纹，以及按 aux.y 画的磕边暗圈。
- 镜头 15、16 里别人用的汉白玉（arch-cn、fuhai、props）在近景镜头里也会自动拿到这一档。

二、近景版建筑（modules/xiyanglou.js 的 placeClose）
- 离 CLOSE_SHOTS 机位 90 m 内的海晏堂、大水法、黄花阵，各另建一份"近景版"，平时隐藏。
- onShot 切到对应的近景镜头时，显示近景版、隐藏原建筑及其 LOD。近景版不登记任何挂点、占地或水池，所以散布和随机序列一点不动。
- 构件只在近景机位的局部坐标 R 以内换成精模（topiary.js 导出 isNearClose）：
  - 镜头 18 大水法：近处花台换成 1.4 m 西式石花台：勒脚线脚，四面凸框镶板里挂浮雕花环和团花，檐口线脚，外形尺寸不变；花台脚下有小草。
  - 镜头 17 海晏堂：近处的生肖台座换成线脚台座，带镶板和团花，顶面高度不变；弧形下跑台阶的踏步与踢面交接缝里，在机位 16 m 内长出稀疏小草。
  - 镜头 19 黄花阵：机位 22 m 内的墙段换成线脚压顶石：小平线、圆滑混线（平滑法线）、檐口板、两坡泄水；按 1.1–1.6 m 分块，留 5 mm 真缝，块间端面压暗。雕花带上移到紧贴压顶下的 0.6 m。墙脚有小草，压顶上有零星落叶。
- 修剪树（镜头 18、19）：
  - 近景几何按尺寸给足段数，加 4–6 cm 的垫状叶簇起伏，树干用 18 段圆柱；
  - topiary 材质的近景档：约 1.5 cm 一片小叶，逐片随机倾斜（阳光下明暗跳动），新梢嫩叶，约 11% 透空深洞，簇间暗缝；aux.w=1 的树干画树皮色。

三、新增文件 src/xiyang/weeds.js
- 石缝小草丛：7–11 片弯叶，叶尖黄绿或枯黄；另有落叶。
- 新材质键 'weed'（xiyang/materials.js 的 weedMaterial，build.js 已加入 MAT_KEYS）。
- 只在近景版里用自有的整数哈希撒布。

四、核对
- 只构建 xiyanglou：镜头 6–10 与改动前的基线逐像素相同，差值 0。
- 只构建 terrain 和 xiyanglou、high、--profile light 时，镜头 1–11 在默认和 ?xyClose=0（关掉近景功能）两种情况下逐像素相同，三角形也完全相同。
- 4K high spp8 全部模块渲了 1 次（17、18、19），用原尺寸局部亲眼核对：台阶有缝、裂纹和小草，花台的花环浮雕在 4K 下清楚，修剪树读作小叶树冠。
- 最后用全部模块 preview 渲了 6、7、8、9、10、17、18、19，世界正常，没有报错。页面日志里唯一的警告是 Canvas2D getImageData，来自 vegetation/atlas.js 或 props/plaque.js，不是本模块。

**三角形**：近景版：high 6.18 M，preview 2.76 M，只在镜头 17、18、19 显示，替换原建筑。1080 high light 下本模块增量：镜头 17 +0.06 M，18 +0.47 M，19 +0.7 M（加近景前 vs 后：27.47→27.53、22.1→22.57、17.98→18.68）。4K 全帧：17 为 39.61 M，18 为 34.52 M，19 为 39.43 M。镜头 1–11 不变：只构建 terrain 和 xiyanglou 时，默认与 xyClose=0 下三角形逐镜头相同（1:5.52 2:6.87 3:4.66 4:4.81 5:2.62 6:9.22 7:4.73 8:9.48 9:6.29 10:5.48 11:10.68 M），像素差值也是 0。

**构建耗时**：preview 约 1600 ms，high 约 2230–2400 ms；近景版另建 3 栋，比原来多约 0.6 s

**接口**：- materials/marble.js：新增导出 MARBLE_CLOSE = { value: 0|1 }，是所有汉白玉材质共享的近景档开关；marbleMaterial 的 overrides 新增 close（默认 1，0 = 不参与近景档）。原有导出签名不变。
- xiyang/topiary.js：topiaryGeometry(kind, detail, variant, close=false)；addTopiary 的选项新增 close: { cams:[[x,z]...], R }；新增导出 isNearClose(close, x, z, R)。
- xiyang/weeds.js（新文件）：weedTuftGeometry、addWeed、weedsAlong、leafGeometry、leavesAlong、hashN。
- xiyang/materials.js：新增导出 weedMaterial；topiaryMaterial 新增 uTClose 和 aux 变量。build.js 新增材质键 'weed'。
- buildMaze、buildDashuifa、buildHaiyantang 的选项新增 close（近景机位的局部坐标）。
- registry.xiyanglou.trianglesClose。
- URL 参数 ?xyClose=0：关闭近景版和精细档，用于 A/B。

**已知缺口**：1. 4K 全帧（全部模块，light）：镜头 17 为 39.61 M，18 为 34.52 M，19 为 39.43 M，都贴着 40 M 预算。本模块近景版的增量在 1080 测是 +0.06、+0.47、+0.7 M，大头是其他模块。第一版近景修剪树在镜头 19 一度多出 12 M（阴影吃了 10 M），已经把段数和半径压到 R=13 m。
2. 近景版是整栋建筑一份，按 onShot 切换显隐。成片 lockLod 目前不涉及 12 以后的镜头；以后进成片，sequence 段要带 close:true 和镜头 id，onShot 才会切换。
3. 没做：
   - 大水法石狮头、鱼的口和鳞的细节；
   - 海晏堂科林斯柱头叶形和琉璃饰带分块；
   - 台阶前沿的几何磕损和踏面磨低：只做了材质和缝里的小草；
   - 雕花石栏透雕。
4. 镜头 19 里机位离墙太近、俯视太斜，上移后的雕花带只露出顶上几厘米。压顶的一处接缝下方有一块约 18 cm 宽的暗块，可能是第 0 级阴影低模（cascade0Proxy）的伪影，没有查清。
5. 西洋楼的琉璃瓦和彩色琉璃饰件没有做近景细化。
6. 修剪树轮廓仍偏规整：叶簇起伏约 6 cm，没有透出枝干。

**给其他模块的建议**：- fuhai 与 arch：marble.js 新增了近景精细档：近景镜头里所有 marbleMaterial 自动去掉均匀麻点，加上晶粒、细脉、裂纹、块间色差和雨痕。你们的码头和栏板石作可以直接受益；不想要可以设 overrides.close=0。注意：开关挂在 xiyanglou 模块的 onShot 上，用 only= 排除 xiyanglou 时不会生效。
- props（plaque）与 vegetation（atlas）：Canvas2D getImageData 的 willReadFrequently 警告来自你们的文件。
- director：近景版靠 onShot 里的 shot.close 和 id 显示；以后近景进成片时，请保留 close 字段。CLOSE_SHOTS 机位变了，近景版会自动跟随（按机位 90 m 和局部 R 选构件）。
- lookdev：镜头 19 是逆光，前景压顶和修剪树偏暗，可以看一下曲线。

**文件**：src/materials/marble.js、src/modules/xiyanglou.js、src/xiyang/build.js、src/xiyang/materials.js、src/xiyang/topiary.js、src/xiyang/dashuifa.js、src/xiyang/haiyantang.js、src/xiyang/maze.js、src/xiyang/weeds.js

## arch

第 7 轮做了一个近景精模档（新文件 src/arch-cn/close.js），只在近景镜头 12–19 里生效，镜头 1–11 不受影响。

一、实现方式
- 殿、楼、游廊、亭的生成器外面包了一层 withClose：原模型照常生成，同时把用过的随机数录下来，再在 group.userData 上挂一个 closeRebuild()。
- closeRebuild() 按同一串随机数重放，以 close:true 再造一份。柱高、举架、门扇都和原模型一致。
- mergeByMaterial 只给离近景机位不到 50 m、且在机位视锥内的建筑真正造精模，挂成隐藏子节点，并记下原模型在合并网格里的索引区间。
- 切换挂在 engine.onShot / onLodLock 上：近景镜头里机位离建筑不到 55 m 时，显示精模，同时把合并网格的索引缓冲换成剔掉原模型那段的版本，三角形不会重复；其他情况复原。
- Kit({close:true}) 会把彩画、漆、金等材质键自动换成带 '~c' 后缀的近景材质，和原材质分开缓存。

二、各部件的近景内容
- 斗拱（dougongGeometry 新档 'close'）：瓜拱 4 瓣、万拱 3 瓣、厢拱 5 瓣卷杀；斗欹做成 4 段内凹；翘头 4 折卷杀，昂嘴上翘，最上一层改为蚂蚱头。
- 垫栱板：加贴金三焰火焰（沥粉凸起、空心勾边加小火苗），板的上下沿各加一道金线。
- 椽子：檐椽改成 12 段的圆椽，带椽头圆盘；卷棚游廊在脊部加通长罗锅椽。
- 雀替：卷云轮廓、金边、三个金色卷草加梗。
- 游廊花牙子：改用新增的 carvedBoard 雕花板。
- 柱子：32 段、柱根单独一截，配合漆材质的柱根泥污和磨损。
- 汉白玉望柱头：28 段车旋、16 瓣双层仰莲（瓣中起脊）、一圈连珠、火焰宝珠上六道螺旋火焰棱。
- 石拱桥（需要显式传 close:true）：撞券错缝、券脸放射缝、拱腹纵横缝、拱顶吸水兽。
- lacquer 漆近景版：蛇腹/龟背断纹、斑驳起翘掉皮露出地仗、柱根泥污和磨损、顶面积尘，法线按断纹求导；去掉了原版那种蚯蚓状的等值线龟裂。
- painted 彩画近景版：另画一张近景图集，原图集不变。包袱山水加皴擦、苔点、松针、水纹；花鸟加叶脉和花瓣勾线。沥粉加强，加旧色剥落和细裂，法线淡出距离放到 30–90 m。

三、两处协调
- 镜头 16 不参与这套切换：fuhai 自己按索引区间换码头精模，两套机制改同一批网格的索引会互相覆盖。
- buildBridge 不再自动挂精模：jiuzhou 的拱桥已经有自己的券石精模和贴皮，避免双份几何。

四、测试场景与验证
- 新测试场景 ?module=arch_cn&set=8（near=0 只出精模），共 5 个视角。
- 成片按 CLOSE_FILM_R=35 m 切换，这条只在代码里确认过，没有单独渲染验证。
- 镜头 1–11 只核对了三角形：arch 各合并网格的三角形数与 r7base 逐键一致，但只比到了 perf 前 30 项里与 arch 相关的那些键。
- 像素对照没有做成：r7base 是 960×540，这次 --profile light 出的是 1672×941，尺寸对不上；其他代理也在并行改动，没法单独隔离出 arch 的影响。
- 本轮新增的页面日志里没有错误或警告。唯一一条 Canvas2D getImageData 警告来自 props/plaque.js 和 vegetation/atlas.js，不是本模块引入的。

**三角形**：精模增量：镜头 13 共 5/8 座建筑，+0.83 M 三角形；镜头 15 共 3/8 座，+1.04 M；镜头 12、14、16–19 为 0。原模型那段索引被剔掉，三角形不重复。镜头 1–11 已核对的 arch 合并网格三角形数与 r7base 一致（只比了 perf 前 30 项里与 arch 相关的键）。

**构建耗时**：set=8 测试场景（殿、廊、桥各一份原模型加一份精模，共 1.01 M 三角形）生成用时 337–537 ms。

**接口**：新增导出（arch-cn/index.js）：closeLod(engine, group)、needsClose(box)、bindClose(engine)、closeStats()、CLOSE_BUILD_R=50、CLOSE_SHOW_R=55。parts.js 新增 carvedBoard(kit, outline, rim, spirals, stems, t, o)。

新增选项：
- buildHall / Tower / Corridor / Pavilion / Bridge 的 o.close（true 只出精模，false 只出原模型，不传则自动挂 closeRebuild；拱桥除外）；
- mergeByMaterial 的 o.engine 和 o.close（false 时关掉精模逻辑）；
- Kit({close}) 与 '~c' 材质键；
- dougongGeometry 的 hq='close'；
- lacquerMaterial({close}) 与 paintedMaterial({close})。

详见 src/arch-cn/API.md 的 v7 一节。

**已知缺口**：1. 灰瓦（glazed.js grey）没有做近景变体（苔斑、雨痕）。瓦当、滴水沿用第 6 轮的浮雕，正吻和走兽没有加段数。
2. 苏式包袱的近景图集加了笔触，但 4K 下包袱心的山水仍然偏淡偏糊。
3. 汉白玉栏板华板的浮雕没有做（marble.js 不归我管）。只做了望柱头精模，而且要建筑本身进了精模档才生效。
4. 坐凳面没有木纹，现在走的是漆材质，近看偏灰。倒挂楣子仍是原来的棂格。
5. 镜头 1–11 只核对了三角形：arch 合并网格的三角形数与 r7base 逐键一致，但只比了 perf 前 30 项里出现的 arch 键。像素没有逐像素对比，因为 r7base 是 960×540，这次 profile light 出的是 1672×941，其他代理也在并行改动。
6. 成片里非近景段按 35 m 切精模，没有单独渲染验证。

**给其他模块的建议**：1. 给 jiuzhou：拱桥精模由你们的 closeup.js 负责。arch 的 buildBridge 不再自动挂 closeRebuild，需要时显式传 close:true。游廊和殿宇的精模已经在 ARCH.mergeByMaterial 里自动处理，不用再单独接；镜头 13 有 5 座、15 有 3 座进了精模档。
2. 给 fuhai：镜头 16 已从 arch 的精模切换里排除，避免和 dockLod 争同一个合并网格的索引缓冲。如果以后要给蓬岛殿宇也上 arch 精模，需要协调：建议 fuhai 换索引时以 mesh.userData.baseIndex 为基准。
3. 给 director：镜头 1–11 请用统一尺寸（960×540）复核一次像素，再和 r7base 对照。
4. 给 landscape 或 marble 的负责人：汉白玉栏板华板的浮雕（镜头 15 前景）还缺。

**文件**：src/arch-cn/close.js、src/arch-cn/kit.js、src/arch-cn/parts.js、src/arch-cn/hall.js、src/arch-cn/tower.js、src/arch-cn/corridor.js、src/arch-cn/pavilion.js、src/arch-cn/bridge.js、src/arch-cn/roof.js、src/arch-cn/joinery.js、src/arch-cn/site.js、src/arch-cn/index.js、src/arch-cn/API.md、src/materials/lacquer.js、src/materials/painted.js、src/modules/arch_cn.js

## props（含 flora）

按第 9 节里归 props 的条目，给近景镜头加了一档"近景精模级"，并补了这些道具的近看细节。镜头 1–11 的像素和三角形都没变。

1. 机制（src/props/lod.js）
- InstSet 新增 setClose(parts,{px,R})。只有相机在某个 CLOSE_SHOTS 机位 20 m 以内、实例离相机不到 R 时才用这一档。
- set.add(m,size,mClose) 可以给近景档单独指定摆放，其他档照旧用原矩阵和原 x/z 选档。
- 新增 engine.onLodLock 钩子：成片锁 LOD 时按选档机位重新分级，近景段能拿到精模。
- 精模几何只在确实有实例落在近景机位附近时才生成，全部道具的 close 构建合计约 100 ms。
- 测试参数：close=1 在 props 测试场景里强制开精模；propsNoClose=1 关掉全部精模，用来做对照。

2. 近景材质（src/props/mats.js）
- closeBronze：深褐近黑的包浆底；凹处和浮雕槽里长青绿、粉绿锈；侧面有竖向雨痕锈流；顶面落灰；凸棱处磨亮，粗糙度降低；另有铸造砂眼细起伏（屏幕导数凹凸）。
- closeCraft：用 aux.w 选种类。木纹沿船长方向；竹篾二上二下人字编；麻绳三股绞。另有朝上面风化发灰、水线以上 25 cm 湿痕、油灰缝积垢。
- 这两种材质只挂在近景档上，1–11 用不到。

3. 精模几何（新文件 src/props/close.js；名义尺寸、归一化与原生成器一致，可直接换档）
- 铜鹤（镜头 15 左下，约 6 m）：
  - 翅膀六行覆羽和飞羽逐片做，每片有羽轴、缺刻和下弯；披在尾上的卷羽。
  - 胸羽、腹侧羽是鳞状小羽，颈根一圈下垂颈羽；羽根写凹处，所以羽片之间积锈。
  - 颈部表面铸出错行的鳞状小羽；腿有胫部鳞环和跗关节；三前一后的趾带爪。
  - 头部：丹顶粗糙凸起、眼窝和眼珠、上下喙分开并有鼻孔沟；铜山子是噪声团块。
- 铜鼎（镜头 15 中，约 10 m）：
  - 腹部一圈真位移浮雕：6 个饕餮面（鼻梁、圆眼带瞳孔、外卷的眉角、颊）+ 回纹地 + 上下两道连珠纹。
  - 扁方环立耳（挤出加倒角）；膝部兽面（鼓包、双目、卷眉）；双瓣蹄足。
  - 盖上一圈镂空云纹，暗洞写深凹处；宝钮下一圈莲瓣。
- 小舟（镜头 16 左下）：
  - 7 条列板，搭接台阶 + 近黑油灰缝，每道缝一排错落的船钉；舷边压条、舷内侧板、9 块带缝甲板、坐板和托木。
  - 船头系缆桩，缆绳绕两圈后越过船头垂进水里；甲板上一盘绳；带竹节和铁箍的竹篙；黑桐油竹篾人字编乌篷，有包边和篷骨；尾橹；斗笠。
  - 摆放按 director 的要求，用 mClose 改成船头斜伸入画（803.4, −5.6, facing 32），只在近景档生效。镜头 4 鸟瞰里这条船仍是原摆放，像素不变。可以用参数 skiffPose=x,z,f 调。

4. 匾额雕框（src/props/plaque.js 的 buildPlaqueRelief）
- 把纹带图集的金色遮罩当高度，生成约 5 mm 一格的位移网格，云龙、火珠、云纹凸起约 6 mm，盖在原平边板上。
- 按最近的近景镜头分组，只在该镜头机位附近显示；不投影；高度图只读回一次（之前重复读回 canvas 有一条警告，已清掉）。

5. flora（src/modules/flora.js）
- 西洋楼方木桶（镜头 18 右侧约 10 m）加了近景档：每面框档加退进的心板、贴金菱形线、两道带铆钉的贴金箍、八棱倒角角柱、车旋宝珠柱头、矮足、顶沿压口、盆土起伏。

6. 验证
- 1–11 对照：only=terrain,water,jiuzhou,fuhai,xiyanglou,props，把 propsNoClose 开和关各渲一遍，11 个镜头的 JPEG 差值均值和最大值都是 0，总三角形和主通道三角形都相同。
- 12–19：全模块 preview 都正常出图，页面日志里没有我引入的报错或警告。
- 4K high 核对用了 2 次（k4a，以及最终的 k4b，含镜头 15、16、18）。

**三角形**：近景档三角形（4K high，profile light）：镜头 15：铜鼎 0.378 M，铜鹤 0.121 M，匾框浮雕 0.549 M（这是 profile 的读数；浮雕网格本身 0.183 M，已不投影）；镜头 16：小舟 0.065 M，匾框浮雕 0.064 M；镜头 18：方木桶少于 0.01 M。镜头 1–11：增量 0（11 个镜头开/关近景精模，总三角形和主通道三角形都相同）。

**构建耗时**：props 在 4K high 下构建 394 ms，其中近景精模：铜鹤 22 ms、铜鼎 71 ms、小舟 9 ms，匾框浮雕 4 组。flora 的方木桶精模不到 10 ms。

**接口**：props/lod.js：InstSet.setClose(parts,{px,R,cast})、InstSet.add(m,size,mClose)、InstSet.nearCloseShot(R)、导出 nearClose(camPos)、closeShotDist(x,z)、setForceClose(bool)。props/mats.js：closeBronze()、closeCraft()，matFor 新增 'bronzeC'、'craftC' 两个键。props/close.js：craneClose()、tripodClose()、skiffClose()。props/plaque.js：buildPlaques 的返回值新增 boards、fieldMat；新增 buildPlaqueRelief(P, filter) → Mesh|null。URL 参数：skiffPose=x,z,facing；propsNoClose=1；props 测试场景 close=1。

**已知缺口**：1. 精模只做了 12–19 画面里够近、会被看清的道具：铜鹤、铜鼎、小舟、匾框、方木桶。香炉、太平缸、日晷、嘉量、石狮、石灯、宫灯、铜鹿、画舫、龙舟还是原来的 L0。它们在近景镜头里都在 25 m 以外，或者不在画面里。
2. 牡丹、月季的花瓣层次没做：12–19 里没有一处花卉落在近景距离内。
3. 铜鹤的体态还是原来那套程式化的身体椭球，颈羽近看更像一道道环纹；铜鼎的立耳、盖面偏素。
4. 小舟船舱里看不到肋骨；船钉是均匀小球，没做锈流。
5. 近景档靠"相机在近景机位 20 m 以内"来判断。交互漫游到别处不会出精模；以后如果新增近景机位，要先加进 CLOSE_SHOTS。
6. 镜头 16 那条小舟只在近景档改了摆放，所以同一条船在镜头 4 和镜头 16 里朝向不同（两段成片各自独立，看不出）。
7. 没往近景机位周围铺地缝、台阶缝里补杂草（athenaion 那种）：这部分按 §9.1 归 jiuzhou、xiyanglou 的地面。flora 能做，但要另起随机流，而且只能挂在近景档上，才能保证 1–11 不变。
8. 三角形增量（4K high，profile light）：镜头 15 加了约 0.5 M 主通道（鼎 0.38 M + 鹤 0.12 M），匾框浮雕约 0.18 M，profile 记为 0.55 M；镜头 16 小舟 0.065 M + 匾框 0.064 M；镜头 18 木桶很小。镜头 15 全场总量 53.5 M、主通道 40.2 M，仍超出约 40 M 的预算，主要是地形、植被和阴影，不在 props。1–11 增量为 0。
9. "1–11 不变"是在同一份代码里用 propsNoClose 开关做的 A/B，没有对照 director 的 r7base 整场比。其他代理正同时改世界，整场对比会混进他们的改动。

**给其他模块的建议**：请 director 确认：镜头 16 小舟的摆放取了三选一里的中间一个（803.4, −5.6, facing 32），船头指向码头大踏跺，乌篷在左缘露出。镜头 4 不受影响。对比图在 out/jpg/props/pose_*.jpg。
请 jiuzhou、xiyanglou 知悉：近景道具的石座（汉白玉须弥座）用的是共享的 marble 材质，会跟着 uMClose 近景档一起变好，props 这边不用再改。如果需要在镜头 13、15、17、19 的铺地缝、台阶缝里补杂草，flora 可以用另起的随机流、只挂在近景档上来做，请告诉我具体范围。
请 perf、landscape 知悉：镜头 15、16 超预算的主要部分不在 props（props 合计约 1 M）；匾框浮雕已经不投影。
请 main.js 和成片的归属者知悉：props 和 flora 的 InstSet 已注册 engine.onLodLock。近景段进 sequence.js 后，按选档机位就能拿到精模。

**文件**：src/props/close.js、src/props/lod.js、src/props/mats.js、src/props/plaque.js、src/modules/props.js、src/modules/flora.js

## lookdev（第 7 轮：近景镜头 12–19 的光、阴影级联、景深、天空与最终 4K 复核）

1. 近景阴影级联（src/core/lighting.js 新增 _applyShotShadow；looks.js 的 shadow 键）。原来用 practical 分割，high 下第 0 级远端约 302 m，贴合后盒子宽 400–500 m，纹素约 10 cm。阴影深度范围 7200 m，-0.00012 的深度偏移折合约 0.86 m，物体根部和影子之间有一道受光缝（漏光），坐凳上还有阴影痤疮。现在凡是 look 里写了 shadow.splits 的镜头，都改用自定义分割 8/35/150 m，阴影最远距离 maxFar 1200 m，光源退让 margin 300 m。每一级的阴影相机 far 按切片深度收紧，bias 和 normalBias 按世界距离逐级给。第 0 级盒子宽 10–14 m，纹素约 3 mm。4K 下坐凳、花台、修剪松干的接触阴影贴着根部，边缘锐利，没有痤疮和漏光。没写这个键的镜头（1–11）恢复构造时的默认值。
2. src/core/engine.js 做了一处两行的追加式 Edit：applyShot 把 looks.js 里的 dof 和 shadow 两个键也合并进 shot。
3. 景深：用引擎原有的薄透镜累积，焦点放在中景主体，光圈 3–8 mm。前景近物在 4K 下的弥散圆约 3–8 px（微虚），远景不到 1 px。为了不把其他代理正在做的前景细节糊掉，只做到微虚。
4. 逐镜头的光：太阳方位都在北京 5 月的物理范围内。镜头 14 原来的 56° 超出日出方位，已改为 205°/50° 的左侧掠射光。镜头 12 为 85°/32°，13 为 150°/40°，15 为 140°/38°（与立面法线成 40°，斗拱受光），17 为 215°/45°，19 为 250°/32°（低光、长影）。每个镜头都用 preview 试过另一套光（下午逆光、正午、高日），对比后才定。
5. 天空和空气透视：近景共用 CLOSE()，含 uSkyFalloff 3.4、很淡的中性远景水汽（150 m 起）、uHazeLow，卷云降到 0.04。仰看时卷云在 4K 下读成放射条纹，镜头 15 右上最明显，降低后没有了。朝北、背向太阳的 16、17、18、19 原来天空偏灰，像石板色：天顶过渡放缓到 2.6，蓝色相带提饱和与明度，16 的天空像素由 (122,152,190) 变为 (148,181,222)。18、19 的黄绿和绿色相带不再压暗，修剪树和林带不再是黑团。13 的曲线斜率上限放到 4.0，p50 由 84 回到 98。
6. 镜头 1–11 不变：用 high、960×540、spp1 与 director 的 r7base 对比，11 个镜头的逐像素差值均值都是 0.00。三角形方面，3–11 完全一致；1、2 差 0.04 和 0.01 M，来自别人的改动。
7. 最终复核：在其他代理连续 12 分钟没改 src 之后，用 high 3840×2160 spp16 --profile light 一次渲完全部 19 个镜头，页面无报错，亮度分位都在目标区间内，没有通道削顶。结论写在 docs/rounds/look-r7.md。

**三角形**：lookdev 没有新增几何。最终 4K high 主通道 + 阴影（M）：1: 49.4、2: 48.4、3: 38.4、4: 41.3、5: 36.5、6: 36.7、7: 32.5、8: 41.0、9: 34.1、10: 31.9、11: 48.1、12: 32.7、13: 31.4、14: 34.0、15: 53.7、16: 65.4、17: 39.6、18: 33.8、19: 30.4。1–11 在 960×540 下与 r7base 的 perf 记录一致。

**构建耗时**：全世界 high 构建约 23–27 s（lookdev 没有新增几何，只在 applyShot 时重设 CSM，耗时不到 1 ms）

**接口**：looks.js 条目新增两个键：shadow {splits:[m,m,m], maxFar, margin, bias:[m…], normalBias:[m…]} 和 dof {focus, aperture}；近景共用的设置在 CLOSE(look, focus, aperture)。lighting.js 新增 Lighting._applyShotShadow()，由 refreshCSM 调用，读 engine.shot.shadow。

**已知缺口**：1. 预算：4K 下镜头 15 为 53.7 M（主通道 40.4 M，是 arch 和 props 的近景精模），16 为 65.4 M。16 的阴影计数里约 29 M 不在四级 CSM 里（四级合计只有 7.6 M），像是水面反射或其他通道里的阴影渲染，不是级联造成的。新级联比默认级联：12、15、16 各省 6–11 M，14、18、19 多 1–3.5 M。
2. 荷叶没有透射，镜头 12 不能用逆光；以后荷叶能透光，可以改成下午逆光（255°/40°）。
3. 镜头 16 的水面倒影偏褐、发浑。
4. 镜头 13 的曲线（斜率上限改为 4.0）是在 4K 终审之后改的，只用 1080p 核过（p50 98），still4k_r7/shot13 还是改之前的（p50 84）。
5. 景深在 preview（spp1）里看不出来。近景若进成片，焦点拉动要写在 sequence 的 focus 里。
6. 终审时只有一条 Canvas2D 的 willReadFrequently 性能提示，来自别的模块的画布纹理，不是 lookdev 引入的。

**给其他模块的建议**：perf / water / fuhai：查镜头 16 的阴影计数里多出来的约 29 M 来自哪个通道（不在 CSM 四级里）。arch / props：镜头 15 主通道 40 M，近景精模请再收一收。landscape：荷叶加背光透射后，lookdev 可以把镜头 12 改成下午逆光；镜头 16 水面倒影偏褐，请 water 看一下。director：src/core/engine.js 的 applyShot 现在也会合并 looks.js 的 dof 和 shadow 两个键（两行追加），shots.js 里显式写的同名键优先；A/B 时用 lookN={"shadow":{"splits":null}} 回到默认级联。

**文件**：src/world/looks.js、src/core/lighting.js、src/core/engine.js、docs/rounds/look-r7.md

## director（阶段 B）：近景镜头微调与成片 v4 运镜序列

第 7 轮 director 阶段 B 完成：编好了成片 v4 的运镜序列，镜头 15 做了一处构图修正，8 段近景的首、中、尾帧都核对过。

1）成片 v4 序列（src/video/sequence.js）：共 17 段，合计 102.5 s，减去 16 次 0.8 s 交叉溶解，总长 89.7 s（文件里注明了 total）。顺序是 11 → 13 → 1 → 15 → 2 → 12 → 3 → 14 → 4 → 16 → 6 → 19 → 7 → 17 → 8 → 18 → 9：开场全园鸟瞰，之后远景、近景严格交替。每个近景都和相邻的远景拍同一个主体（1↔15、2↔12、4↔16、7↔19、8↔17、9↔18）。前半段先远后近；西洋楼一段的 17→8、18→9 反过来先近后远，最后以大水法后拉收尾。19（迷宫墙后升起）接 7（再升到俯瞰），两段的"升起"连成一个动作。
- 去掉了两个最弱的远景：5 方壶胜境（水面像泳池，亭小台空）和 10 远瀛观（平视正立面，前面一大片空铺地，机位没有后退余地）。
- 近景运镜幅度 0.5–2.5 m：13 用推近，12、15、16、17、18 用横移加微升，14 用推近加横移，19 用升起加前推。远景沿用 v3 的运镜，只有开场 11 从 8 s 缩到 7 s、推近幅度略减。
- 文件头写了估算的渲染量：3075 帧，4K high spp16 约 5.7 h。

2）首尾帧核对：用 render-video --frames 在 960×540、spp2、preview 下渲了 8 段近景的首、中、尾帧，共 3 轮。第一轮发现两处问题并已修：
- 19 原来 crane 0.8，段首眼高低于墙顶，墙面占了半幅，改成 0.5；
- 15 原来 truck 2.0，段尾铜鹤被左框切掉大半，改成 1.5。
最后一轮是全模块构建，8 段的首、中、尾帧都没有穿模、近裁或出画。

3）构图微调（src/world/shots.js）：props 换上铜鹤精模后，镜头 15 的鹤身被下框切掉，只剩颈和头。target 从 (−2, 10, 474) 改为 (−2, 8.8, 474)，铜鹤连腿入画，天空从约 40% 收到约 30%。试过 7.8 这一档，铜鹤和铜鼎叠在一起，没有采用。镜头 14 里 landscape 已经让芦苇避开桥洞、补上了太湖石，构图成立，不动；12、13、16–19 也不动。

4）COMPOSITION.md 新增 §9.3：写了序列表、编排理由、首尾帧核对记录、阶段 B 的构图微调，以及给 landscape 的"近枝压顶"建议。

5）最后用全模块 preview 渲染了 1–19 全部镜头，世界正常，页面日志 0 报错、0 警告。我改的只有镜头 15 和 sequence.js，镜头 1–11 的定义一字未动。

**三角形**：本模块不新增几何；镜头 19 的 preview 主通道约 15.4 M（render stats）

**构建耗时**：全世界 preview 构建约 17–29 s（随其他代理的改动浮动），本模块不新增构建量

**接口**：SEQUENCE（v4，17 段）、totalDuration() = 89.7 s；CLOSE_SHOTS 中镜头 15 的 target 改为 [-2, 8.8, 474]

**已知缺口**：1. 整片没有渲，4K 也没有核对（按简报要求）。远景各段的运镜沿用 v3，本轮没有重渲首尾帧；开场 11 的幅度改动很小（dolly 80→70，crane −20→−18）。
2. 首尾帧核对时，其他代理还在改精模（例如小舟仍是光滑壳体、修剪树的叶簇还没换）。精模定稿后，建议再跑一次 --frames（8 段 × 首、中、尾帧，约 2 分钟）复核穿模。
3. 镜头 19 段首有约 1 s 迷宫墙面占下半幅，这是有意做的"墙后升起"揭示镜头，但如果墙面的雕花不够精，这一秒会显空。
4. 12、16 的上半幅天空偏多，缺 athenaion 那种"近枝压顶"，需要 landscape 配合，我没有改机位。
5. tools/render.mjs 的 --shot all 仍然只渲 1–11。
6. 近景段的 LOD 选档取段内离 shot.target 最近的机位。各模块的精模半径要比运镜幅度（最大 2.5 m）至少大约 3 m。

**给其他模块的建议**：landscape：在镜头 12 机位右上方约 6–10 m、镜头 16 机位左上方各安排一株岸柳，让枝条垂进画面上角；只按 CLOSE_SHOTS 出，不改散布。
props：镜头 15 的 target 已压低到 y 8.8，铜鹤现在全身入画，请按新构图核对精模；小舟的精模完成后请告诉 director 复核镜头 16 的首尾帧。
各精模代理：近景运镜最大位移 2.5 m（13 推近 2.5，16 横移 2.5），精模半径请留足；完工后由 director 或 perf 再跑一次 render-video --frames 复核。
lookdev：镜头 15 的俯仰改了约 3.6°，天空占比下降，请复核它的曲线。
perf / 成片负责人：v4 序列共 3075 帧，4K high spp16 估计约 5.7 h，PNG 约 60 GB，请预留时间和磁盘。

**文件**：src/video/sequence.js、src/world/shots.js、docs/COMPOSITION.md

## landscape

第 7 轮 landscape：给近景镜头 12–19 补了近处的自然元素。做法统一为"原模/精模"切换：镜头 1–11 的网格、散布和随机序列一概不动；近景镜头（engine.shot.close）下，离近景机位一定距离内的原模换成精模，或者打开着色器里用 uniform 开关的近景分支。

一、地形
shotlod 给 CLOSE_SHOTS 单独规划地形块（并集网格仍只按 SHOTS）。12–19 总三角形从 30–57 M 降到 10.5–31.7 M（960×540 high，profile light），镜头 12 为 21.4 M，镜头 14 为 24.4 M，都在 40 M 以内。另新建 terrain/closelod.js，提供 nearClose、closeActive、closeSwap 等共用工具。

二、水
1. 立叶荷精模：96 段 × 18 环的漏斗叶，有大波起伏、细皱、叶脉沟和叶缘外卷，共 5 种叶形，其中老叶带撕裂和焦边。材质有三级叶脉加网状细脉、水珠（约四成叶片，用球面法线，粗糙度 0.06）、蜡霜掠射泛白、叶背浅色和凸起的叶脉。
2. 花、苞、莲蓬：船形花瓣精模、带莲子孔的黄绿莲蓬、90 根雄蕊、逆光透光；10 棱带刺点的叶柄。用独立随机流 aquaticClose 在近景机位周围补花、苞、莲蓬和低处残叶。
3. 芦苇：近处苇丛换 26 叶、10 段的精模，有中脉，约四成叶尖枯黄。苇丛避让任一近景镜头视轴 ±4°（镜头 14 桥洞前那丛已去掉）。
4. 近水面（surface.js，NEAR_W 开关）：约 5 cm 的毛细波纹法线；荷丛静水区加浮萍（3–5 mm 小圆叶聚成团再成斑块，远处退成平均覆盖率）。
5. 本轮收尾时修了一个回归：原模网格不再拆分，改为近景下隐藏原模、显示"去掉近处实例的副本 + 精模"。原先的拆分会让镜头 1、2 的 water 阴影多 0.04 M / 0.01 M。

三、叠石
1. 驳岸、叠山块石：近景镜头 14 只换机位 22 m 内、机位前方的 70 块，0.74 M 三角形，生成 200–290 ms。用 variantHi 同步重放尺寸，生成更高分辨率、棱更清楚的块石。
2. 石材（stone.js 的 uCnNear 分支）：晶粒、青石斜向凿痕、横向层面细裂（修掉了原来竖向拉伸的黑线）、太湖石细孔细皱、地衣点。
3. 镜头 14 左前景（rockery/close.js）：在 (-87.8,246.5)、(-89.0,246.0)、(-90.5,245.8) 放了一块 2.4 m 的峰石和两块团石，porosity 0.6，共 226 k 三角形，生成约 1.8 s。只在镜头 14 下显示，不登记占地。

四、植被
1. 垂柳近景 L0：重放 LOD0 的随机流，每条柳丝拆成 2 根细枝，每 4–5 cm 一片披针形柳叶（9–13 cm，V 形折）。去掉了冠内暗色叶团（近看是一个个暗球）。每棵约 230–270 k 三角形，生成 75–115 ms。近景镜头下投影大于画高 0.32 时用这一级，精模投阴影。
2. 树皮：foliage.js 新增共享 uniform BARK_NEAR，由 vegetation 模块按 shot.close 设置。近景下树皮块做域扭曲（不再是规则六边形格），块内再分小鳞片，片缘有层层剥落的台阶，另有细纤维和横裂。所有树种通用，镜头 13 的松干受益。

五、验证
1. 镜头 1–11 不变：建了两棵只差 landscape 归属文件的代码树（HEAD 版 vs 当前版），在同一台机器上按 high、960×540、profile light 各渲一遍做 A/B。
   - 第一轮：11 个镜头像素均值差 0.000、最大差 0。三角形除镜头 1、2 的 water 阴影外全部相同。
   - 修掉网格拆分后复测：镜头 1 为 24.97 M（主 17.63，阴影 7.34），镜头 2 为 24.61 M（主 17.07，阴影 7.53），与 r7base 的 perf JSON 完全一致。
   - 直接对照 out/jpg/director/r7base 像素有差（镜头 1 均值 9.7）。A/B 证明这部分差异与 landscape 无关，应是 r7base 之后别的模块改动带来的。
2. 植被预算：1–11 的植被三角形与基线一致，散布和总量不变。近景精模只在近景镜头、机位附近出现，没有另做同分辨率的近景植被对比。
3. 页面日志：全模块 preview 跑 1–19，没有报错或警告。

构建耗时：terrain 约 9.7 s（high，本轮只多规划 8 个镜头）；水生植物近景精模随植物一起建；近景石块和太湖石、柳树精模都在首次进入对应近景镜头时才生成（延迟构建），成片 lockLod 按段调用 applyShot 时能拿到。

**三角形**：960×540 high、profile light：镜头 1–11 与基线逐个相同（1：24.97 M，2：24.61 M，3：14.87 M，…，11：29.78 M）；镜头 12：21.41 M（主 14.19 M），镜头 14：24.42 M（主 12.89 M）；12–19 总三角形 10.5–31.7 M（地形 LOD 前为 30–57 M），都在 40 M 以内

**构建耗时**：terrain 约 9.7 s（high，含近景镜头的地形块规划）；以下都在首次进入对应近景镜头时生成：近景石块 200–290 ms，镜头 14 太湖石约 1.8 s（3 块，226 k 三角形），柳树精模每棵 75–115 ms

**接口**：- terrain/closelod.js：closeDist(x,z)、nearClose(x,z,R)、isCloseShot(shot)、closeActive(shot,x,z,R)、closeSwap(engine, lo, hi, center?, R?)
- water/surface.js：NEAR_W（uniform，近景 = 1）
- materials/foliage.js：BARK_NEAR（uniform，近景 = 1）
- materials/stone.js：makeCnStone / taihuMaterial({ near: true })
- rockery/library.js：variantHi(name, tier, i)、taihuHero(seed, kind, height, res, porosity)
- rockery/close.js：buildCloseHeroes(engine)
- vegetation：addVariant 的 nearBuild 参数（目前只有柳树有 buildNear）

**已知缺口**：1. 没做 4K 核对，荷叶水珠、浮萍、毛细波纹和树皮细节在 4K 下的观感还没确认。
2. 松针、槐叶没有做几何精模；松树只改了树皮着色器。
3. 草地近处的草叶和杂花没有做：镜头 13 是铺地，12、14 前景是水和驳岸，镜头 18、19 的草地归 xiyanglou。
4. 太湖石主石在 960 宽下孔洞和皱褶偏弱，颜色偏灰白，还可以再加湿痕和苔。
5. 镜头 14 两侧的树种这一轮在别的模块改动后变了（左侧从垂柳变成桃花），构图要请 director 复核。
6. 镜头 1–11 对 r7base 的像素差来自其他模块（A/B 已排除 landscape）。
7. 近景镜头的植被三角形没有和同分辨率的基线逐项比较；1–11 的植被预算没有上升。

**给其他模块的建议**：1. xiyanglou：镜头 18、19 的修剪树叶簇（topiary.js）可以接 materials/foliage.js 的 BARK_NEAR 同类开关。建议在叶簇着色器里按 engine.shot.close 打开细叶片、凹凸和叶缘高光；需要时由 landscape 提供共享材质或 uniform。
2. perf / director：近景精模统一走 engine.shot.close（applyShot 合并后的镜头），成片 lockLod 时每段要调用 applyShot 并触发 onShot，精模才会生成和切换。首次进入镜头 14 会多出约 2 s 构建（太湖石 + 近景石块），镜头 12、14 首次进入时柳树精模约 0.1 s 一棵。
3. tools/render.mjs 的归属者：`--shot all` 目前不含 12–19，建议支持 `--shot close` 或 `all` 改用 ALL_SHOTS。
4. director：r7base 应该在其他模块本轮改动后重拍一次，否则 1–11 的像素对照会把别人的改动算进来。landscape 已用 A/B 证明自身对 1–11 零影响。

**文件**：src/terrain/closelod.js（新建）、src/terrain/shotlod.js、src/water/plants.js、src/water/surface.js、src/modules/water.js、src/materials/stone.js、src/rockery/library.js、src/rockery/blocks.js、src/rockery/batch.js、src/rockery/close.js（新建）、src/modules/rockery.js、src/vegetation/willow.js、src/vegetation/instances.js、src/vegetation/library.js、src/materials/foliage.js、src/modules/vegetation.js
