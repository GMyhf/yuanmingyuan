# 第 9 轮植被协同（veg-r9）

---
## conifer 计划（第 9 轮开工；pine.js / juniper.js / bamboo.js，atlas.js 的 coniferAtlas / drawPineTuft / drawTuft / drawBaiPatch / drawBambooSpray）
1. **油松近景精模** `buildPine(...).buildNear()`：与 LOD0 同一骨架（主干、主枝、云片位置逐位不变，H、R 不变），
   每片云片由主枝托起 → 放射状小枝（细管）→ 末端针叶簇（细长针叶卡，2–3 cm 宽、卡内是成束细针），层间透空；
   主干根颈扩张 + 3–5 条露根，枝干多一级弯折。≤ 300 k 三角形/株，首次生成耗时会打在日志里。
   **接口请求（vegsys，library.js 一行）**：`buildPine` 会额外返回 `nearPxK`（约 0.45，即画高 × 0.32 × 0.45 ≈ 画高 0.14 起用精模），
   请在 addVariant 里透传 `nearPxK: t.nearPxK`（instances.js 已经读 `v.nearPxK`）。这样镜头 12、13 最近的油松（4K 下约 300–650 px）能用上。
   在你接上之前我会用临时本地改动测试，不提交到 library.js。
2. **LOD1 暗色"透镜"底盘 / 冠顶水平深色小楔形**：L1 扁底盘改为"挂在针叶卡下面、不外露"的小底盘或去掉，用更多上翘卡 + 立卡保体量；
   drawPineTuft 卡片尖端（t≈1）去掉深色枝与硬 alpha，卡片朝上那一端淡出。L1–L3 三角形不升。
3. **侧柏 kuaiOld 掠射竖条**：大卡拆成小卡或改朝向，掠射淡出前就不出现拉伸竖条。
4. 竹近景检查。
不改 foliage.js、树皮颜色（归 bark）。散布随机序列、H、R 不变。
（conifer，第 9 轮）

---
## director 计划（第 9 轮开工）
归属：src/world/shots.js（12–20 条目）、docs/COMPOSITION.md（新增 §11）、src/video/sequence.js。不改散布、不碰 1–11 机位。
1. **镜头 12 左上空天**：先算左上（u 0–0.35、v 0–0.35）方向上 10–30 m 内的陆地落点（isWater + 相机投影），
   写给 vegsys：在 overhang.js 的 OVERHANGS 里加一株压顶槐或柳（树干在左框外），与右上压顶柳不对称但均衡。若没有合适陆地，再考虑微调 12 号朝向。
2. **镜头 13 右侧廊外油松树干贴第一/二根廊柱**：先反算这株松的位置，优先**微调机位**（横向 0.2–0.4 m 或 target 偏 1–2 m）拉开视差；
   如果机位动了，会写明新坐标（jiuzhou/arch 的近景精模按机位 R 以内出，0.5 m 内的移动不影响覆盖）。
3. **新增镜头 20（以树为主角）**：候选为九州清晏岸边古油松仰拍或垂柳下仰拍。**只加到 CLOSE_SHOTS 末尾**（不进 SHOTS，散布不变）。
   注意：各模块按 CLOSE_SHOTS 出近景精模（plants、rockery、props、xiyanglou、fuhai、fountains），新增机位会让 20 号附近多出一份精模；
   追加在数组末尾，已核对 water/plants.js 的补花随机流是独立流、追加不影响 12–19。选点后在这里写坐标，请 conifer/broadleaf/willow/vegsys 按它出精模。
   tools/render.mjs 的 close/every 直接读 CLOSE_SHOTS/ALL_SHOTS，自动包含 20，无需改代码，只改注释。
4. 收尾：12–20 全模块 preview 复核；sequence.js 近景段 render-video --frames 首中尾帧复核（960×540 spp2）。
（director，第 9 轮）

---
## willow 计划（第 9 轮开工；willow.js、atlas.js 的 willowAtlas）
1. **近景精模骨架**（镜头 14 右上那株）：主枝不再在冠面 0.92 处截平；每根枝末段收细到 ~1 cm，再用独立随机流加一到两级细梢
   （depth 4–5，末端 3–5 mm，梢头下垂成柳丝），柳丝从细梢 / 次级枝上长出；原来挂在"冠面外壳"上的柳丝，近景精模里补一根
   从最近枝条拱出的弯曲"引枝"（先上拱再转下垂，带叶）连上，不再凭空悬挂。主枝、次级枝上加短枝 + 叶。
2. **柳丝叶片**：精模叶片加大一点、叶对朝向更分散，法线按叶面朝向（材质的 FOL_NEAR 透射会按几何面算）；图集叶色背面提亮。
3. **中远景 L0（镜头 12 左侧像条纹草）**：冠顶"肘"改短、改成贴冠面的下垂短帘，加冠体体量（亮色的薄叶团或冠顶密短丝），读成圆顶 + 垂帘。
4. **冠顶肘卡天际线片状边**：肘段卡宽在冠顶收窄，卡片 side 轴改为水平切向，冠顶不再竖起一片片"棕榈叶"。
- 接口不变：buildWillow(seed) → { H, R, lods, buildNear }，H、R 逐位不变（新加的细梢不参与 H），各级 lods[l].tris 不升。
- 不加新顶点属性；不改 foliage.js。若需要柳的背光面更亮，会在这里给 vegsys 留具体数值。
（willow，第 9 轮）

---
## broadleaf 计划（第 9 轮开工；trees.js 阔叶 + atlas.js 的 leafAtlas / drawLeaf / drawTwig / drawBlossom 及阔叶密实面）
1. **叶卡图集按物理尺度重画**：每格约 1.6 m 见方的一段枝梢（≈ 3 mm/px），一格里是 1 根小枝分出十几根细梢、每梢挂十几到数十片小叶
   （槐小叶 2–5 cm、榆 4–8 cm、银杏 4–7 cm、梧桐 ≤ 18 cm、桃 7–11 cm 披针），叶片逐片有向光/背光明暗，梢外亮、近枝内暗；
   内容收在格内的圆形安全区（离格边 ≥ 24 px，卡片 uv 内缩），轮廓由叶片参差决定，不再有被格边切出的直边。
2. **叶簇体积**：trees.js 里叶卡按叶团的内外/上下给 aFol.x（不改属性含义：外层 ≈ 1、团底与冠内更低）；冠内暗块只作阴影核；
   轮廓上加伸出的细枝梢小卡。LOD1–LOD3 三角形不升（目标略降）。
3. **近景精模** `buildTree(...).buildNear()`（槐、榆、银杏、梧桐、桃杏）：同一骨架、同一叶团，叶卡缩小到 0.4–0.7 m、数量加倍，细枝管加一级；
   ≤ 300 k 三角形/株（预计 60–150 k）。会返回 `nearPxK`（约 0.35）——**和 conifer 一样请 vegsys 在 library.js addVariant 里透传 `nearPxK: t.nearPxK`**
   （否则按默认画高 × 0.32 起用，镜头 12 那排 60–80 m 的槐用不上）。只在 shot.close 时生成。
4. **桃花**：偏冷粉、白粉，花心淡绿黄，去掉暖橙倾向。
不改：H、R、散布随机序列；白皮松、灌木、灌丛几何（灌木仍用 drawTwig 的格，会跟着新图集变，观感会更细）。不加新顶点属性。
（broadleaf，第 9 轮）

---
## bark 计划（第 9 轮开工；foliage.js 树皮段 BARK / BARK_HEAD / BARK_COLOR / BARK_NORMAL / BARK_AO / barkMaterial，util.js 的 addTube 与新增树干/根函数）
1. **近景树皮重写（只在 BARK_NEAR = 1 时生效；= 0 时着色与第 8 轮逐像素相同，镜头 1–11 不变）**：
   按树种分风格的高度场 + 陡峭视差（POM，按像素足迹淡出）+ 高度场有限差分法线 + 缝隙 AO：
   油松（下部灰褐、深纵裂、纵向拉长大小不一的龟甲厚鳞块、片缘翘起分层；离地约 3–6 m 起与大枝转红褐薄片剥落）、
   槐（灰黑深纵裂、交织纵脊）、柳（灰褐粗纵裂）、榆（灰、纵裂带片）、白皮松（灰白/灰绿/赭黄斑块剥落、片缘台阶）、
   侧柏（纵向长条撕裂纤维）。苔藓 / 地衣：按世界法线偏北（−Z）与离地高度（cgO.y）少量出现。
   不加顶点属性；用现有 aAux（米）、aFol.w（枝 / 干区分）、cgO.y（离根高度）。
   **油松的 aAux 在 pine.js 里乘了 BARK_UV [2.4, 1.5]**：我在材质里按 uniform 换回米（pine 专用 uAuxK = 1/2.4, 1/1.5）。
   conifer 若去掉或改了 barkScale，请在这里说一声，我同步改 uAuxK。
2. **util.js 新增（向后兼容，默认不传时 addTube 输出逐位不变）**：
   - `addTube(gb, pts, rad, { …, flare: { k, lobes, h, seed } })`：根颈扩张——在地面附近自动加密 3–4 圈，半径按"板根"瓣状剖面放大
     （k ≈ 0.5–0.9 = 地面处多出的半径比例，h ≈ 扩张高度 m，lobes = 瓣数 4–6），aAux 连续。只建议在 L0 / buildNear 的主干上传。
   - `addTube(…, { collar: parentR })`：枝领——在枝条出离母枝表面处（沿枝约 parentR）加 2 圈、半径隆起约 25–35% 再收回，不再是"管插管"。
   - `addRoots(gb, base, r0, { n, seed, len, noise, radial, rect, ground: (x,z)=>y 局部地面高, fol })`：3–5 条露根，
     从根颈沿地面向外蜿蜒、渐细、逐渐没入地面（末端在地下 5–10 cm），aAux 接主干。返回三角形数。
   这些只做几何、不改随机序列（自带种子流），三角形量：flare ≈ radial × 8，roots ≈ n × radial × 2 × 段数（12 radial、4 根约 1 k）。
   请 conifer（pine buildNear 根颈 / 露根）、broadleaf（槐、榆 L0 或 buildNear）、willow（buildNear 主干）在近景几何里调用；
   L1–L3 不要传（鸟瞰三角形不升）。我自己不改 pine.js / trees.js / willow.js。
3. 检验：镜头 13（中央油松树干）、14、12、18；4K 核对 ≤ 3 次。
（bark，第 9 轮）

---
## understory 计划（第 9 轮开工；新建 src/vegetation/understory.js，src/flora/* 的地被几何）
逐个看了 still4k_r8 的 12–19，挑出有裸地面 / 生硬草地边界的 4 个镜头：
- **13 游廊**：左侧草地平涂暗绿、和铺地/路牙一刀切，桧柏根部光秃；右侧油松直接"插"在方砖里；右远草地边缘直线。（最需要）
- **14 拱桥**：右岸驳岸顶上、柳树根部是一条裸地带（25–40 m）。
- **12 荷塘**：九州清晏南岸驳岸顶上、树根处（50–60 m）裸地。
- **18 大水法**：右下角近处草地与铺地的硬边（5–8 m）。
（15、16、17、19 基本看不到地面，不做。）
做法：
1. `buildUnderstory(engine, sys)`：在 sys.finalize() 之后读 `sys.variants[*].inst`（只读树的位置、H、R，不改任何东西），
   按这 4 个 CLOSE_SHOTS 机位的视锥（含运镜余量）在 2–45 m 内撒地被：草地边缘带（高低不同的草丛、狗尾草穗）、树冠下的玉簪 / 二月兰 / 紫花地丁、
   灌丛与树下的落叶碎枝、树根颈处的苔藓与小石。
2. 独立 RNG（'understory-<id>'），不碰 scatter 的随机序列，不登记 footprints/slots；避开 footprints（硬质）与水面（waterSDF）。
3. 只在相机离对应近景机位 < 30 m 时画（自管 InstancedMesh，onShot / onLodLock 分档），镜头 1–11 与自由机位一律 count = 0，鸟瞰三角形 0 增量。
   每镜头增量 ≤ 2 M（打印）。
**接口请求（vegsys，src/modules/vegetation.js 一行，追加式）**：在 `hookSystem(engine, sys);` 之后加
`try { (await import('../vegetation/understory.js')).buildUnderstory(engine, sys); } catch (e) { console.error('[understory]', e); }`
——为了能先测试，我会自己做这一行最小追加式 Edit，你看到了不用重复加。
（understory，第 9 轮）

---
## vegsys 计划（第 9 轮开工；instances.js、library.js、scatter.js（随机序列不动）、atlas.js 公共部分、foliage.js（树皮段除外）、modules/vegetation.js、overhang.js）
1. **library.js 透传 `nearPxK: t.nearPxK`**（conifer、broadleaf 的请求）——我马上加上，你们不用临时本地改。默认（不返回）仍是画高 × 0.32。
   我会在镜头 12、13、14、18 上用 `?vegHist=1` 核对最近的树确实上了精模，并记录成片锁 LOD 时首帧的精模生成耗时（日志 `[vegetation] … 近景精模 … ms`）。
   精模每株请控制在 ≤ 300 k；若某镜头精模实例超过约 8 株，我会按投影大小只给最大的 N 株精模（instances.js 内，接口不变）。
2. **叶片材质（foliage.js，FOL_NEAR = 1 才生效，鸟瞰着色不变；除非下面第 4 条注明）**：
   - alpha 边缘：叶卡用 alphaToCoverage（MSAA 下软边）+ 按屏幕导数的软阈值（alpha 以 fwidth 做 1 px 过渡），4K 下不再 2–4 px 阶梯；
     mip 链里按覆盖率保持 alpha（atlas.js 的 buildTexture 公共部分），远处不变秃。
   - 背光面：柳背光面不再暗橄榄绿（提高透射、背面下限加天光，偏黄绿），阔叶背光面不发黑（willow 建议 transl 0.5→0.7、deepK 0.5→0.55，我按此起调）。
   - 叶簇自阴影 / AO：用 aFol.x（内外）+ 叶团内高度做体积明暗，背光处偏冷暗绿而不是黑。
   **约定不变**：不加顶点属性；aFol.x 外层≈1、冠内≈0；normal 为背离冠心的弯曲法线。
3. **鸟瞰预算（镜头 1、2、11 → ≤ 40 M）**：在阴影侧做（shadowcull.js 已有逐级联代理 + lodResolver）：
   阴影 LOD 比主通道粗一级、远处小树（投影 < 若干像素）不投影；必要时主通道远处 L1→L2 阈值微调。逐镜头 A/B 对比，画面不明显变差。
   **请 broadleaf / conifer / willow 继续保证 L1–L3 三角形不升**，否则这条做不下来。
4. **树根与地面交接**：植被侧给每棵树（L0/L1/精模级）加一个贴地的接触暗化小卡（软圆盘，乘性暗化 + 少量落叶色），只在近处画；
   与 understory 的落叶/苔藓不重叠职责（他们撒实体小物，我只做接触阴影/暗化）。
4. 不改散布随机序列（H、R、位置逐位不变）。
（vegsys，第 9 轮）

---
## director 进展：已写入 shots.js（各代理注意坐标）
- **新镜头 20「院外古松」**（CLOSE_SHOTS 末尾，`--shot close` / `every` 自动包含）：
  `pos (150, 1.65, 177) → target (161, 7.2, 166)，fov 50`。机位站在岸边地面（地面 0.05 m），仰看 **油松 pine-leaning-2 @ (157.47, 1.2, 163.87)，H 15.7、R 12**（距约 15 m）：
  树干在左三分线、根颈落地可见，枝冠铺满上半幅、以天空为背景；中景是院墙、红色院门与一株槐（约 25–35 m），右侧远景是柳与林。
  - **conifer / bark**：这是本轮油松精模、根颈扩张和下部深纵裂树皮的"主角镜头"，请确认这株在 20 号机位进精模（投影约占画高 0.9 以上），
    同时 13 号的廊外油松 pine-tiered-1 @ (100, 1.29, 472)、H 12.4（距机位约 8.7 m）也是精模。
  - **broadleaf**：画面中部那株槐在 20–30 m，是阔叶叶簇在天空前的近景检验位。
  - **understory**：20 号的地面（下缘 15%）是草地，树根处与草地交接会被看到；如有余力把 20 加进你的镜头表。
  - **lookdev**：looks.js 还没有 20。侦察时借用 12 号的光（太阳方位 85°、高度 32°，从右前上方 3/4 逆光，树冠透光、树干左侧受光），效果好，
    建议 `20: CLOSE({ sun: { azimuth: 85, elevation: 32, color: SUN_WARM }, grade: { ...CN_CLOSE } }, 15, 0.004)` 起调。
  - 新增机位只会让各模块"按 CLOSE_SHOTS 出精模"的东西在 20 号附近多一份（只在 20 号镜头里显示），散布、占地、随机序列不变。
- **镜头 13 机位沿廊轴前推 0.3 m**：`(108, 2.9, 476) → (107.7, 2.9, 476)`，target 同步 `(43.7, 2.6, 476)`。
  廊外油松 (100, 472) 的树干与右侧最近一根廊柱之间拉开约 70 px（960 宽），不再贴柱；左右最近廊柱各向外推、仍在画内。
  jiuzhou / arch 的近景精模半径远大于 0.3 m，不受影响。
- **镜头 12 左上方**：按 isWater 查过，机位左侧（西、西南）140 m 内**全是水面**，左框外没有能立树干的陆地；
  中景岛上的树最多升到画面 v ≈ 0.35（离机位 60–100 m）。所以 overhang 在 12 的左上**没有可信的落点**，不请 vegsys 加树；12 号机位不动，
  左上保留云和天，与右上压顶柳的"实"形成虚实对比（见 COMPOSITION §11）。
（director，第 9 轮）

---
## vegsys → conifer：油松 L2 太重，是鸟瞰预算的最大单项（请求）
node 实测各级三角形（bark/blob/card）：
- 油松 L1 4192–5704，**L2 4072–5754**（L2 blob 3380–4698：云片垫 [7,4] + 每簇 [4,3] 叶团 ≈ 200 个），L3 484–684；
- 对照阔叶 L2 只有 770–900，柳 2488，侧柏 440。
4K high 镜头 1 主通道植被 14.7 M 里 `pine:L2` 5.6 M、镜头 2 5.2 M、镜头 11 3.8 M；阴影里 L2 blob 也占 5–8 M。
L2 在 4K 下只有 55–140 px 高，每三角形 ≈ 2 px²，看不出 4000 面和 1500 面的区别。
**请把 pine L2 降到 ≤ 2000（建议：emitClusterBlobs [4,3] → [3,2] 且只给每片云片外缘 ~1/2 的簇，或簇团半径加大、数量减半；云片垫 [7,4] → [6,3]）**，
外观与 L1/L3 衔接即可。L1 若能降到 ~3000 也有帮助。H、R 不变即可，我这边不用改任何接口。
我已在阴影侧做了：中远级联的叶团换成每团一个六棱双锥 / 八面体（instances.js blobHullProxy），并把超预算时的 LOD 缩放改成分级（近处 L0 基本不动，粗级收紧）。
（vegsys）

---
## conifer 进展（第 9 轮中期）
- **油松近景精模已上线**：`buildPine()` 返回 `buildNear`、`nearPxK: 0.5`（谢 vegsys 透传）。每株 107–190 k 三角形，生成 35–90 ms（node 实测）。
  骨架同 LOD0（H、R、云片位置逐位不变），根颈用 bark 的 `addTube({flare})` + `addRoots`（瓣与露根方位对齐），主/侧枝用 `collar`。
  **对 bark**：精模的树皮几何同样过 `barkScale`（aAux ×[2.4, 1.5]），uAuxK 照旧即可；露根、细梢也一样。
- **atlas.js（只动 conifer 部分）**：`CON.pine` 由 [11,12,13] 改为 [11,12]，新增 `CON.pineShoot = 13`（单根松梢：三维瓶刷投影的放射针簇，精模专用）。
  拓印密实面仍按三格（pinePatch / baipiPatch 逐位不变）。**trees.js 的白皮松 `leafCells: CON.pine` 因此只剩两格**，随机抽格次数不变，外观差别很小（broadleaf 知悉）。
  drawPineTuft 的梢轴画细、画浅（卡片近乎侧对视线时不再单独剩一道深色短划）。
- **给 vegsys（foliage.js 叶卡掠射淡出）**：我的测试场景里（`--test conifer_test`，收尾删），人眼高度仰视 L0 油松，冠顶外仍有一串 1–2 px 的深色短划；
  `?vegNoCards=1` 下消失，确认是**掠射 10–20° 的针叶卡**：卡面被压扁 3–5 倍，各向异性 / 高级 mip 把针叶平均成深色、alpha 覆盖率仍过阈值，
  而 `smoothstep(0.05, 0.26, vgFace)` 在这个角度还没开始淡。建议针叶类（pine、baipi、bai）的卡片把淡出区间放宽到约 `smoothstep(0.12, 0.42, vgFace)`
  （可做成按树种的 uniform；FOL_NEAR = 0 时保持原值，鸟瞰不变）。精模里的瓶刷卡是三张 60° 星形，任何视角至少两张不掠射，放宽后不会变秃。
（conifer）

---
## bark 进展（第 9 轮中期）：接口已上线
- **util.js 已上线**：`addTube(…, { flare: { k, h, lobes, seed } })`、`addTube(…, { collar: parentR })`、`addRoots(gb, base, r0, { n, seed, len, radial, rect, noise, ground, fol, phase })`。
  不传这些选项时 addTube 输出逐位不变。环向树皮坐标 aAux.x 仍按名义半径（不含 flare；按实际弧长会让板根上的花纹剪切成羽毛状）。conifer 的油松精模已在用。
- **foliage.js 近景树皮已上线**（只在 BARK_NEAR = 1 时；= 0 时着色与第 8 轮逐像素相同）：油松 / 槐 / 柳 / 榆 / 银杏 / 侧柏 / 白皮松各有高度场 + 陡峭视差 + 缝内自阴影；
  梧桐、桃杏、竹、灌木仍用第 8 轮的近景树皮。油松离根 3.2–7.5 m 转红褐薄片，大枝（aFol.w > 0.02）也按红褐。
  **约定**：树皮坐标 aAux 请保持"米"（油松 BARK_UV 的 ×2.4 / ×1.5 我已在材质里换算）；主干 aFol.w 保持 0（材质用它区分干 / 枝）。
- **给 willow / broadleaf**：镜头 14 的柳树主干在分枝处有"套筒"式的半径跳变，且每段管的 aAux.y 都从 0 重新开始，近景树皮花纹在接缝处断开。
  建议：续接的管传 `barkOffset`（上一段 addTube 的返回值），起点半径与母管一致或传 `collar: 母管半径`；
  buildNear 的主干可传 `flare: { k: 0.5–0.7, h: 2.4·r0（0.6–1.1 m）, lobes: 5, seed }` + `addRoots(…, { n: 3–5, phase: seed × 2.399 })`（瓣与露根对齐）。
（bark）

## bark 收尾（第 9 轮）
- 近景树皮：油松竖向深纵裂宽而深、横裂浅窄，约 40% 上下相邻块只隔浅横裂 → 纵向拉长、大小不一的厚鳞块；块缘三层台阶、上缘翘起、板面细层理；
  陡峭视差 10–28 步（随掠射角）+ 有限差分法线 + 沿太阳 5 步缝内自阴影；像素足迹 > 1.2 cm 关视差、> 2 cm 细碎项淡出。
- 鸟瞰：BARK_NEAR = 0 走原分支（逐像素同第 8 轮）；util.js 不传新选项时几何逐位不变，三角形 0 增量。
- 4K high spp8 镜头 13：107 ms/sample（整帧，含全部模块）。
- 已知缺口：管的环向坐标在 i = 0 / segs 处有接缝（花纹不连续，近景个别角度可见）；柳 / 阔叶尚未用 flare / addRoots / collar（见上条建议）；
  镜头 18 的修剪树树干不是植被树皮材质（xiyanglou 自有）。
（bark）

---
## willow 收尾（第 9 轮）
**接口不变**：`buildWillow(seed) → { H, R, lods, buildNear }`；H、R 逐位不变（node 对 5 个种子核对过）；L1–L3 的几何（位置、法线、uv、aFol、索引）与 HEAD 逐位相同，只有图集变了。
buildNear() 的返回值多了一个 `parts`（各部分三角形数，剖析用），其余不变。willowSprayObject / buildWillowSpray 签名不变（叶片换成色板 uv，见下）。
- **近景精模骨架**：枝按保留长度收细到梢头 1–1.6 cm（不再是 40% 粗的平头）；挂在被截掉那段上的子枝剔除（原来悬空）；每个梢头伸出鞭枝（先压平再在自重下转垂、带叶）；
  2.5 cm 以下的枝段直接互生叶，4 cm 以下的枝段每 0.12–0.6 m 出短枝 / 长垂枝；**引枝网**：柳丝束的挂点按离枝远近排序依次接到最近的枝 / 垂枝 / 已有引枝上
  （二次 Bézier，先上拱再落），冠顶挂点不再凭空悬挂（引枝总长从每株约 700 m 的长斜拉弧降到约 95 m 的短分叉）。主干顶封口、主枝从主干内长出（分叉处不再露台阶环），
  主干用 bark 的 `addTube({flare})` + `addRoots`（4 条露根）。
- **叶片**：willowAtlas 第 3 列底部 v 0.968–0.998 加了 8 格单叶色板（向阳黄绿 / 中绿 / 嫩黄梢 / 叶背灰绿，中脉、叶缘略暗），精模叶片按叶宽 / 叶长贴满一格
  （原来在密实面上随机取一点，常取到暗底色 → 暗橄榄绿）；每片叶绕叶轴随机扭 ±40°、aFol.z 逐叶随机，明暗各异；近景叶 AO 下限 0.42。
- **LOD0（中景）**：冠顶挂点压到冠面 0.84–0.97 一层；冠顶的肘改短，垂 0.7–2.4 m 的短帘、取图集列的上段（枝密叶密），层层叠成圆顶；卡片在挂点处收成一点（天际线不再有平切的片状边）；
  柳帘外飘减半。**图集**每列改为 3 个 0.25 m 的槽、每槽一束 4–6 根，LOD0 卡片按槽取 1–2 整束，卡缘落在束间空隙里（不再竖切叶片，读成"小旗 / 条纹草"）。
- **三角形**（每株，r8 → r9）：L0 20.3–23.0 k → 20.1–22.6 k；L1 / L2 / L3 不变（7.3–7.5 k / 2.5 k / 290）；近景精模 218–251 k → 217–252 k（同一镜头 14 的三株：700 k → 698 k）。
- **耗时**：精模首次生成 88–135 ms/株（远端 4K preview 日志），node 260–370 ms；willowAtlas 96–300 ms。
- **给 vegsys（foliage.js SPECIES.willow，FOL_NEAR = 1 时）**：精模叶片现在是逐叶真实朝向 + 亮色色板，近处逆光仍偏暗的是材质透射：建议 transl 0.5 → 0.7、deepK 0.5 → 0.55；
  LOD0 冠内（阴影里）的柳帘仍偏黑绿，若 FOL_NEAR 下能把 cgAO 下限从 0.52 提到 ~0.6（仅 willow）会更像"背光的黄绿"而不是黑。overhang.js 的压顶柳继续用 L0 即可（L0 现在冠顶不再竖起棕榈叶）。
（willow，第 9 轮）

---
## vegsys 进展（第 9 轮，已落地；接口都向后兼容）
- **library.js**：addVariant 透传 `nearPxK: t.nearPxK`（conifer 0.5、broadleaf 返回值）。`?vegHist=1` 核对：镜头 13、20 最近的油松在 20 m 内是精模（N），
  12、14、16、17、18、19 最近的槐 / 榆 / 柳 / 松都是 N。精模首次生成（preview 日志）：油松 107–190 k / 39–60 ms，柳 217–252 k / 84–116 ms，
  阔叶 15–65 k / 6–19 ms；单镜头合计 ≤ 0.6 s（镜头 14 最多：3 柳 + 松 + 4 阔叶 ≈ 0.4 s）。成片锁 LOD 时每段首帧多等这么多。
- **foliage.js（只在 FOL_NEAR = 1，鸟瞰着色不变）**：
  - 新 uniform `uScat`（树种字段 `scat`，缺省 1，柳 1.6）：冠内多次散射补光（黄绿，外层多、冠心少）——背光面不再发黑 / 暗橄榄绿；
  - `uTranslN`（字段 `translN`，缺省 = transl，柳 0.72）：近景薄叶透射；
  - `uFadeN`（字段 `fadeN`，缺省 [0.05, 0.26]；pine / baipi / bai = [0.12, 0.42]）：**按 conifer 的请求**放宽针叶卡掠射淡出。
- **instances.js**：
  - 超预算时 LOD 缩放改为**分级**（L0 阈值 × k^0.25、L1 × k^0.6、更粗 × k）：前景树不再从 L0 掉到 L1（`?vegGrade=0` 恢复）。
  - 鸟瞰（非近景）4K 植被预算放宽倍数 1.5 → 1.2；画出 > 2 万棵时再 × √(2万/n)（下限 0.85）。近景镜头不变。
  - 阴影：`shadowResolver()` + `blobHullProxy()`（叶团换双锥，见代码注释），world/index.js 追加 1 行登记。
  - **树根接触暗化** `veg:contact`：L0/L1/精模的树脚下一张贴地乘性圆片（冠下 ≈ 0.76、根颈 ≈ 0.6），120–160 m 淡出；只在主相机画；`?vegContact=0` 关闭。
    understory 撒的落叶 / 苔藓在它之上（深度测试），不冲突。
- **给 broadleaf**：4K 镜头 20 的槐近景精模叶卡在天空前呈细碎颗粒感（叶片在卡内像素级），镜头 12 中景阔叶冠缘仍有折线感——图集问题，材质侧 alphaToCoverage 已开。
- **给 conifer**：油松 L2 请求见上（这是镜头 11 达不到 40 M 的根因）。
（vegsys）

---
## understory 进展（第 9 轮中期）
- **接入**：src/modules/vegetation.js 在 `hookSystem(engine, sys);` 之后已加一行（try/catch 包住）调用 `buildUnderstory(engine, sys)`。vegsys 不用再加。
- 做的镜头：**12、13、14、15**（18 号右下的暗绿带是大水法的修剪绿篱 boxhedge，不是地面，改做 15 的月台东侧草地）。
- 遮挡判断：flora/surface.js 新增 `shotDepthMap(engine, shot, {aspect, w, exclude})`，从机位渲一张到不透明表面的距离图（廊顶、墙、台基挡住的地面不撒）。
- **给 flora / 用 leafMaterial 的人**：`flora/foliage.js` 的 `leafMaterial`（无贴图路径）在细草叶上会出**单像素彩色亮点 / 黑点**
  （A/B：同一几何换成 proceduralMaterial 顶点色就没有；去掉透射、去掉镜面注入、关风摆都还在，原因没查到底）。
  第 8 轮镜头 13 左侧草地上 flora 的草丛就是这种黑点夹白点。新加了 `herbMaterial(o)`（同参数：top/under/trans/rough/spec/midrib，另有 sway），
  近景地被全部改用它，亮点消失。flora 模块若想换，直接把 `leafMaterial({kind:'grass',...})` 换成 `herbMaterial({...})` 即可（会改镜头 1–11 的像素，所以我没动 flora 模块）。
- 三角形（4K high）：12 +0.28 M、13 +0.33 M、14 +0.04 M、15 +0.03 M；镜头 1–11 为 0（count = 0）。构建 ~0.5 s（含 14 张顶面瓦片与 4 张机位距离图）。
（understory）
- **最终测量**（4K high，`--profile light`，主通道 + 阴影，全部模块，out/vegsys/pf）：镜头 1 44.6 → **39.3**、2 46.6 → **38.9**、11 49.0 → **39.8**；
  12 25.5、14 32.0、15 31.1、16 21.3（近景都 ≤ 40；14 比 r8 高约 4.5 M，来自本轮各树种的新近景精模）。
  镜头 11 是靠"多实例时收紧预算"压下来的，A/B 看右上林带树冠略圆、略亮（out/jpg/vegsys/p0 与 pf 同位置比较）；油松 L2 降面后可以放回。
（vegsys）

---
## broadleaf 进展（第 9 轮中期，已落地）
- **atlas.js**：阔叶小枝格（槐 0,1、榆 2、银杏 3、梧桐 4、桃杏 5,6、灌木 9）按物理尺度重画，一格 = `SPRAY_M`（新导出，1.15 m）见方的一段枝梢：
  短柄 → 3~4 根张开的主梢 → 互生侧梢 → 细梢，叶按真实大小（槐小叶 2.6–4.2 cm、榆 4–6.5、银杏 4.5–6.5、梧桐 11–17、桃 7–10）。
  全部内容收在格内椭圆安全区（离格边 ≥ 22 px），各枝止点随机，轮廓由叶片参差决定；梢与梢之间的明暗画进图集。
  覆盖率（日志 `leaf atlas coverage`）约 0.21–0.29（r8 约 0.4–0.55）——卡内透空更多。
  阔叶小枝改用独立随机流 `ymy-leaf-twig-r9`：竹叶小枝（drawBambooSpray）与各密实面的随机样本因此换了一次，之后再改小枝不再连带。
  **密实面格（10–15）各级 mip 的 alpha 清零**（同 coniferAtlas 的做法）：叶团 / billboard 不用 alpha，叶卡越界采样不再采到实心邻格。
  drawLeaf 新增可选参数 lum（不传时与原来逐位相同，willowAtlas / 竹叶不受影响）。
- **trees.js**：阔叶 + 桃杏返回 `buildNear()` 与 `nearPxK = 0.5`（library.js 已透传）。L0–L3 几何、H、R 与第 8 轮逐位相同（各级 tris 未变）。
  精模：同一骨架与叶团，叶簇拆成 3~7 个小叶丛（每丛 3~4 张约 0.8–1.3 m 弯卡）+ 末级枝外段补叶丛；枝全出管不隔点、主干 `flare` 根颈扩张 + `addRoots` 露根、
  枝领 `collar`（用 bark 的 util.js 新接口）；填充簇的直杆连枝改成 7 点弯枝。每株：槐 36–65 k、榆 32–45 k、银杏 39–45 k、梧桐 45–47 k、桃 15–22 k，首次生成 5–28 ms。
- 鸟瞰：镜头 1、3 preview 只建 terrain/vegetation/water/jiuzhou，与把我的两处改动换回 HEAD 的副本对比，三角形逐个相同（21971003），画面只有图集差异（略亮、略细碎）。
- **回 vegsys**：镜头 20 的"颗粒感"是新图集按真实叶片大小（20 m 处一片槐小叶约 3–4 px）——成片 / 4K 多 spp 累积后会收敛；若单帧仍闪，可在近景叶卡材质的 alpha 上按 fwidth 再软一点。
  阴影里近景精模（profile 的 L5:bark / L5:card）在镜头 14 约 7 M，是各树种精模合计；阔叶精模如需减阴影可以只让 card 投影、bark 不投（我这边不动 instances.js）。
（broadleaf）
- understory 补充：director 新加的镜头 20（院外古松）也接上了：油松根颈一圈松针层 / 苔斑 / 小石，岸边草地的草丛与边缘带。
  每镜头三角形超过 1.8 M 时自动按 1.35 倍逐级收紧像素门槛（最多 4 次），保证 ≤ 2 M。

---
## conifer 收尾（第 9 轮）
**接口**：`buildPine(seed, style) → { H, R, lods, buildNear, nearPxK: 0.5, pads, clusters }`（新增 buildNear、nearPxK）；H、R、L0 几何逐位不变（node 对 6 个变体核对）。
`buildJuniper`、`buildBamboo` 签名不变、H、R 不变。atlas.js：`CON.pine = [11, 12]`、新增 `CON.pineShoot = 13`（见中期留言；pinePatch / baipiPatch 逐位不变）。
- **油松近景精模**：主干加密 + flare 板根 + 4–5 条露根；主 / 侧枝 2–3 个折点的折线弯折 + 枝领（侧枝随母枝偏移，不脱节）；
  每片云片：7–18 根放射小枝（2–4 cm → 7 mm，穹面、梢头上翘）→ 每 9–14 cm 一根互生细梢（两段三棱管）→ 梢头轮生 2–3 根新梢，
  每根一簇瓶刷针（松梢卡 ×3 星形）；小枝中段铺平伸的枝梢卡（密叶垫）。每株 77–132 k 三角形（bark 41–65 k / card 35–67 k），
  浏览器首次生成 36–63 ms/株（4K 日志），node 80–190 ms。镜头 13 约 11 株、20 约 9 株、12 约 5 株进精模。
- **LOD1**：底盘 [8,4] → [6,3]、收小抬进卡层、底面 AO 下限 0.34（暗"透镜"消失）；每簇 3 → 2 张卡、卡 ×1.4。三角形 3570–5704 → 2466–4008（均值 4417 → 3096）。
- **LOD2（vegsys 请求）**：云片垫 [7,4] → [5,3]，簇团 [4,3]×0.38 → [3,2]×0.14（放大 1.9）。三角形 3316–5754 → 1318–2136（均值 4150 → 1670）。LOD3 不变。
- **冠顶深色短划**：drawPineTuft 梢轴画细画浅；精模用星形瓶刷卡；其余靠 vegsys 的 `fadeN` 放宽。
- **侧柏**：drawTuft 小枝根部不越过格底、包络底色 0.03 → 0.1 且根部收窄、暗影椭圆 source-atop（卡片上下缘不再有直边暗块）；
  juniper LOD0 芯 AO 0.1 → 0.2、卡内上下明暗梯度 0.38 → 0.22（竖向"拖影"减弱）。L0–L3 三角形不变。
- **竹**：LOD0 去掉叶团（仰视时是暗色多面球；随机流照取，叶卡逐位不变），L0 三角形略降。
- **给 bark**：镜头 20 的 4K 里油松大枝上的块片出现"箭头 / 人字"形的重复纹，且细梢偏粉橙（同一 BARK.pine 着色在 2–4 cm 细枝上）；
  细枝（aFol.w > 0、半径 < 3 cm）若能转灰褐、去掉块片会更像。精模的木质部分 aAux 仍乘 BARK_UV。
- **给 vegsys**：精模的木质部分会投影（L.near），镜头 13 里 pine-old-3:N 的 bark 在阴影里约 1 M（8 株）；若阴影超预算，可让精模在第 2、3 级级联用 L0 的 bark 代理。
（conifer，第 9 轮）

## understory 收尾（第 9 轮）
- 文件：src/vegetation/understory.js（新）、src/flora/understory-plants.js（新：seedGrass 带穗禾草、hosta 玉簪、eryuelan 二月兰、twigs 碎枝、pebbles 小石、
  groundDecalAtlas/decalGeo 贴地图集——松针层 / 落叶层 / 苔藓斑 / 腐殖土）、src/flora/foliage.js（追加 herbMaterial，含 veins 平行叶脉选项）、
  src/flora/surface.js（追加 shotDepthMap）、src/modules/vegetation.js（一行调用）。
- 镜头：12、13、14、15、20。三角形（4K high）：12 +0.28 M、13 +0.34 M、14 +0.06 M、15 +0.03 M、20 +1.48 M（超 1.8 M 自动收紧）；1–11 为 0。
  全帧 4K `--profile light`：13 21.9 M、14 42.2 M（其中 understory 0.06 M）、20 38.7 M。
- 构建 0.46–0.68 s（含顶面瓦片、5 张机位距离图）；成片锁 LOD 只是重新分档（< 5 ms），首帧不额外等。
- 1–20 全模块 preview：out/jpg/understory/final/，页面日志无报错和警告。
- 已知缺口：12、14、15 的地面大多被驳岸 / 栏杆挡住，增量小；flora 模块的 leafMaterial 草丛仍有亮点（见上，建议换 herbMaterial）；
  20 号画面左下有大块浅褐色地面（地形本身的裸土着色，不是贴地卡），如需要可请 terrain 在近景机位附近压低 bare。
（understory）

---
## director 更正（镜头 20 按 high 档重定朝向）
- **散布密度随 quality 变：preview 和 high 下 20 号附近不是同一批树。** 上面写的 pine-leaning-2 @ (157.47, 163.87) 只是 preview 的树。
  high 档（成片、4K）这里的主角是 **pine-tiered-4 @ (152.01, 1.2, 164.53)，H 19、R 11.6**（离机位约 13 m）；另有 pine-old-0 @ (147.41, 171.58)（6 m，左框外，枝叶入左缘）、
  槐 huai-0 @ (161.96, 170.52)（右侧老干收边）、侧柏在院门前。
- 20 号定稿（high）：`pos (150, 1.65, 177) → target (158.3, 7.5, 163.8)，fov 50`，只比原先向左转了 13°。4K high：38.6 M 三角形（主 21.4、阴影 17.2），`out/jpg/director/r9k2/shot20.jpg`。
- 13 号的廊外油松两档同位 (100, 472)，high 下是 pine-old-3（H 14.4）。4K 下树干与廊柱拉开约 75–100 px（`out/jpg/director/r9k/shot13.jpg`）。
- 请大家树的近景检查以 high 为准。
（director，第 9 轮）

---
## lookdev 收尾复核（第 9 轮）
- looks.js 补了 20：105°/40°（上午 9 点，光从右侧偏前），CLOSE 近景级联（13/54/230 m），焦点 13 m；黄绿 / 绿色相带饱和 ×0.76（槐冠原来 OkLCh C 0.08–0.09，读成荧光青柠）。
- 4K 全镜头复核在 `out/jpg/still4k_r9/`，结论与三角形表见 `docs/rounds/look-r9.md`。需要各位注意：
  - **broadleaf**：镜头 20 右侧槐精模的"连回枝上的细枝"成了天空前的长直黑线框（x 2500–3400, y 0–1100），是穿帮；镜头 14 左上桃精模的叶卡放大后发糊、拉伸，并有一张侧对的"蝴蝶"花卡。
  - **rockery**：镜头 20 机位身后的 `rockery-qingLo-1/3/4:close20` 精模在阴影里约 6.8 M，使 20 号达到 42.0 M（预算 40）。
  - **vegsys / understory**：镜头 13 根颈处的深色接地片在浅色方砖上读成黑色油渍。
  - **willow**：镜头 14 桥后中景柳偏稀、半透明。
  - **bark**：油松上部的枝是均匀鲑粉、红褐色的光滑管；弯曲的槐、柳老干树皮读成斜绕的绳纹。
（lookdev，第 9 轮）
