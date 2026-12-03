# 第 2 轮报告汇总
各代理最终报告原文。第 3 轮代理据此了解现状、接口与待办。

## director

### 做了什么

镜头 1–5 和 11 已定稿写入 src/world/shots.js，布局和 COMPOSITION.md 也按简报改完。最后一次全模块 preview 渲染镜头 1、2、3、4、5、11，世界构建正常（约 9.8 s）。页面里有两条报错，都不是我引入的：fountains 加载失败（zodiac.js 没有导出 bakeAux），props 构建时也因同一原因抛错。

1. 反求相机
在 scratchpad 写了针孔相机工具：投影、LM 拟合，以及"锚点 → 目标像素"反算机位。用网格叠加图在参考图上读出柱脚、柱头、檐角的像素，对应到景区代码里的真实尺寸（正大光明殿柱网 33.5 m、出入贤良门 20.3 m、上下天光楼下层 15.4 m、方壶三座水中亭台心等）拟合机位，再渲染微调，前后共 6 轮。

拟合发现一个根本矛盾：四十景图是斜平行投影，东西向檐口画成水平线，进深方向向右上斜退。透视相机自由拟合时，要么跑到无穷远，要么方位转到 330° 左右、檐口斜 15° 以上。我的折中是：相机放在中轴东侧、朝向略偏西（338–357°），用 26–38° 的中长焦。主体的位置、大小、俯角和左右关系优先对齐，结果如下：
- **镜头 1**：出入贤良门几乎与 ref1 重合，正大光明殿略偏左约 60 px。
- **镜头 2**：岛上建筑群横跨画面下半，与 ref2 一致；顶边露出地平线和远山。
- **镜头 3**：楼阁居中，曲桥横贯全宽，两端出画；楼后院落的位置与 ref3 相符。
- **镜头 4**：从 fuhai 建议的机位出发，拉高并后退，让整座大岛落在中下部。
- **镜头 5**：三座水中亭的位置、间距与 ref5 的误差小于 50 px。

2. 布局改动（src/world/layout.js，已改，相关模块按 layout 读取即可）
- 镂月开云、茹古涵今两岛岛心半径由 185 改为 200，各外移 15 m，新岛心为 (±141.4, 141.4)。NINE_ISLANDS 的映射支持了可选的 r 字段。
- JIUZHOU_QINGYAN.island 东西由 ±120 收窄为 ±114（建筑实际只到约 ±100）。
- 俯视渲染确认两岛的院落都在岛内，水道离九州清晏院墙仍有余量。
- 但 heightfield 的 RING 仍把九州清晏矩形写死为 ±124，收窄要等 landscape 改为读 layout 才生效。
- 需要告知 landscape 和 jiuzhou，见待办。

3. 镜头 11
改为从东北园外高空向西南看：前景是西洋楼一线，中景是长春园大湖和福海（蓬岛、方壶），远景是九州、万寿山和连绵的西山，上方约三分之一是积云。

4. 远山
"山环水抱"需要的远山和园内土山，已把具体数值写进 landscape 的待办。FAR 我没有直接改：改它要同时升 FAR_VERSION 并重新烘焙，而 landscape 这一轮正在给远山加烘焙缓存，直接改容易冲突，所以交给 landscape 处理。

5. docs/COMPOSITION.md
重写了第 2 节"镜头"：方法、界画与透视的矛盾、定稿机位表（含与参考图的像素对照）、每个镜头的机位理由、画面要点和仍有的差距，以及本轮布局改动。镜头 6–10 的原表格行原样保留（归 xiyanglou）。新增第 4 节"第 3 轮待办"（按模块分）。

6. 第 1 轮点到导演的请求
- jiuzhou 要求拉近镜头 1–3、fuhai 给的镜头 4/5 建议、terrain 的两岛距离问题，都已处理。
- 镜头 9/10 归 xiyanglou，他们本轮已经改好。
- CONTRACT 里的带宽数字本来就是 250–350 KB/s，无需再改。

### 接口

shots.js：
- 镜头 1–5、11 的定稿机位（pos / target / fov）：
  - 1：[38.4,64.8,647.6] → [-32,-3.7,473.4]，fov 34
  - 2：[1.2,100,475.1] → [-14.6,35.6,172.3]，fov 26
  - 3：[-4.2,51.3,-40.9] → [-4.2,16.1,-123.8]，fov 54
  - 4：[849.6,107,107.7] → [833.7,25.6,-74.4]，fov 34
  - 5：[924.7,138.6,-219.4] → [898.2,17.2,-408.2]，fov 38
  - 11：[2410.5,380.2,-648.3] → [1631.5,218,-349.3]，fov 45
- 文件末尾追加开发用 URL 参数 camN=px,py,pz,tx,ty,tz[,fov]，临时覆盖镜头 N 的机位，只在浏览器端生效，node 端无影响。
- 镜头 6–10 的条目没有改动。

layout.js：
- NINE_ISLANDS 支持可选字段 r：镂月开云、茹古涵今设为 r: 200（原 185），新岛心为 (±141.4, 141.4)。
- JIUZHOU_QINGYAN.island 东西由 ±120 收窄为 ±114。
- 其余锚点（含 FAR）未改。

### 构建耗时

director 本身没有构建代码。最后一次全世界 preview 渲染（6 个镜头）：世界构建 9784 ms，1544 个 draw call；镜头 11 绘制约 77.6 M 三角形（preview）。

### 三角形

不适用（director 不产出几何）

### 已知缺口

各镜头与参考图仍有的差距（详见 COMPOSITION.md 第 2 节）：
- **镜头 1**：左半缺高大的土山和松林；殿后石峰群太小；殿前院是大片空方砖地；金水河的红栏杆和石桥不显眼；顶部是平坦树海，不是 ref1 的湖面和淡山。
- **镜头 2**：远山只是一线灰蓝；后湖周边缺土山和成团大树；岛上院落之间树少。
- **镜头 3**（最大差距）：楼后与两侧没有山，是平坦树海。另外楼阁立在岸上靠月台接桥（ref3 是楼直接临水）；曲桥栏杆是浅粉色实板；曲桥太长，两端出画。
- **镜头 4**：大岛是满铺建筑的方形台基（ref4 东半部是垂柳和自然岸）；顶部约 20% 露出福海北岸和方壶，ref4 是一片水雾。
- **镜头 5**：背景露出园外麦田；后山有两处白色陡坎；西侧拱桥位置偏远偏上；左侧爬山廊和亭子群基本看不到。
- **镜头 11**：园北界外是一条光秃草带，和园内树林之间是一道直线；长春园湖心大岛和绮春园没有建筑；园外树带沿田块排成直线，远看重复。
- **共性**：界画的斜平行投影无法用透视相机精确复现，这是方法上的折中。

其他：
- 九州清晏岛收窄要等 landscape 让 RING 改读 layout 才生效。
- 页面里的两条报错（fountains、props，都因 zodiac.js 没有导出 bakeAux）不是我引入的。
- 最终渲染只做了 preview，没有做 high 质量核对。

### 给第 3 轮的待办

给第 3 轮的待办（按模块）：

【landscape / terrain】
1. heightfield 的 RING 改读 L.JIUZHOU_QINGYAN.island（layout 已收窄到 ±114，现在写死 ±124）。镂月开云、茹古涵今的岛心已外移到 (±141.4, 141.4)，水体会随 NINE_ISLANDS 自动更新，请复查岛形。
2. 镜头 3：把北面外环土岗 [-20,-345,62,16,2.4,90] 前移到 z≈−290、加高到 22–24 m；在上下天光楼后院两侧（x≈±45、z −170…−200，避开慈云普护、杏花春馆的院落）各加一座 6–8 m 的小土阜。
3. 镜头 1：在正大光明西侧加一座 12–14 m 的土山，约 (−170, 430)、半径 45、拉长 1.8、走向 160°；寿山加高到 10–12 m。
4. 镜头 5：方壶背山在 x 780–1060、z −520…−640 形成不低于 20 m 的连绵山脊，挡住园外麦田；背山上两处白色陡坎（镜头 5 像素约 (330,280)、(1450,330)）和 rockery 一起查。
5. 远山：军都山 FAR.jundushan.height 建议从 [700,1300] 改为 [900,1600]，spine 的 z 乘 0.85（拉近），然后升 FAR_VERSION 并重新烘焙。导演没有直接改，避免与烘焙缓存冲突。
6. 镜头 11：园北界（北界河以北）的光秃草带要补地被、树和园墙，避免出现一道直线边界。

【vegetation】
- 镜头 2：九州清晏岛院落之间、后湖对岸，做出"松柳成团"、屋顶从树间露出。
- 镜头 1：西侧土山（地形加好后）满栽油松；殿前院古松再大一些。
- 镜头 11：园外树带不要只沿田块长边排成直线。
- 注意：镜头机位已改，相机周围的避让区会按 SHOTS 自动更新。

【jiuzhou】
- 请把 islandSite(…, 2, 172, …) 和 9 号岛的搜索起点改读 L.NINE_ISLANDS 的 center（r 已改为 200）。
- 镜头 1：殿前院缩小或加树；金水河的红栏杆和石桥要在门前清楚可见。
- 镜头 3：楼阁下层直接临水、压在桥上；曲桥栏杆改镂空彩色花栏；两翼缩短到约 ±50 m，让两端亭子入画。

【fuhai】
- 镜头 4：大岛只在西部和中部布置院落，东半部留给成片垂柳和自然岸；南面踏跺、码头放大；湖面加船。
- 镜头 5：西侧单孔拱桥移到与前排水中亭同一进深（约 z −350）；左侧爬山廊与亭子要能入画。

【rockery】
- 镜头 1：殿后石峰群在画面里太小，又被树挡住，峰石林可向殿后 (20…60, 400…440) 靠近、加高。
- 镜头 5：背山白色陡坎（同 landscape 第 4 条）。

【look-dev】
- 镜头 11 建议午后侧光（太阳方位约 200°、高度约 30°），让西山有明暗。

【新内容（待分配）】
- 长春园含经堂建筑群、绮春园建筑群，镜头 11 里做出远景体量即可。

【工具说明（各代理可用）】
- 调机位时可用 --params "camN=px,py,pz,tx,ty,tz,fov" 一次构建试多个镜头，只在浏览器端生效。

### 渲染

- out/jpg/director/final/shot1_cmp.jpg
- out/jpg/director/final/shot2_cmp.jpg
- out/jpg/director/final/shot3_cmp.jpg
- out/jpg/director/final/shot4_cmp.jpg
- out/jpg/director/final/shot5_cmp.jpg
- out/jpg/director/final/shot11.jpg
- out/jpg/director/top_houhu.jpg

## fuhai（第 2 轮）

### 做了什么

本轮完成的工作：

1. 方壶胜境（ref5）
- 两层楼阁全部改用 arch-cn 的 buildHall({storeys:2})，原来"下层盝顶 + 上层殿堂 + 自制木栏杆"的叠放拼法已删除。涉及：琼华楼、蕊珠宫、前台两座方楼、中台和后台的配楼、二层楼廊。
  - 有 porch 参数的楼，下层带前廊；上层门窗通过 doors2 设置，upperHeight 取柱高的 0.86 倍。
  - 前殿哕鸾殿改为重檐。
  - 近景已核对（测试视角 14、15、16）：腰檐、平坐挑台栏杆、上下层衔接，以及楼廊与方楼的平座、腰檐交接都正常。
- 西侧单孔拱桥换成 ARCH.buildBridge({type:'arch1'})，桥位和桥长按 waterSDF 动态求取：沿桥轴找出西湾水面区间，桥身长 14–22 m，剩余水面两端用青石驳岸桥台补齐。东桥台接半岛驳岸，西桥台与桥头亭的台面齐平。
- 西岸爬山廊改用 arch-cn 游廊（三元组折线，随坡升高）。
  - 由北向南 5 个节点：西北土岗顶的六角重檐亭、坡上方亭、桥头亭、南亭、尽端临水小轩，与 ref5 左侧"廊—亭—轩"一线对应。
  - 亭、轩台座为虎皮石，从地形以下砌起，台面取台座范围内的地形高点。
  - 廊段按地形每约 9 m 加一个折点，保证廊地坪高出地形至少 0.15 m；廊两侧沿坡砌虎皮石护基，消除悬空和穿插。
  - 廊东侧登记了 'fuhai-clear' 空地带，避免散布的树木挡住镜头里的廊。
- 中台照 ref5 补了陈设：铜鹤、铜鹿、香炉各一对，白花树一对（植被库没有玉兰，用桃代替）。院内孤植树都加了汉白玉方形树池（新增 Site.courtTree）。
- 修正了两处挂点：前台石灯原来有一处落在水里；中台石灯与殿前石灯位置重复，已去掉重复的一组。

2. 蓬岛瑶台（ref4）
- 核对了 landscape 的岛内压平：岛内地形为 1.0，我的岛内草地为 1.18，驳岸顶 1.6，三者不冲突。
- 建筑群与 ref4 逐项对照：前排宫门加配房、正殿、东侧二层畅襟楼、西侧红栏高台和小亭、后殿、北岛小院、东岛六角亭。
- 屋面分了等级：主体用绿琉璃黄剪边，前排配房用纯绿，附属建筑改为灰瓦绿剪边，比第 1 轮少了俗艳感。
- 新增 shoreDress：沿三岛驳岸内侧确定性地散放湖石、灌木、桃柳，避开踏跺和桥头。
- 北岛玉宇改为坐在 1.25 m 高的虎皮石台上，周围有湖石，南面踏跺下到岛面，与 ref4 北岛高起的样子一致。
- 树木和湖石的挂点高度改为草地高度（1.18），不再悬空。
- 岛间的曲桥和平桥仍为红木栏杆，已在全世界渲染中核对。

3. 沿岸景点
平湖秋月、接秀山房、涵虚朗鉴、湖山在望、雷峰夕照、望瀛洲、澡身浴德：离镜头 4/5 机位 600 m 以内时改用近景 LOD（有筒瓦、椽子、走兽），目前 7 处都在范围内。已用近景机位核对平湖秋月和接秀山房，中景质量可以。

4. 挂点
继续推送 lantern、plaque、urn（ding/incense）、statue（crane/deer）、boat、rock（peak/group/lump）、specimen_tree（含 shrub）。props 已在消费：全世界渲染里能看到画舫、小舟、铜鹿、香炉、石灯。

5. 镜头
导演已改了 shots.js：镜头 4 为 [849.6,107,107.7]→[833.7,25.6,-74.4]，fov 34；镜头 5 为 [924.7,138.6,-219.4]→[898.2,17.2,-408.2]，fov 38。在这两个最终机位下核对过，建筑都在构图里，没有问题。另外渲染了我的建议机位作对比，见 requests。

页面日志里本模块没有报错和警告。最后一次全世界 preview 渲染镜头 4、5，世界没有被弄坏。

### 接口

engine.registry.fuhai 不变：{ islands, surfaceAt(x,z), sites, timing }。

ctx.js 中的 Site 新增两个方法：
- hallWorld(X, y, Z, heading, spec)：用世界坐标放建筑。
- courtTree(x, y, z, species, size, {pit, tag, alt})：画汉白玉树池，登记 'fuhai-treepit' 占地，并推送 specimen_tree 挂点。

arch.js 适配层：
- 两层楼阁直接用 ARCH.buildHall({storeys:2, upperHeight, doors2, porch})，不再返回 upperY/upperSize（ctx 里的木栏杆分支不会再触发）。
- archCorridor 可接受 spec.stepped，透传为 buildCorridor 的 stepped:true。arch-cn 目前忽略这个参数；等 arch 实现阶梯（叠落）廊后自动生效。

footprints 新增的 tag：
- 'fuhai-clear'：爬山廊东侧的空地带，植被和水生植物会让开。
- 'fuhai-treepit'：树池。
桥台、桥头登记为 'fuhai-revet' 和 'fuhai-bridge'。

slots 新增或变化：
- statue：方壶中台的铜鹤、铜鹿。
- urn：方壶中台的 incense 香炉。
- rock：kind 'lump' 的岸边湖石，来自 shoreDress，蓬岛三岛约 30 余处。
- specimen_tree：species 'shrub' 灌木；鹤鹿旁的白花树为 species 'peach'，另带 alt:'magnolia'。
- 爬山廊沿线：松、柏、桃，外加 rock group。

TEST_VIEWS：
- 视角 0、1 改为我建议的镜头 4、5 机位。
- 新增视角 13：西岸爬山廊。
- 新增视角 14：前台楼阁近景。
- 新增视角 15：中台院落。
- 新增视角 16：前台西楼与楼廊衔接。

layout、shots、heightfield 等共享文件我都没有改动。

### 构建耗时

preview：约 1.15–1.29 s（蓬岛 ~130 ms，方壶 ~610–680 ms，沿岸 ~170–190 ms）。沿岸景点改为近景 LOD 后，沿岸部分从 47 ms 增加到约 180 ms。high：约 1.95 s（蓬岛 229 ms，方壶 1056 ms，沿岸 317 ms）。全世界 preview 构建约 7.3 s，high 约 33 s（大部分是其他模块）。

### 三角形

preview 约 4.41 M，high 约 7.84 M，共 56 个网格（draw call）。比第 1 轮多出的部分来自：沿岸景点改为近景 LOD（约 +0.4 M）、西岸桥、廊和亭（约 +0.5 M）、蓬岛与方壶新增的石作，以及 arch-cn 本轮自身的更新。

### 已知缺口

1. 爬山廊目前是"沿坡斜置"的游廊，不是真正的阶梯（叠落）廊。arch-cn 还没有 stepped 参数；我已经传了 stepped:true，arch 实现后会自动生效。廊段中间按地形加了折点，几段屋面之间是搭接的，近看坡度变化处可能有轻微的屋面交叠。
2. 背山面水的感觉依然偏弱。导演机位下，方壶背后基本被树和平地占满；ref5 那种层叠的青山（含西北岗上的松林、峰石）还没出来，这主要归地形和植被。
3. ref4、ref5 都是界画式的斜平行投影，透视相机无法同时对上。我做了相机拟合，残差约 110 px，最后只能凭构图取舍。
4. 植被库没有玉兰树种，中台的白花树暂用桃代替（挂点带 alt:'magnolia'）。
5. 方壶中台和后台的铺地面积仍大而空，比 ref5 稀疏。后台北侧两座卷棚房从高机位看会被二层楼挡住。
6. URL 参数 fhTemp=1 回退到临时生成器时，西岸的拱桥和爬山廊不会生成（它们只走 arch-cn）。
7. 岛间的曲桥和平桥仍用我自己的石作和红木栏杆，没有换成 ARCH.buildBridge 的 zigzag/flat。外观可以，只是风格与 arch-cn 不完全统一。
8. 沿岸景点之间没有专门的园路连接，只靠 terrain 的湖滨土路。

### 给第 3 轮的待办

1. 导演：现在的镜头 4、5 已经核对过，构图里的建筑没有问题。供参考，我的建议机位（渲染见 out/jpg/fuhai/sug/）：
   - 镜头 4：pos [796,62,100]，target [830,3,-72]，fov 34。岛位于画面中下部，前排、北岛、东岛都完整入画，上方留有大片湖面，更接近 ref4。现在的机位俯角偏陡，岛的南缘踏跺被画框下沿切掉。
   - 镜头 5：pos [862,88,-238]，target [892,6,-455]，fov 52。西岸拱桥、爬山廊和岗顶亭会出现在画面左侧，东院在右侧，中轴三台居中偏右，与 ref5 的左右布局一致。
2. arch：
   - buildCorridor 请支持 stepped:true（阶梯/叠落廊），按台阶分段、屋面逐段跌落；fuhai 已在传这个参数。
   - 两层楼阁的平坐挂檐板，近看是一整条素绿色宽带，建议加平坐斗栱或彩画挂落。
   - 曲桥栏杆希望有更细的木栏杆选项，之后我可以把岛间小桥换成 ARCH.buildBridge。
3. 地形（landscape）：方壶背后的山已经加高到 21 m，但从镜头 5 的高机位看几乎不显。建议加大起伏，并在方壶后山与西北岗之间做出层叠的山脊线，让 ref5 的"背山"能读出来。另外西湾两侧有几处陡坎的灰色岩面过于整齐（拱桥北面、东院西面），请柔化。
4. 植被：
   - 请增加 magnolia（白玉兰）树种。fuhai 的挂点带 alt:'magnolia'，jiuzhou 也推送了 magnolia。
   - 方壶后山和西北岗请多种油松，并配合峰石。
   - 爬山廊东侧的 'fuhai-clear' 带内请保持空旷。
5. props：已能看到画舫、小舟、铜鹿、香炉、石灯。方壶中台 sx*11.5 处的铜鹤似乎没有放出来，可能被 free/claim 冲突剔除了，请核对。fuhai 的 statue/urn 的 size 单位是米。
6. 水体：'fuhai-clear' 带延伸到了爬山廊外的岸边，会少量剔除那里的芦苇，属于预期行为。

### 渲染

- out/jpg/fuhai/fin/shot4.jpg
- out/jpg/fuhai/fin/shot5.jpg
- out/jpg/fuhai/sug/shot4.jpg
- out/jpg/fuhai/sug/shot5.jpg
- out/jpg/fuhai/sug_high5.jpg
- out/jpg/fuhai/w7_court.jpg
- out/jpg/fuhai/r2_v16.jpg
- out/jpg/fuhai/r2_v14.jpg
- out/jpg/fuhai/r2_v13.jpg
- out/jpg/fuhai/r2_v11.jpg
- out/jpg/fuhai/w2/shot5.jpg
- out/jpg/fuhai/w3/shot4.jpg
- out/jpg/fuhai/w3/shot5.jpg

## lookdev（观感/调色/天空）

### 做了什么

1. 积云重写（src/core/sky.js）。原来的做法是阈值化 3D 噪声，近看就成了碎噪声贴片。现在改成显式云团：三套错开、互相旋转的格网，分别出大朵、中朵和碎云，每格至多一朵，每次查询邻近 2×2 格。每朵云平底，约 25% 高度处最宽，顶部是穹顶，轮廓再用 Worley 加 Perlin-Worley 做出花椰菜状鼓包。细节侵蚀只在边缘轻微起作用，并随距离淡出。是否有云、天气场取值都按格中心计算，否则会切出直边。离机位越远的格子云越少，地平线不再铺成一片棉絮。云底 1700 m，最大厚度 900 m。
   步进也一并修了：粗步长设上限 380 m；粗细步进切换加了滞回，修掉云边来回振荡造成的空洞和点阵；细步长随云团半径缩小。
   出图效果：受光顶部暖白，底部蓝灰，边缘柔和，逆光有银边。用 clouds 测试视角 0–4 检查过。
   高空卷云改成稀疏、低对比、沿风向拉长的纤维状（默认量 0.12）。
   天空更符合北京轻霾：天顶 0.13/0.30/0.82，uSkyFalloff 从 6 降到 4.5，地平线的乳白过渡更缓。
2. 新建 src/modules/clouds.js：build 登记 registry.clouds，test 有 5 个视角（平视、仰视、高空俯瞰、逆光、地平线）。
3. 重写 looks.js：11 个镜头全部用 sunRel 相对机位布光，已按导演和 xiyanglou 第 2 轮的新机位核对。
   - 俯瞰 1–5：上午光从画面右侧来（方位约 100–110°，高度 36–38°），院落南立面受光，屋面有明暗。
   - 6、9、10：午后光从左前方掠射，勾出壁柱和浮雕。
   - 8：机位朝东，只能用右后方的西南光（120°/50°）。
   - 11：机位已改为自东向西，光从左侧来。
   - 统一用略暖的白光 SUN_WARM。用 LV() 打开自动色调曲线，目标取美术圣经的分位，不模仿绢本或铜版画的颜色。西洋楼镜头用 XY_GRADE（曲线强度 0.9，曝光 0.78），否则天空会被压成暗灰蓝。
4. 空气透视：俯瞰镜头加了 AERIAL_ATMO（uHazeLow 0.00008/300 m）。远处林带逐层变浅变蓝，西山保留灰蓝轮廓，近景不再发闷。
5. 后处理（pipeline.js）：
   - 本地色调映射减弱（Fine 0.15、Mid 0.3、Large 0.18、Sky 0.12），去掉"HDR 感"和天空的颗粒感。
   - 蓝色色相饱和度 0.9 → 1.22，晴空不再是灰蓝石板色。
   - 新增屏幕空间 AO：只在 quality.ao（high/ultra）下启用，从深度重建位置和法线，12 个余弦加权半球采样，每个子帧随机旋转后累积，半径随视距变化，1800 m 外淡出。
   - 用 high、8 spp 渲染了镜头 2、3、6、8、9：软阴影、AA、泛光都正常；AO 在台阶、栏板、檐下给出接触阴影，没有光晕。
6. 最终 preview 全世界 11 个镜头：页面日志没有报错或警告（中途看到的 fountains/props 的 bakeAux 报错是 zodiac 改动中的临时状态，最终渲染已消失）。亮度分位（p02/p10/p50/p90/p98）大多落在目标内：
   - 镜头 1：15/30/100/199/233
   - 镜头 6：12/31/113/202/235
   - 镜头 9：9/30/111/200/235
   - 镜头 4：p02 20、p50 94，略偏离；镜头 5、11 见已知缺口。

### 接口

- SKY 的 uniform 名称全部保持不变，只改了默认值：uCloudCover 0.5、uCloudScale 1、uCloudBase 1700、uCloudThick 900、uCloudSigma 0.03、uCloudAmbient 2.1、uCirrus (0.12, 8500, 0.6)、uZenith (0.13, 0.30, 0.82)、uSkyFalloff 4.5。skyDensity 的 GLSL 签名变了，但它只在 sky.js 内部使用。
- GRADE 新增 uAoStrength 0.55、uAoRadius 0.012、uAoFar 1800。quality.ao 为真时，pipeline 给 sceneRT 挂上 DepthTexture，并加一个 aoRT。
- looks.js 导出 heading、sunRel、LOOKS。内部常量有 SUN_WARM、AERIAL_ATMO、XY_GRADE、XY_SKY。
- clouds 模块会写 registry.clouds = { SKY }。
- 没有改 layout、slots 或 shots。

### 构建耗时

clouds 模块构建约 0 ms；云噪声纹理生成 8 ms

### 三角形

clouds 模块不增加三角形（天空穹顶本来就有，渲染开销在着色器里）

### 已知缺口

- 在 preview（1 spp）下，部分小块或远处的云边缘仍有轻微抖动点阵；high 下累积后是干净的。
- AO 是乘在整幅画面上的，缝隙里的直射光也会被轻微压暗，所以强度设得保守（0.55）。preview 下不启用 AO。
- 镜头 5 的 p50 只有 75：大片深色水面，自动曲线的斜率上限拉不上去。镜头 11 的 p02 是 21，园外农田远景偏灰绿。这两点更多取决于水色和农田材质。
- 镜头 8：COMPOSITION 要求光从左前方来，但机位朝东时那等于太阳在北边，物理上不可能，所以改用右后方的西南光。西洋楼汉白玉在掠射光下仍偏灰，石材反照率和纹理可以再调。
- 积云还没有在地面投下云影，属于可选的增强。
- 卷云和积云目前没有逐镜头摆放（uCloudOffset），云在画面里的位置是随机的。

### 给第 3 轮的待办

- water：福海和后湖的平面反射在 preview 下呈块状（镜头 4、5 的建筑倒影是马赛克）；谐奇趣南湖（镜头 6）的水面几乎是死黑绿色，没有立面倒影。请检查反射分辨率和 uSkyRefl。
- xiyanglou：大片汉白玉和铺地在受光面读成水泥灰，建议铺地反照率略暖，立面加些色温变化。镜头 9 的方塔在铜版画里是白石，现在偏米色，可以接受。
- terrain：园外农田远景（镜头 2、11）是均匀的黄绿条带，颜色单调。建议加大田块之间的色相差，远处加一点淡蓝。
- director：布光全部用 sunRel 相对机位朝向，机位再变也成立。如果把镜头 8 换成从西南斜看，就能实现"光从左前方来"。
- 所有人：quality.ao 现在由 pipeline 的 SSAO 实现，材质自己的 o.ao 钩子照常叠加。GRADE 新增 uAoStrength、uAoRadius、uAoFar 三个参数，可以在 looks 里按镜头覆盖。云的天空参数：uCloudCover（格子有云的概率，默认 0.5）、uCloudScale、uCloudBase、uCloudThick、uCirrus。

### 渲染

- out/jpg/lookdev/final/shot1.jpg
- out/jpg/lookdev/final/shot2.jpg
- out/jpg/lookdev/final/shot3.jpg
- out/jpg/lookdev/final/shot4.jpg
- out/jpg/lookdev/final/shot5.jpg
- out/jpg/lookdev/final/shot6.jpg
- out/jpg/lookdev/final/shot7.jpg
- out/jpg/lookdev/final/shot8.jpg
- out/jpg/lookdev/final/shot9.jpg
- out/jpg/lookdev/final/shot10.jpg
- out/jpg/lookdev/final/shot11.jpg
- out/jpg/lookdev/hq2/shot8.jpg
- out/jpg/lookdev/hq2/shot3.jpg
- out/jpg/lookdev/hq/shot9.jpg
- out/jpg/lookdev/cl_v0.jpg
- out/jpg/lookdev/cl_v1.jpg
- out/jpg/lookdev/cl_v3.jpg
- out/jpg/lookdev/cl_v4.jpg

## xiyanglou

### 做了什么

第 2 轮西洋楼完成的工作：
1）布局：按 refs/plans/xiyanglou-plan.jpg 量测（202 px = 100 m，旋转 6.5°，以谐奇趣为锚点），重新标定 XIYANGLOU 各楼的位置。黄花阵以东整体西移约 108 m、北移约 60 m；方河改为 143×50；线法山、线法画随之调整。HILLS 中线法山那一行改为引用 XIYANGLOU.xianfashan.center。
2）镜头 6–10 对照铜版画重新取景。6 号：谐奇趣南面隔湖正视。7 号：花园（黄花阵）高位俯视。8 号：海晏堂西面正视。9 号：观水法宝座前看大水法。10 号：远瀛观正面，台上看过去无遮挡。
3）海晏堂：
 - 南北立面提到中景精度（4 开间，门、琉璃嵌饰、阳台）。
 - 新建东侧蓄水楼"锡海"：两层连廊、带拱廊的庭院两翼、工字形主体，主体两端有绿琉璃庑殿顶；锡海水箱带凸起嵌板，水池挂点名为 '海晏堂锡海'。
 - 下段楼梯改为 60° 弧形，内侧加"跌水"栏墩，共 cascadeRail：每墩有水槽和卷草出水口，出水口发出 arc 水柱，用 hit 指向下一级水槽。外侧是实心弧形栏板。
 - 池前沿加了一圈 S/C 卷草浮雕。屋面压低。楼前两侧有孤植树挂点。
4）细部：
 - 科林斯壁柱柱头重做：钟形柱头体，下排 3 片、上排 2 片莨苕叶，加 45° 角叶、茎卷、角涡、小中涡、双层顶板和团花。
 - 壁柱面原来的扭曲长条改成逐个缩小的钟形花串（husk chain）。
 - 汉白玉材质：lichen 低时压掉粗黑斑，近看不再像麻点。
5）线法画：新建 mural.js，用 canvas 程序化生成 1024×768 的西洋街景透视画（共 6 种，可镜像），作为画屏贴到线法画墙上。
6）线法山东西门：改为三开间可穿行的门楼，有筒拱券顶、侧墙、地面、屋面栏杆和卷草顶饰。
7）方河：新建 waterworks.js，做条石驳岸、压面石、岸顶铺装带、池底，两长边各有一处下水踏步。
8）谐奇趣：
 - 南湖：terrain 没挖出水体时由本模块自砌，包括驳岸、湖底、7 m 台岸和三面栏杆（南岸平台已去掉，不再挡镜头 6）。湖水用 water.createPoolWater 生成，URL 加 lakeWater=pool 可切换为池水。
 - 海棠池：外壁加卷草浮雕带；池中放 8 组叠石，每组配贝壳和喷水。
9）大水法、远瀛观：
 - 远瀛观方楼上层降为 3 m 的阁楼，中央重檐加大加高（11.2 m，高 5.2 m），现在是全楼最高处（ref10）。
 - 两侧各有两排高锥形修剪树（stdcone），立在石花台上。
 - 龛前池水位的 +0.6 bug 已修正。
10）修剪树：新增 'tcone'（4–5 层叠锥加尖顶）和 'stdcone'（裸干加高锥冠），谐奇趣、方外观、海晏堂、大水法的修剪树都换成了这两种。
11）喷泉接口：
 - 分层喷泉（tier）挂点带 rim（碗半径）和 lip（碗沿世界 y）。
 - pool 挂点新增 rimY 字段，level 等于水面，也就是 rimY − 0.16，与池壁顶一致。
 - 跌水 arc 水柱带 hit。
12）林木：黄花阵北侧林带、东西树带和谐奇趣两侧大树，都以 specimen_tree 挂点交给 vegetation 种植。
全部模块 preview 渲染镜头 6–10（out/xiyanglou/r2c），页面日志中没有本模块引入的报错或警告。

### 接口

- layout.XIYANGLOU 按平面图重新标定，新增 fountain、size 等字段。HILLS 中线法山一行改为跟随 XIYANGLOU.xianfashan.center。
- 新增 slots：
  - jet：新增 rim（分层碗半径）、lip（碗沿世界 y）、hit（[x,y,z]，水柱在该点截断，用于跌水）。
  - pool：新增 rimY（池壁顶世界 y），level = 水面 = rimY − 0.16。新增水池 '海晏堂锡海'。谐奇趣海棠池中新增 8 股 arc 水柱。
  - specimen_tree：新增 {pos, species, size}，用于海晏堂楼前和黄花阵、谐奇趣周边的林木。
- 新库：
  - xiyang/mural.js：muralTexture(variant, mirror)、muralMaterial(variant, mirror)，canvas 透视画。
  - xiyang/waterworks.js：buildFanghe、buildSouthLake。
  - topiary 新增 'tcone' 和 'stdcone' 两种。
  - ornament 的科林斯壁柱柱头重做。
- 南湖水面使用 water.createPoolWater({shape, level, depth: 1.4, calm: 0.55})；waterSDF < -3 时（terrain 已挖湖）跳过自建。URL 参数 lakeWater=pool 可改用池水挂点。
- 测试视图：海晏堂新增 view 2–5（view 5 为柱头特写）；新增 part=xianfashan；线法画新增 view 1。

### 构建耗时

xiyanglou 586 ms（preview，全部模块下）；整个世界 27.7 s，其中 fountains 约 20 s。

### 三角形

xiyanglou 4.92 M（preview），单独构建海晏堂为 1.39 M（preview）和 2.11 M（high）。

### 已知缺口

- 镜头 6：
  - 湖面是 createPoolWater 生成的，偏暗绿，倒影弱；用 lakeWater=pool 的池水版更蓝。最好由 terrain 在 waterSDF 里挖出这片湖，用上平面反射。
  - 画面右下角有一棵近景树。
- 镜头 7：黄花阵北墙位于 z ≈ -717，超出 GARDENS/gardenSD 边界（-700）。迷宫背后的林丘还偏平，没有 ref7 那样的山丘感。
- 镜头 9：大水法在画面中仍偏小。两株层叠修剪树的位置和铜版画一致，但比例偏大。花坛纹样较简单。
- 镜头 10：前景高锥树较密，略挡两侧。远瀛观的柱子还缺 ref10 那样密集的雕饰（只有绞绳柱）。
- 科林斯柱头的叶片仍比较块状，只在近景可用。
- 线法画是程序化的 canvas 画，风格偏卡通。
- 谐奇趣池中的叠石雕塑只是简化的石块加贝壳，没有海兽造型。
- fountains 构建耗时约 20 s，jets 共 283 股，其中本轮新增约 60 股。

### 给第 3 轮的待办

- 给 terrain/landscape：
  - pads 现在由 XIYANGLOU 自动生成（strip ±15 加各楼的 size），请确认已同步到新坐标。
  - 黄花阵北墙在 z ≈ -717，请把 GARDENS/gardenSD 的北界外扩到 -730 以下。
  - 可选：在 waterSDF 中挖出谐奇趣南湖（x 1272–1388，z -473..-427，水位约等于场地标高 + 0.5）。挖了以后本模块会自动跳过自建湖。
  - 方河按 fanghe.center/size（143×50，圆角 2）挖，驳岸已经对齐。
- 给 fountains：
  - tier 挂点已带 rim 和 lip，请用它们让水落在碗沿。
  - pool.level = 水面 = rimY − 0.16，请以此为准，不要再自行加偏移。
  - arc 水柱的 hit 字段用于跌水截断，请支持。
  - 新增水池 '海晏堂锡海'；龛前池水位的 bug 已修正。
  - 当前 284 股水柱、约 20 s 构建，建议 preview 下按距离或质量合并、降采样粒子。
- 给 vegetation：
  - 请保护镜头 6–10 新机位的视廊，尤其是 6 号机位 [1330,17.5,-370] 前方的近景树。
  - specimen_tree 挂点中使用了 locust、cypress 两个物种名，请在 ALIAS 中映射（建议 locust→huai、cypress→bai）。
- 给导演：
  - HILLS 中线法山已跟随锚点，请复核。
  - 镜头 6–10 的最终参数见 shots.js，可用 camN= 覆盖参数微调。

### 渲染

- out/jpg/xiyanglou/r2c/shot6.jpg
- out/jpg/xiyanglou/r2c/shot7.jpg
- out/jpg/xiyanglou/r2c/shot8.jpg
- out/jpg/xiyanglou/r2c/shot9.jpg
- out/jpg/xiyanglou/r2c/shot10.jpg
- out/jpg/xiyanglou/r2b/shot8_cmp.jpg
- out/jpg/xiyanglou/hyt_v5h.jpg
- out/jpg/xiyanglou/hyt_v1.jpg
- out/jpg/xiyanglou/r2c_pool.jpg

## arch

### 做了什么

1) 新写 tower.js，加了 buildTower，支持 1~3 层楼阁。下层可以是周围廊、敞开或封闭；各层之间有腰檐，平座带挑出、滴珠板和如意齿、托木或挑梁头、走马板，上面围一圈闭合的镂空木栏杆；上层可以收分（setback），可加挂落和坐凳；各层共用首层斗口。buildHall 传 storeys>=2 时自动转给 buildTower，旧接口不变。
2) 重写游廊 corridor.js。转角支持斜接（miter，屋面按平分面裁切，外角有戗脊）和转角攒尖（cuanjian）。爬山廊有两种：沿坡度斜铺（climb 'slope'）和按间跌落（'step'），另外支持 heightAt 地形函数和 foundation 基座。可做单面墙（left/right/both/outer/inner，白墙、红墙、灰墙），墙上开什锦窗（多种窗形加棂心），还有挂落、坐凳和美人靠。檩改成按间分段，每间一幅包袱彩画。
3) 新写 joinery.js（小木作）。棂心图案有 8 种：万字、步步锦、灯笼锦、龟背、冰裂、直棂、回纹、亚字。提供镂空彩色木栏杆（寻杖式、花栏）、带花牙子的挂落、坐凳楣子，以及带什锦窗的墙。桥的 wood 栏杆也改用它。石栏杆 balustrade 加细了：望柱头（仰莲加火焰宝珠）、柱身海棠池线、华板起框和凸心、盆唇、荷叶净瓶、八角寻杖。
4) 斗栱按斗口制放大，dk 夹在 0.075 到 0.15 m 之间，并加了一层撑头木。新写 beasts.js，用 SDF 生成仙人和龙、凤、狮、天马、海马、狻猊、押鱼、獬豸、斗牛、行什，另有垂兽和正吻。正吻是张口龙头加卷尾，带剑把和背兽。这些网格按种类缓存，近景和远景用不同精度。
5) 重画了 painted.js 里的彩画。和玺的金龙改为渐细龙身，带鳞、背鳍、三爪足、张口龙头、角、须和火焰珠。旋子的旋花改为退晕的逗号形瓣，有二路瓣、头路瓣、旋眼螺旋和四角栀花。苏式包袱跨檩、垫板、枋三段；包袱心交替画青绿山水（远山加皴线、舟、松、亭、飞鸟）或花鸟（折枝花加小鸟），找头里加了聚锦（圆光、扇面、海棠）。图集布局和 atlasRect 都没变。
6) API.md 已补上 buildTower、游廊 v2 选项、小木作和 v2 细部说明，index.js 也导出了新接口。所有改动都向后兼容。
7) 性能方面：near 下 detail<0.9 时棂心格眼放大 1.4 倍，三角形少了约 20~30%；far 只用平板棂心，走兽用拉伸体。
验证：在远端渲了测试集 set=3 的 0~10 号视角、默认集的视角 2 和 5、彩画图集，以及世界镜头 2、3、5（preview，全部模块参与）。都没有 error 或 warn，九州和福海场景正常。

### 接口

新增：buildTower(o)（storeys 1~3、bays、depth、heights、lower 'gallery'|'open'|'closed'、setback、waist、pingzuoH、balcony{out,pattern,style,frame,lattice,accent}、upperGallery、seats、guaLuo、doors）。buildCorridor 新增选项：corner 'miter'|'cuanjian'、climb 'slope'|'step'、heightAt、foundation、wall/wallStyle/windows/windowShapes、back、guaLuo/guaLuoPattern、seatPattern；签名不变。小木作：woodRailing(kit, pts, o)、guaLuo(kit, xa, xb, yTop, z, o)、zuoDeng(kit, xa, xb, y0, z, o)、wallWithWindows(kit, xa, xb, y0, y1, o)、latticePanel、latticeSegments、shijinShape、SHIJIN_SHAPES。geom.js 新增 clipBuilder(src, planes)。buildBridge 的 rail:'wood' 新增 railPattern、railStyle、railFrame、railLattice、railAccent。buildFrame 可传 dk。测试入口：arch_cn --params set=3，视角 0~10。旧接口全部兼容。

### 构建耗时

测试集 set3：preview 约 310~380 ms，high 约 520 ms。32 m L 形游廊：detail 1 near 约 150 ms，far 约 22 ms。二层楼阁：detail 1 near 约 210 ms，detail 0.5 约 100 ms。世界 preview 镜头里 jiuzhou 1277 ms、fuhai 1083 ms，总构建 7.4 s。

### 三角形

32 m L 形游廊：detail 1 near 63k，detail 0.5 near 40k，far 9.6k~16k。二层楼阁：detail 1 near 133k，detail 0.5 near 73k，far 16k~36k。三层五彩楼阁 detail 1 约 347k。测试集 set3 preview 0.83 M，high 1.27 M。世界镜头 2/3/5 preview 共 1424 次绘制调用。

### 已知缺口

- 正吻的龙形还偏团块，近看像海马，细节（鳍、须）不够锐利；走兽在远一些的距离下只能看出轮廓。
- 卷棚歇山的山面转角处有一个发暗的小构件，第 1 轮就有，原因在 roof.js，还没修。
- 跌落廊放在平地测试场上时基座悬空，放到地形上是正常的；斜铺的爬山廊上，什锦窗形状有轻微剪切变形。
- 三角形增加了：殿 hall7 在 detail 1 时从 209k 涨到 269k（主要是石栏杆）；测试集 set3 preview 约 0.83 M，high 约 1.27 M。世界 preview 镜头里九州 3.72 M、福海 4.17 M，在预算内。
- 彩画图集分辨率仍是 2048，贴近到 1 m 以内看会有点糊；包袱心是程序化的简画。
- 九州和福海还没有改用 buildTower 和爬山廊，所以世界镜头里还看不到楼阁和平座的新效果。

### 给第 3 轮的待办

- jiuzhou / fuhai：凡是楼阁（如上下天光、蓬岛瑶台的楼），改用 buildTower({storeys, lower:'gallery', balcony:{...}})，或 buildHall({storeys:2})（会自动转给 buildTower）。山地游廊传 heightAt: (x,z)=>地面高度，并设 climb:'step' 或 'slope'；靠墙的廊用 wall:'outer' 加 windows 开什锦窗；水边木桥用 rail:'wood', railPattern:'wan'。各项参数见 src/arch-cn/API.md。
- 导演：如果要在近景镜头里展示彩画和走兽，请给一个贴近檐口的镜头，可参考 arch_cn 测试集 set=3 的视角 10 和默认集视角 5 的取景。
- 下一轮可做：正吻和走兽的 SDF 细化、卷棚山面那个暗构件的修复、彩画图集改用 4096 或按区域分块高清。

### 渲染

- out/jpg/arch/s3_v0.jpg
- out/jpg/arch/s3_v1.jpg
- out/jpg/arch/s3_v3.jpg
- out/jpg/arch/s3_v4.jpg
- out/jpg/arch/s3_v5.jpg
- out/jpg/arch/s3_v7.jpg
- out/jpg/arch/s3_v9.jpg
- out/jpg/arch/s3_v10.jpg
- out/jpg/arch/t_v2.jpg
- out/jpg/arch/t_v5h.jpg
- out/jpg/arch/atlas.jpg
- out/jpg/arch/world/shot2.jpg
- out/jpg/arch/world/shot5_cmp.jpg

## landscape

### 做了什么

第 2 轮景观改动，覆盖地形、植被、叠石三块，水体只做了一部分。

地形（src/world/heightfield.js、src/terrain/*、layout 里的 HILLS/CANALS）
- ① 金水河：按 regular 规则渠道实现（宽 7 m，略弯，z≈546–561）。西段接西部溪，东段在 (420,360) 汇入水池，连进水系。规则水体单独用 regularWater() 求距离，不加岸线噪声。福海方河也改走这条路径。
- ② 方壶胜境后山：主峰 [900,-562] 高 21 m，东西各加一座侧岗。
- ③ 蓬岛岛内地坪压平到 1.0 m（fuhai 的院内草坪在 1.18 m）。
- ④ 坦坦荡荡金鱼池：池心 (-168,2)，内框 25.4×17.4 m，池底比地坪低 1.75 m，接口为 HF.tantanPond()。
- ⑤ 上下天光岛：半径增加 15 m。
- ⑥ 西洋楼台地：xiyangPads() 按 xiyanglou 的新 XIYANGLOU 布局自动生成，包括整条带状台地、黄花阵和各单体建筑。长春园园界北扩到 z≈-780，gardenSD 和着色器里的 tGardenSD 同步修改，林带能包住黄花阵。
- ⑦ 陡坎：新增 SCARPS，共 4 段（寿山南坎、寿山东坎、上下天光后山坎、方壶后山坎）。坎前是平地，坎后是带噪声的坎顶、向后渐缓。lod.js 用 detailZones 给这些区域加密网格。
- ⑧ 远山侵蚀网格：改用 loadOrBuild 预烘（新文件 src/bake/terrain.js，远端已烘好 terrain-far-v1-160.bin），加载时间从数秒降到 2–6 ms。
- ⑨ 湖底接缝：chunk 裙边改为双面，索引缓冲随之加大。
- 寿山加高 8→13 m。

叠石（src/rockery/*、src/materials/stone.js）
- 陡坎上沿坎线叠 3–6 层黄石，石块退进墙面、带洞穴，坎顶加散石。lod 1 镜头里能读成成片的黄石峭壁。
- 驳岸按景区等级分三种：
  - 条石驳岸（ashlar）：宫苑核心台地旁、前湖、金水河，共 1372 m；
  - 虎皮石墙（rubble）：一般院落临水，共 992 m；
  - 其余为自然叠石，共 4091 m。
- 太湖石调成青灰色；青石驳岸和黄石的顶面压暗。
- 峰石附近的树冠整体避让（rock/rockery 足迹挡住整个树冠）。

植被（src/vegetation/*、src/materials/foliage.js）
- 垂柳：LOD0 640 条交叉枝条；LOD1/2 缩小芯体、加宽枝条，中景不再像水母。
- 松树：LOD1/2 改用扁云团加簇团，云层不再像卡片。
- 近景大树：cgAO 底值 0.45→0.52，各树种分别设置 deepK，不再发黑。
- 树色：standTint 给每片林子加低频色差。
- 竹：bamboo 挂点额外长 3–6 丛；白墙 wall 足迹前沿墙种竹（西洋楼除外）。
- 院落树种：COURT_W 按院落配置（12 处）。
- 建筑周边：院内空处、山体、岸边、湿地、林团的密度都调高，建筑被树包住，屋顶从树冠间露出。
- 园外：林带改成不规则的成组树（35% 的田埂不种树，带缺口、错位、偶有第二排），另加田间林团和孤树。
- scatter 接受 jiuzhou 挂点的相对尺度 size（小于 3 时当倍数用）。

水体（src/water/plants.js）
- 镜头 5 前景 160–260 m 范围的芦苇只留约 40%。
- 荷花遮罩避开所有非 trail 足迹（含 fuhai-revet 与岛内）。

验证：全模块 preview 渲染了镜头 1–11，镜头 3 另跑了一次 high 质量（spp 4），我的模块没有报错或警告。

### 接口

- registry.terrain.scarps = HF.scarpLines()，格式为 [{name, pts:[{x,z,nx,nz}], yF, H, az}]。
- registry.terrain.tantanPond = HF.tantanPond()，格式为 {center, inner, outer, floor}。
- heightfield 新导出：SCARPS、scarpLines(step)、detailZones()、tantanPond()；PADS 里的西洋楼项改为 xiyangPads() 自动生成。
- layout.CANALS 支持 regular:true，即规则渠道，不加岸线噪声、用条石驳岸（金水河已用）。
- farfield.loadFarGrid(o)：远山网格经 loadOrBuild 预烘，名称为 terrain-far-v1-160，用 node tools/bake.mjs terrain 烘焙。
- compose.revetment 新增 o.style，可选 'natural'、'ashlar'、'rubble'。
- compose.yellowBand 新增 o.trim 和 o.setback(t, rng)。
- scatter：
  - fpFree 规则：rock/rockery 足迹挡住整个树冠，trail/revet 只要求树干避开 1 m；
  - slot.size 小于 3 时视为相对倍数；
  - COURT_W 按院落配置树种权重。
- gardenSD 和 tGardenSD 的长春园北界扩到 z≈-780。

### 构建耗时

preview：
- 地形 2987 ms（远山 2 ms，sdf 350 ms，mesh 1992 ms）
- 水体 302 ms
- 叠石 73 ms
- 植被 735–752 ms

high：
- 地形 6480 ms
- 水体 476 ms
- 叠石 87 ms
- 植被 897 ms

### 三角形

preview：
- 地形 6.29 M（682 chunks）
- 叠石 7.30 M（16081 块）
- 植被 6.3–6.4 万株

high：
- 地形 15.99 M
- 叠石 10.60 M
- 植被 104076 株（镜头 3 实际绘制约 4.99 M 三角形）

### 已知缺口

1. 福海水面网格接缝没有修（src/water/surface.js 未动），留到下一轮。
2. 镜头 3、5 里后山的读感仍然弱：新镜头俯角大，整片被树冠盖住，看不出参考图那种松林覆盖、层叠的青绿山。根子在于园内土山真实只有 8–21 m，靠加密树冠来补。
3. 陡坎黄石块的尺寸偏均匀，近看有点像砌砖。
4. 树冠整体偏均匀的团状。园外林带在镜头 7 和 11 里仍能看出点阵感。高质量下 belt 有 3.6 万到 5 万多株，数量偏多。
5. 条石驳岸和虎皮石墙都是用青石变体拼出来的，虎皮石没有专门的白灰勾缝贴图。
6. 垂柳 LOD0 改动后没有单独出近景测试图，只在全景里看过。
7. 本轮没有单独做水体模块（water.js）的回归测试图。

### 给第 3 轮的待办

- jiuzhou：
  - 正大光明前的铺装和围墙压在金水河上（z≈546–561，x -60…60），请在河道处断开，或改成桥和涵洞，只保留已做的桥。
  - 坦坦荡荡金鱼池的水面请按 registry.terrain.tantanPond（或 HF.tantanPond()）给出的 center、inner 和 floor 下沉，现在水面浮在地坪上。
  - islandSite(8) 的参数如果改了，请通知我同步。
- fuhai：蓬岛岛内地形已压平到 1.0 m，院内草坪在 1.18 m，请确认不再穿插；福海水面接缝如果属于 fuhai 自建的水面，请认领。
- xiyanglou：
  - PADS 现在按 XIYANGLOU 各项的 center/size 自动生成，新增单体请在 XIYANGLOU 里写 size。
  - 黄花阵北缘已在园界内，林带可以包住；镜头 7 后景是农田，如需园墙请自行加。
- 导演：
  - 镜头 3、5 如果想要参考图那种后山层叠，建议把相机压低 10–20 m，或把 target 往后山方向抬。
  - 也可以授权我把九州外环土岗整体再加高 4–6 m。

### 渲染

- out/jpg/landscape/b/shot1_cmp.jpg
- out/jpg/landscape/d/shot2_cmp.jpg
- out/jpg/landscape/shot3_high_cmp.jpg
- out/jpg/landscape/a/shot4_cmp.jpg
- out/jpg/landscape/b/shot5_cmp.jpg
- out/jpg/landscape/c/shot6_cmp.jpg
- out/jpg/landscape/d/shot7_cmp.jpg
- out/jpg/landscape/b/shot8_cmp.jpg
- out/jpg/landscape/c/shot9_cmp.jpg
- out/jpg/landscape/b/shot11.jpg
- out/jpg/landscape/w0.jpg
- out/jpg/landscape/w1.jpg

## jiuzhou

### 做了什么

第 2 轮 jiuzhou：临时构件已全部换成 arch-cn，院落地面和小品补齐，金水河、坦坦荡荡金鱼池落地，锚点改为从 layout 读取。全世界 preview 下镜头 1、2、3、11 都渲染正常，页面日志里没有本模块的报错或警告。

1. 临时构件全部替换（src/sites/jiuzhou/arch.js、roof.js 已删除）
- 楼阁（上下天光、清晖阁、朗吟阁、竹薖楼、茂育斋）改用 arch-cn 第 2 轮的 ARCH.buildTower：下层檐廊、腰檐、平坐镂空木栏杆、上层。
- 上下天光的平坐栏杆做成白框绿棂，接近 ref3 的白栏杆。
- 慈云普护自鸣钟楼改为 buildTower 三层方楼，逐层退进。
- 若 arch-cn 没有 buildTower，自动退回 buildHall({storeys:2})。
- 曲桥改用 ARCH.buildBridge zigzag 加 arch-cn 镂空彩色木栏杆（万字花栏，绿框红棂、金色柱头）。桥亭石台、楼前月台和下水踏跺都重做了。
- 靠墙的游廊（碧桐书院、坦坦荡荡、茹古涵今）改成 arch-cn 单侧实墙廊（wall:left/right），墙上开什锦窗。
- 岛间平桥改为 arch-cn 石板平桥。
- 九州清晏南北码头的栏杆改为 arch-cn 望柱栏板，并加了下水踏跺。

2. 院落细节：新文件 ground.js
写进 arch-cn Kit，使用 arch-cn 材质族，按材质与建筑合并。
- 海墁方砖：约 3 m 网格，墙根和边缘积尘加深，有斑驳。
- 条石甬路：中心条石逐块实体，长短不一、微有高差；两侧条砖带，外缘青石牙子。宽路（≥6 m）中心改用汉白玉御路。
- 散水：每座殿堂、楼阁的台基四周自动生成。
- 树池：方形或圆形，孤植树挂点落在池内。
- 其他小品：卵石花街、实心石台、青石踏跺（带垂带）、石砌驳岸与压面石。
- 新做构件：
  - 红色竖棂木栏杆；
  - 石板御河桥（微拱、仰天石、分水尖桥墩、抱鼓石）；
  - 一字影壁（须弥座、砖柱枋框、菱形盒子、四岔角，红墙黄瓦帽）；
  - 旗杆（夹杆石、铁箍、方斗、宝珠）。
- 摆放：
  - 正大光明殿前院从殿身铺到出入贤良门，东西到院墙，四株古松入树池，加东西向甬路。
  - 宫门前院、大宫门外广场全部海墁，大宫门外加一对旗杆和南端影壁。
  - 四合院：铺地、十字甬路、树池（海棠/玉兰）、湖石；正房前一对盆树。
  - 坦坦荡荡池四周海墁，加金鱼缸挂点。
  - 牡丹台改为汉白玉台身加土面。

3. 金水河（ref1）
- terrain 已在 z≈556–564 挖了河道。jiuzhou.js 里的新函数 jinshui 沿 waterSDF 零等值线追踪两岸，河道改线后不用改代码。
- 院墙内两岸砌青石驳岸和压面石，上立朱红竖棂栏杆，桥头留口。
- 中轴架 9 m 宽石板御河桥；西段若有窄水面，再架一座小平桥。
- 宫门前院按两岸南北极值分成两片铺装，甬路在桥头断开。东西红墙在河道穿墙处断开。
- 河道登记了 'river' 占地，供 water 剔除御河里的芦苇。

4. 坦坦荡荡金鱼池
- 院落中心直接取 heightfield.tantanPond() 的池心 −(0, 2)，和 terrain 挖的池坑完全对齐。
- 池壁、池底、汉白玉栏杆（北面留口）、知鱼亭石台（自池底砌起）和北面石板平桥都已重做。
- 池水用 water 模块的 createPoolWater，水面比池沿低约 0.8 m，散射色压暗。

5. 按 layout 读取
- 环岛院落中心取 layout.NINE_ISLANDS 的 center，支持导演加的 r 字段。
- 主岛排除框取 JIUZHOU_QINGYAN.island。
- 九州清晏原点取 JIUZHOU_QINGYAN.center，正大光明、大宫门、上下天光照旧从 layout 取。
- 本轮导演把镂月开云、茹古涵今的 r 改成 200、收窄主岛，用新 layout 重跑后结果正确。

6. 其他
- 远景 LOD 阈值 420→320 m（镜头已拉近）。
- 测试入口统一为真实世界测试，新增 14 个近景机位（view 0..13）。
- 可选参数 jzStats=1 会打印各景区三角形数。

### 构建耗时

preview 约 1240–1420 ms（全世界构建中）；high 约 1980–2040 ms

### 三角形

preview 3.72 M（LOD 阈值调到 320 m 之后；调整前为 4.21 M）；high 6.88 M（这个数在 LOD 调整之前测得，调整后没有重测，实际应略低）；12 个合并组（每个景区按材质合并）；全世界 preview 镜头 1–3 约 1825 次 draw call

### 已知缺口

1. 楼阁依赖 ARCH.buildTower。它已从 arch-cn/index.js 导出，但 API.md 还没写入、READY 也没更新；如果签名再变，towerCN 需要跟着调。没有 buildTower 时会自动退回 buildHall({storeys:2})。
2. 自鸣钟楼是方形三层楼，ref 是六角形，arch-cn 楼阁暂不支持多边形平面。
3. 坦坦荡荡池水在俯视下仍偏亮绿，近景正常。
4. 金水河近景里水面不明显，看起来像暗绿色的浅沟。实测河床约 -0.8 m、水位 0，应由 water 的水面着色决定。
5. 镜头 1 出入贤良门前右侧有一株柏树长在铺装旁边。那里不是本模块的挂点，应是 vegetation 的散布或行道种植。
6. 大面积海墁在俯视中略显单一；目前靠树池、甬路、散水和 props 的灯、狮、炉打破。
7. 三角形增加主要来自 arch-cn 第 2 轮构件更细（镂空挂落、木栏杆、楼阁）：
   - 正大光明约 1.6 M、九州清晏约 1.86 M、上下天光约 0.95 M（high）；
   - ground 地面小品只占约 0.16 M。
8. ref2 里九州清晏院落更密、屋顶更多，本轮没有再加建筑。
9. 岛上一些院落（天然图画、杏花春馆）地面仍以草地为主。

### 给第 3 轮的待办

- 给 water：
  - 金水河是 7 m 宽的石砌御河，近景里水面几乎看不出来，请检查窄河道的水面与吸收效果；
  - 宫门区御河已登记 'river' 占地，请据此剔除芦苇和菖蒲（第一次 applyShot 时按 footprints 剔除）；
  - createPoolWater 可否加一个 tint/scatter 参数，供院内小池调成墨绿深色。
- 给 vegetation：
  - 出入贤良门前铺装旁那株柏树请按 footprints 避开 tag 为 paving/path/river 的区域；
  - 树池挂点 specimen_tree 的 y 已是池内土面高度，种类有 pine/crabapple/magnolia/wutong/bamboo/apricot/willow；
  - 正大光明殿前院的四株古松在树池中。
- 给 props：
  - 新挂点 tag：planter 'pot_tree'（species 'pomegranate'，四合院正房前成对盆树）、urn 'fish_vat'（坦坦荡荡金鱼缸）；
  - 大宫门外已有旗杆和影壁，lion 和 lantern 位不变；
  - 自鸣钟楼的匾额由楼阁 plaque 挂点发布。
- 给 arch：
  - 请把 buildTower 写进 API.md 并更新 READY；
  - 楼阁希望支持六角或八角平面（自鸣钟楼）；
  - 平坐栏杆希望有白色漆（ref3 上下天光，目前用 marble 键代替）。
- 给导演：
  - 镜头 1、3 已和 ref 对上：出入贤良门、两朝房、金水河、红栏、御河桥、正大光明殿与月台香炉；上下天光楼阁、两侧曲桥、方亭和六角亭；
  - 镜头 3 若想更像 ref3，可以略降俯角，让曲桥栏杆更读得出来；
  - 新近景测试机位：--test jiuzhou --view 11（四合院人眼）、12（金水河御河桥）、13（金鱼池）、8（大宫门影壁旗杆）。

### 渲染

- out/jpg/jiuzhou2/shot1.jpg
- out/jpg/jiuzhou2/shot1_cmp.jpg
- out/jpg/jiuzhou2/shot2_cmp.jpg
- out/jpg/jiuzhou2/shot3_cmp.jpg
- out/jpg/jiuzhou2/shot11.jpg
- out/jpg/jiuzhou2/w12h.jpg
- out/jpg/jiuzhou2/w11.jpg
- out/jpg/jiuzhou2/w13.jpg
- out/jpg/jiuzhou2/w2.jpg
- out/jpg/jiuzhou2/w6.jpg
- out/jpg/jiuzhou2/w8.jpg
- out/jpg/jiuzhou2/w10.jpg

## fountains

### 做了什么

第 2 轮：十二生肖重做（ZODIAC_VERSION 5），鹿犬重做（ANIMAL_VERSION 3），新增錾刻铜材质，水效延用第 1 轮的粒子方案。

1. 十二生肖兽首（src/sculpt/zodiac.js 全部重写）。
   - 每个兽首用一整块面楔，下颌与头骨连成一体，修掉了牛、龙、马下巴浮空和缝隙的问题。
   - 眼睛由 eyeParts 自动按表面深度嵌入眼窝，加上眼睑壳和刻出的瞳孔。眼睛不再是外凸的球，兔眼也已缩小。
   - 耳朵由 earPart 做成带耳窝的扁壳；修正了内挖的偏移，猪、狗的耳朵不再是平片。
   - 马口鼻改长、整体仰角调过。虎首修了腮帮，加了王字和条纹。
   - 毛发不再用几何噪声，改为在着色器里錾刻：烘焙时求出曲面参数 (φ, ψ) 写进 eng，类型写进 aux.z。
     - 着色器沿毛流画一绺一绺的发束，绺内 4 到 6 道平行发丝向梢收拢，槽里积暗。
     - 发丝过细（约小于 2.5 像素）时自动淡出，避免远处闪烁。
     - 鳞、羽、皱纹、羊须仍保留几何纹理。
     - 换成曲面参数后，第一版"位置·方向"现算方案的摩尔纹已消除。
2. 十二座袍身由 POSES 表按序号区分：
   - 坐姿：盘腿或跪一膝（分左右）；身体前倾和扭转各不相同。
   - 两臂姿势各异，各持物件：鼠笔、牛鞭、兔扇、龙珠、马剑、羊卷轴、猴杖、狗书；虎、蛇、猪是拱手袖，鸡双手放在膝上，猪的肚子加大。
   - 袖口截平、挖出袖口洞并加锐边；衣褶改为锐峰，加了胸前斜褶和束带下的放射褶。
   - 束带结改为实心并集，原来的洞已消除；领口改成右衽交领加立领。
   - 头部改为 HEAD_SCALE 1.3，脖子改粗改短，不再显得像长颈鹿。
3. 逐鹿群（src/sculpt/animals.js）。
   - 腿改为带骨节的关节链，加分趾蹄和爪。
   - 鹿：桶形躯干，加肩、腿肌肉；头向一侧转，抬起右前腿，加不规则斑点。
   - 三只猎犬各取一个姿态（奔跑、腾跃、扑击），口鼻细长，玫瑰耳，戴项圈。腾空的犬加了支撑柱。
   - 鹿犬同样烘焙 eng，与兽首共用錾刻材质。
4. 新文件 src/fountain/bronze.js（zodiacBronze 材质）。
   - 兽首用打磨红铜色，袍身包浆偏暗，鹿犬带铜绿。
   - 凹腔处积锈、凸棱磨亮；錾刻的凹凸和 AO 都由屏幕导数求出。
   - 调试参数 ?engDebug=1/2 可直接显示錾刻高度或可见度。
5. 水。
   - jets.js 已读取 xiyanglou 新给的 jet.rim / jet.lip：海晏堂 tier 喷泉的 rim 1.72、lip 2.0 按盘沿生成漫溢水帘和落水点。
   - spray.js 仍是第 1 轮的五种粒子：水滴拖影、颗粒水花团、细雾、溅起水滴、落水白沫圈。本轮没有再改：水柱顶部已散成拖影和水珠（不是圆团），落水点有白沫圈和溅滴。
   - 透明感和阳光高光的专门改进本轮没做（见缺口第 5 条）。
6. 烘焙已在 Mac 上并行完成：LOD0 和 LOD1 全部，文件名为 zodiac-*-l{0,1}-v5-head/body 和 animal-*-l{0,1}-v3。
   - 本地构建：单尊生肖 LOD1 约 4.4 s，鹿约 2.7 s。
   - 运行时直接读烘焙文件，模块构建约 200–240 ms。
7. test() 新增两个视图：view 7 是虎首特写（看錾刻），view 8 是马、羊坐像中景。
8. 用最终版 shots.js 渲染了 8、9 号镜头（全部模块，preview），页面日志中没有本模块的错误或警告。

### 接口

1. zodiac.js 导出：
   - ZODIAC_TOP = 1.06：名义坐像顶高，台座按 size × ZODIAC_TOP 计算高度。
   - bakeAux、bakeEng（新签名：eng 为 Float32 vec2 曲面参数，类型写进 aux.z）。
   - 供 animals.js 复用的部件函数：partOf、partE、partER、partC、partBX、partT、earPart、eyeParts、locks、boxSeg、partPair。
2. 新文件 fountain/bronze.js：zodiacBronze({ color, dark, patinaColor, roughness, wear, patina, engrave（单位 m）, debug })，几何体需要带 aux 和 eng 两个属性。
3. 烘焙文件名升级为 zodiac-{kind}-l{lod}-v5-head/-body 和 animal-{deer|hound0..2}-l{lod}-v3。
4. jets：已读取 slot.rim 和 slot.lip（tier 型）。
5. fountains 模块新增 URL 参数 engDebug；test 视图增加 7（虎首）和 8（马、羊）。

### 构建耗时

读烘焙时模块构建 197–246 ms；Mac 上并行烘焙 LOD0 约 46 s（3 个进程），LOD1 约 23 s

### 三角形

8、9 号镜头（全部模块）里本模块 3878k；测试场景（全部用 LOD0）5446k

### 已知缺口

1. 錾刻纹仍有缺陷：
   - 广度优先积分出的 (φ, ψ) 在不同积分路径汇合处有接缝；Jacobi 松弛 48 次后只是减轻，近看仍能看到发束错位和局部拉伸，看上去略像木纹。
   - 想彻底解决，需要按毛流场做真正的 N-RoSy / 参数化。
2. 袍身和手：
   - 手偏圆钝，手指不够清楚。
   - 盘腿的膝盖一圈略显鼓胀。
   - 羊的卷轴、马的袖口在近景里形状有些怪。
3. 兽首：虎脸仍偏平；兔耳偏长；狗、猪的毛发錾刻还比较浅。
4. 鹿犬：鹿腿仍偏细；扑击姿态的猎犬前腿生硬；支撑柱是简化处理。
5. 水本轮没有升级：
   - 水柱没有专门的折射或透明着色，阳光高光只来自粒子的 HG 相函数前向散射。
   - 白沫和波纹仍是粒子圈，没有在水面上做法线波纹。
6. 构建时间与三角形：
   - 不走烘焙、在运行时现建时，LOD0 很慢：单尊 10 到 40 s 以上，龙最重。因此必须保证 generated/ 里的 v5、v3 烘焙文件存在。
   - 8、9 号镜头里本模块共 3878k 三角形；测试场景用 LOD0 时为 5.4M。

### 给第 3 轮的待办

给 xiyanglou：
1. 9 号镜头（大水法正面）里，前景两棵高大的层叠修剪树正好挡住中间池里的逐鹿群，鹿犬几乎看不到。请把这两棵树向两侧挪开，或调低它们，或微调相机。
2. 8 号镜头（海晏堂西面）里，十二生肖坐在两侧台阶边的台座上，只占几十个像素，而且挤成一团，看不出各自的兽首。如果原画视点允许，可以把相机略向前推、压低一点；或者在两侧台座上把生肖的间距拉开。
3. 8 号镜头里，生肖口中的水柱几乎看不见（场景中只有 1 股是自动生成的口吐水，其余由你方显式提供）。请确认 jets 里生肖口部的出水口方向对着池心，水柱高度足以在画面中读出来。
4. 9 号镜头左上方天空里有几条细长的弧线，像是某组侧喷水柱的高度或速度过大，喷出了画面。请检查 waterworks / dashuifa 里两侧喷泉的 height 参数。

给导演：
- generated/ 只存在于 Mac 上。改了雕塑代码后请确认烘焙流程会重新运行 `node tools/bake.mjs fountains`（本轮已生成 v5、v3），否则浏览器会在运行时现建，非常慢。

### 渲染

- out/jpg/fountains/t_v0.jpg
- out/jpg/fountains/t_v1.jpg
- out/jpg/fountains/t_v3.jpg
- out/jpg/fountains/t_v7.jpg
- out/jpg/fountains/t_v8.jpg
- out/jpg/fountains/shots/shot8.jpg
- out/jpg/fountains/shots/shot9.jpg

## props + flora（道具与点景、近景花草）

### 做了什么

第 2 轮新建 props 和 flora 两个模块，全部是程序化几何，实例化绘制，按投影像素选 LOD，可复现（RNG 定种子，没有用 Math.random 或 Date）。用 tools/remote.sh 跑了全模块的镜头 1–10（preview），另跑了镜头 1 和 8 的 high 质量，日志里没有本模块的 error 或 warning。

【props】
- 石灯笼：须弥座、八角柱、六角灯室、攒尖顶。
- 宫灯：六角红纱、金框、流苏，挂在檐下。
- 石狮：SDF 雕刻的蹲狮，有卷毛、张口、项圈铃铛。雄狮踩绣球，雌狮抚幼狮，按"左雄右雌"成对配对，坐在须弥座上。
- 铜器：鼎、香炉、铜鹤、铜鹿（SDF）、日晷（倾角 50°）、嘉量亭、太平缸（缸内有水面）。
- 匾额：canvas 图集，蓝底或黑底金字楷书，从右往左写，有金框。
- 船：画舫、小划子、龙舟。船身分色带，水线以下深色，在 y=0 的水面上有倒影。
- 消费的挂点：lantern、lion、urn、statue、plaque、boat。正大光明月台额外加了东侧日晷、西侧嘉量和两口太平缸，用 footprint 判定是否在月台上。
- 石狮和铜鹿走 loadOrBuild 烘焙缓存，props 构建 74 ms。

【flora】
- 墙根、台基根沿 footprint 周边成簇长杂草、狗尾草、车前和蒲公英莲座、苔藓垫。
- 铺地缝草和苔藓：远处极稀，离镜头机位近才变密。
- 孤植树下的铺地上撒落叶。
- 景区周边草地按噪声成片点缀野花，有紫花地丁、委陵菜、荠菜三种。草地几何是真实近景几何，不重复 terrain 着色。
- 牡丹台：每个 planter 挂点铺一块松土，种满成片牡丹，五种花色，每块以一两种颜色为主。
- 菜畦：青砖埂、土垄，种白菜或葱。
- 盆栽：殿堂台角（urn tag=hall 的挂点里约一半）、九州各殿踏跺两侧放青花或豆青盆石榴。
- 西洋楼：楼前和镜头 6–10 的前景沿视线成对排方桶柑橘（朱漆金箍）。8、9、10 三个镜头已确认摆放合适。
- 贴地方法：新写 flora/surface.js，用 96 m 瓦片懒加载，俯视渲染各模块的顶面高度，所以台面、铺地、地形都能放准。
- 在镜头 6–10 前景摆放用的是 surface 高度和平整度判定，忽略了 'xiyanglou' 整楼包围盒；被前景压住的位置靠 footprints 排除。

【效果】
- 镜头 8、9、10 的西洋楼前庭现在有成排的盆树，海晏堂和远瀛观前庭不再空着。
- 镂月开云牡丹台花色成片。
- 正大光明月台上有鼎、鹤、缸、日晷、嘉量。

### 接口

- 新增 engine.registry.props = { stats, sets, plaques, buildMs }。
- 新增 engine.registry.flora = { stats, instances, surfaceTiles, buildMs, surface }，其中 surface 是 TiledSurface，h(x,z) / edge / normal / has / obj 可以给其它模块复用来贴地放置。
- props/lod.js：
  - InstSet(name, levels[{parts:[{geo, key|mat, depth}], px}], {cast})，parts 里新增可选的 depth（customDepthMaterial），用于摇摆叶片的阴影。
  - 全局 onShot / onUpdate 时按投影像素重新分配 LOD。
- flora 放的花盆会登记 footprints.addCircle(x, z, 0.45·s, 'flora-pot')。
- props 和 flora 都提供测试场景：`--test props|flora`，参数 `world=1&mods=...` 加载真实世界，`pv=x,y,z,tx,ty,tz,fov` 覆盖视角 0。
- 消费的 slots：
  - lantern、lion、urn（tag 为 hall 时分给 flora 放盆栽）、statue、plaque、boat。
  - planter（peony、vegetable_bed）、specimen_tree（用来撒落叶）。
- 依赖的 registry：jiuzhou.sites、fuhai.sites、xiyanglou.buildings。
- 用到的 engine.moduleRoots：贴地时排除 vegetation、water、fountains、clouds。
- 共享文件没有改动。

### 构建耗时

- preview：flora 约 790 ms（植物库 37 ms，96 个 surface 瓦片），props 74 ms（狮、鹿已烘焙）。
- high：flora 964 ms，props 74 ms。
- 镜头 8 的 high 质量全世界构建 14.0 s；跳过 flora 和 props 时是 12.9 s，两个模块合计约增加 1.1 s。

### 三角形

按 high 质量渲染统计对比（不带 / 带 flora 和 props，skip=flora,props）：
- 镜头 1：draw calls 2449→2668（+219），三角形累计计数 198.3M→201.8M（+1.7%）。
- 镜头 8：draw calls 1900→2103（+203），三角形累计计数 125.6M→130.9M（+4%）。

这里的三角形是 12 spp 加阴影 pass 的累计计数。按 12 spp 粗略折算，每帧 flora + props 约 0.3–0.45M 三角形（含阴影）。

实例数：
- flora（high）共 14353 个实例：草 6404、苔藓 3437、狗尾草 1458、莲座 1281、野花 691、落叶 527、牡丹 235、盆 136、柑橘 64。
- props 共 252 个：宫灯 110、匾额 69、石灯 24、狮 16、鼎和炉 13、鹤 6、鹿 4、船 6、日晷 1、嘉量 1、缸 2。

单件 LOD0 三角形：石狮约 99k、牡丹 11k、石榴 7.9k、柑橘约 15k。

### 已知缺口

- 镜头 1–5 是 65–140 m 高的鸟瞰：近景花草和小道具在画面上只有几个像素，大院子的"空"主要还是靠鼎、灯、缸这类中型陈设来补。正大光明前庭仍然偏空，如果要更满，需要导演决定是否增加陈设规模。
- 九州清晏的鼎挂点 (±6, 2.24, 185.9) 落在殿内，被遮住了。
- 福海有 28 个匾额挂点没有文字，暂时从备选名池里取名。
- 牡丹和石榴是低多边形叶片，近距离 3 m 以内能看出叶片是平的。
- 青花盆的色带用顶点色插值，边缘略软。
- 测试场景里，细茎植物的影子在 test ground 上出现条带。全世界渲染里没看到，但没有专门检查。
- 镜头 6 的柑橘排可能在南湖近岸，画面中不明显，没有专门检查。
- 改了石狮或铜鹿的生成器后，必须升 LION_VERSION / DEER_VERSION，并在渲染节点上执行 `node tools/bake.mjs props`，否则会读到旧的缓存。

### 给第 3 轮的待办

- jiuzhou：九州清晏殿前的 tripod/censer 挂点 (±6, 2.24, 185.9) 在殿身内部，请移到月台前沿。另外请给九州主殿两侧补 lion 挂点（目前只有出入贤良门那一对是清楚的），并给 tag='hall' 的石狮挂点标出是否属于主殿。
- fuhai：请给 plaque 挂点补 text 或 name（现在有 28 个是空的）。
- xiyanglou：如果希望前庭柑橘按铜版画的真实位置摆，请发布 garden_pot（或 planter species='citrus'）挂点，flora 会优先消费这些挂点。现在是按镜头视线自动成排摆放的。
- 导演：
  - 镜头 1 的正大光明大院仍然偏空。是否在甬路两侧加成排的石灯或铜缸？如果要加，需要 jiuzhou 出挂点，或授权 props 自动布置。
  - 渲染节点需要保留 generated/props-*.bin 烘焙缓存（同步时已排除 generated/）。

### 渲染

- out/jpg/props/s1.jpg
- out/jpg/props/s2.jpg
- out/jpg/props/s3.jpg
- out/jpg/props/s4.jpg
- out/jpg/props/s5.jpg
- out/jpg/props/s6.jpg
- out/jpg/props/s7.jpg
- out/jpg/props/s8.jpg
- out/jpg/props/s9.jpg
- out/jpg/props/s10.jpg
- out/jpg/props/s8_high.jpg
- out/jpg/props/pw_v0.jpg
- out/jpg/props/fw_v0.jpg
- out/jpg/props/fw_v1.jpg
- out/jpg/props/f_v1.jpg
- out/jpg/props/f_v3.jpg
