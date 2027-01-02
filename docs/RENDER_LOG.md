# 渲染与制作流水（V4–V13.62）

本文是 AGENTS.md 截至 2026-12-21 的完整原文，按版本保留入口、分工、日志位置和结论，供恢复旧任务或追溯来源时按版本号检索。通用规则与当前状态以 [AGENTS.md](../AGENTS.md) 为准；各版本“已授权”“运行中”等说法只描述当时。

---

# GPU 协同计算

**长期规则（用户再次确认）：有任务时，sulab 每 20 秒、M4 Max 与 Mac Studio 每 60 秒检查，空闲 N 卡优先，直到帧汇集完成。** 准备或视觉复核间隙也保留监测，尚无可派发帧时记录原因。核对实际 GPU 负载、计算进程、已完成帧、待算帧及同步状态；机器提前完工或有空闲卡时，主动按最近速度、启动和传输成本评估能否缩短总工期。能提速就分担已授权任务，无需等用户再次提醒。先确认原队列释放待分配帧，再派发并核验首帧与回传；不可抢占别人的任务、重复计算或把连接失败当空闲。没有可分工作或调度开销超过收益时记录原因。新版本须更新检查器的任务清单并启动，不能沿用旧版完成标记。

V5 已获授权使用 sulab 全部空闲卡，三机并行、优先 sulab。输出为 `out/v5-film/3840`，不要与 `out/v5` 样片混用。sulab 在 `~/yanhongfei/yuanmingyuan-v2` 执行 `tools/v5_queue.py --v5`（本地源文件 `tools/v4_queue.py`），负责 8、17、13、90、9、5、11，日志 `v5.log`。M4 Max 在 `~/ymy-cycles.C2DdBL` 执行 `tools/v5_mac.py max` 渲染 16、4，`tools/v5_finish.sh` 拉取另两机帧、校验、回传；日志 `v5-max.log` 和 `v5-finish.log`。Studio 低优先级运行 `tools/v5_mac.py studio` 渲染 91、92，日志 `out/v5-film/studio.log`。共 2256 张源帧，开场重叠 36 帧，合成 2220 帧。V5 统计以各机负责的镜头为准。

本项目的批量渲染和可拆分的 GPU 计算默认由三台机器并行承担。两台 Mac 主动分担任务，无需等 sulab 满载才加入。

- **sulab**：4 × RTX 4090 D（每卡 48 GB），优先使用空闲卡。共享机器，V4 已获授权使用全部空闲卡；新任务按用户约定先确认授权。每 20 秒复查，镜头中途也可加入。检查计算进程、显存和利用率，不能只看瞬时 0%。若其他任务进入，完成当前帧后让卡，不停止他人进程。
- **flightmacbook-pro**：M4 Max，128 GB，承担长时间 Metal 渲染、帧同步、合成和解码检查。可通过 `ssh sulab` 直连。
- **hongfeimac-studio**：M1 Ultra，64 GB，以低优先级（`nice -n 12`）参与渲染，兼顾日常使用，接收成片。

按镜头或帧段分工，避免重复派发。保留已完成帧，断点续渲。分别核对各机实际出帧和回传情况；汇报进度按唯一镜头和帧号计数，不重复计算副本。

V4 入口：sulab 使用 `tools/v4_queue.py`（当前远端副本名为 `v4_dynamic.py`），两台 Mac 使用 `tools/v4_mac.py max` 和 `tools/v4_mac.py studio`。Mac 将完成帧汇入 sulab，M4 Max 通过 `tools/v4_finish.sh` 同步、合成、校验并回传 Mac Studio。恢复前先检查已有进程，避免启动重复队列。

V6 正片：三机已获授权。sulab 在同一目录运行 tools/v4_queue.py --v6，日志 v6.log，负责 8、17、13 共 630 帧。Studio 低优先级 tools/v6_mac.py studio 渲染第二轮大水法 9（108–335），M4 Max 运行 tools/v6_mac.py max 渲染 4（210 帧）。新增 1068 帧；M4 Max 另从 V5 无损复用 90、91、92、16、5、11 共 1188 帧。正式目录 out/v6-film/3840。M4 Max 日志 v6-max.log 和 v6-finish.log，tools/v6_finish.sh 同步合成校验回传。Studio 上 org.yuanmingyuan.v6.{studio,release,notify}，检查 out/v6-film/{release,notify}.done、cycles-v6 Release。统计新增帧不要重复算副本或复用帧。

V6 游廊镜头 13 已拆分：sulab 0–109，M4 Max 110–165，Studio 166–209。两台 Mac 运行 tools/v6_corridor.py，日志分别为远端 v6-corridor.log 和本地 out/v6-film/corridor.log。Mac 每 35 秒回传已完成帧到 sulab；sulab 的远端 tools/film_v4.py 有本轮专用等待逻辑（不要在队列运行期间覆盖），队列按实际文件确认完成。游廊按三机文件名并集统计，不累加副本。

游廊再分配：M4 Max 追加 80–109（tools/v6_corridor.py extra，v6-extra.log），合计 80–165；sulab 主算 0–79，新增 worker 等待 80–209 回传。队列已重新加载分工，按实际文件续渲。

V6.1 修正生肖口部喷流和福海台阶。三机目录 out/v61/3840；sulab tools/v4_queue.py --v61 自动调度空闲卡，8、17 共 420 帧（v61.log）；M4 Max 和 Studio 分别 tools/v61_mac.py max / studio 负责 16 的 0–139、140–209。M4 Max tools/v61_finish.sh 汇集 630 帧，复用其余 V6 帧，合成校验回传；日志 v61-max.log、v61-finish.log。Studio 的 org.yuanmingyuan.v61.{studio,release,notify} 日志及完成标记在 out/v61，发布 cycles-v6.1。

V6.1 兽首特写 17 已重新分工：sulab 0–89（另负责全段 8），M4 Max 90–169，Studio 170–209。两台 Mac 分别运行 tools/v61_mac.py max 17 和 studio 17，日志 v61-zodiac.log 和 out/v61/zodiac.log。Studio 由 org.yuanmingyuan.v61.zodiac 启动。M4 Max 的 v61_finish.sh 直接汇集三机，待 630 帧齐全才合成；统计时排除回传副本。Studio org.yuanmingyuan.v7.sample 等待 release.done、notify.done 后执行 tools/v7_after_delivery.sh。

V7 正片：三机 out/v7-film/3840，32 samples。sulab tools/v4_queue.py --v7（v7.log）负责 9 帧108–335、5 和 8，共648帧。M4 Max tools/v7_mac.py max（v7-max.log）负责17和13共420帧，Studio org.yuanmingyuan.v7.studio 低优先级 tools/v7_mac.py studio 负责92共210帧（out/v7-film/studio.log）。M4 Max tools/v7_finish.sh（v7-finish.log）同步1278帧，复用V6.1的90、91、16、4、11共978帧，合成校验回传；Studio org.yuanmingyuan.v7.{release,notify} 发布 cycles-v7 后发邮件。统计排除回传副本。不要将 out/v7-preview、out/v7-fixes 计入正片。

V7 最后一段海晏堂远景 8 已拆分：sulab 0–125，M4 Max 126–181，Studio 182–209。两台 Mac 运行 tools/v7_mac.py max / studio --haiyan，日志分别为 v7-haiyan.log 和 out/v7-film/haiyan.log，Studio 服务 org.yuanmingyuan.v7.haiyan。sulab 队列已重新加载，M4 Max 原 v7_finish.sh 直接汇集。三机新总数依次为 564、476、238，按各自帧段统计，排除同步副本。

V7 收尾更新：Studio 镜头 8 原分配缩短为 182–203；204–209 共 6 帧由 Studio 的 org.yuanmingyuan.v7.watch 每 20 秒检查三机后派发，唯一归属以 out/v7-film/tail.owner 为准，检查 out/v7-film/watch.{log,err} 和接单机 v7-tail.log。接单机用 --tail，已派发时不要重复启动。M4 Max 汇集满 210 帧后 watch.done 停查。统计总数按 sulab 564、M4 Max 476、Studio 232 另加接单机尾帧。

V8.3：Studio 的 org.yuanmingyuan.v83.render 运行 tools/v83_queue.py --film，单一调度器通过 SSH stdin 给 sulab 每张空闲卡派两个进程（不绑定 CPU 核，保留 Cycles 原线程设置），两台 Mac 各一个进程，每进程一次只派一帧；同卡出现外部任务时两个进程均在当前帧完成后让卡，20 秒检查 sulab、60 秒检查两台 Mac，回收结果到 out/v83-film/3840。查看 out/v83-film/render.{log,err}，completed 为唯一已渲帧、synced 为汇集数。任务为 9（108–335）、8、17、13、16、92、5（各 0–209），共 1488 帧。勿把 out/v83-motion 或 out/v83-reach 的 720p 测试算进正片。Studio org.yuanmingyuan.v83.finish 等待 collected，再执行 tools/v83_studio.sh，M4 Max 的 tools/v83_finish.sh 复用 V7 的 90、91、4、11 共 768 帧，合成时使用 out/v81/mix.m4a 已确认的解说，保留原声音轨，校验后回传、发布 cycles-v83 并通过 jensen 通知。调度器退出时先确认三机旧 worker 退出且同步已有帧后才能恢复，勿重启正在运行的队列。

V9 六张样片：tools/v83_queue.py --v9，三机使用 out/v9/code 下的渲染脚本快照（含 zodiac-spouts.json），64 samples，20 秒检查 sulab、60 秒检查 Mac。独立目录 out/v9/3840，镜头/帧为 9/264、17/126、13/156、92/168、16/54、5/162。检查 out/v9/render.log、render.err 和 collected。对比源为 out/v83-film/3840 同名文件，uv run --with pillow tools/v9_compare.py 生成对比图和浏览页。

V9.1 仅六张 4K 样片：tools/v83_queue.py --v91，独立 out/v91，沿用 V9 六个机位和三机定时复查。船夫衣褶修订单独使用 --v91-boat，out/v91-boat/3840/16/0054.png 为最终版本，待两队列 collected 后替换本地 out/v91/3840/16/0054.png。uv run --with pillow tools/v9_compare.py --v91 生成 V9 与 V9.1 原图、局部和离线对比。未授权全片。

V9.2 仅四张样片：tools/v83_queue.py --v92，out/v92/code、assets、3840，13/156、92/168、16/54、5/162，三机 20/60 秒检查。uv run --with pillow tools/v9_compare.py --v92 与 V9.1 比较。图像考证见 refs/V92-GUIDE.md、out/heritage/index.html。未启动全片。

V10 历史考证样片：tools/v83_queue.py --v10，独立 out/v10/code 快照，复用 out/v92/assets，三机 20/60 秒复查。仅 9/264、8/144、92/168、5/162，3840×2160、64 samples。核对 out/v10/render.log、collected，汇集后 uv run --no-project --with pillow tools/v10_compare.py 生成史料对读页、拼图和四张 PNG 压缩包。考证边界见 refs/V10.md。未授权全片。

V10.1 大水法：首轮 --v101 在 out/v101，修订版 tools/v83_queue.py --v101-final 在 out/v101-final，均为镜头 9 的 108 正面、180 斜俯视、264 同机位三张独立 4K 样片，64 samples。独立 code 快照，三机 20/60 秒检查，同镜头分帧。检查各自 render.log 和 collected，uv run --no-project --with pillow tools/v101_compare.py 生成对照图与压缩包。见 refs/V101.md。未授权全片。

V10.2 大水法：tools/v83_queue.py --v102 三机渲染 out/v102/3840/9 的 108、180、264（64 samples），--v102-motion 独立 out/v102-motion/1280/9，300–347（10 samples，24fps）。各自独立 code、render.log、collected，20/60 秒复查，使用 out/v92/assets。两组汇集后 uv run --no-project --with pillow tools/v102_finish.py 输出对比图、MP4 与 ZIP 至 out/v102。二十瓣沿用项目模型，池深方向按现有叠石调整，喷流和飞沫为程序动画。仅样片，未授权全片。

V10.3 大水法：tools/v83_queue.py --v103 和 --v103-motion 分别使用 out/v103、out/v103-motion 的独立快照和完成标记，沿用 V10.2 的 3 张 4K、48 帧 720p 及 20/60 秒三机复查。tools/v103_detail.py 负责雕塑、叠石和中央池程序波纹。两组 collected 后 uv run --no-project --with pillow tools/v102_finish.py --v103 合成 MP4、全图和局部对比、ZIP。仅样片。

V10.4 仅 Mantaflow 局部试验。Studio 用独立 Blender 4.5.3 LTS 后台 -t 10 -P tools/v104_bake.py 顺序求解，out/v104/cache3、solved.blend 和 geo/0001–0064.npz；不使用 Studio 的 bpy 模块烘焙。同步 code 和 geo 后 tools/v83_queue.py --v104 三机 20/60 秒复查，独立 out/v104/1280/9，1–64、20 samples。检查 collected、render.log，成片 Mantaflow-V10.4.mp4。第 21–24、40–43 帧人为断流，无排水，未接入正式影片。重新试验需新目录，勿覆盖缓存。

V10.5 大水法铜鹿局部 FLIP：Studio 的 out/studio-env/bin/python tools/v105_collision.py 导出 V10.3 铜鹿与 8 块叠石；独立 Blender 4.5.3 -b -t 10 -P tools/v105_bake.py（152 格，100 帧，三喷口四边溢流），tools/v105_metrics.py 记录采样带与网格体积，勿覆盖既有缓存。三机复用 out/v105/geo/0053–0100.npz 和 out/v92/assets。tools/v83_queue.py --v105、--v105-motion 分别用 out/v105、out/v105-motion 的独立 code、render.log、collected 和 20/60 秒复查，沿用 V10.3 三张 4K、48 帧 720p。uv run --no-project --with pillow tools/v105_finish.py 合成对比与样片。仅中央喷泉替换，喷高不足，排水平衡待核实；未授权全片。

V10.6 大水法混合喷泉样片：tools/v83_queue.py --v106、--v106-motion 使用 out/v106、out/v106-motion 的独立 code、render.log、collected，三机 20/60 秒复查，3 张 4K 与 48 帧 720p。沿用 out/v105/geo/0053–0100.npz 及 out/v92/assets；v106_water.py 为新增依赖，V10.5 脚本也需随包复制它。保留 FLIP 碰撞，增加弹道高喷，外围水位和泡沫按渲染几何控制，未重烘焙。out/studio-env/bin/python tools/v106_metrics.py 检查缓存，汇集后 uv run --no-project --with pillow tools/v106_finish.py 导出 V10.5 对比、MP4 和 ZIP。未授权全片。

V10.7 大水法：tools/v83_queue.py --v107、--v107-motion，独立 out/v107、out/v107-motion 的 code、render.log、collected，三机复查 20/60 秒，3 张 4K 和 48 帧 720p。沿用 V10.5 缓存和 V10.6 水位、泡沫、波纹；tools/v107_water.py 生成高喷破碎、透射和落点反弹，非新增 FLIP。metrics.csv 按缓存帧 53–100 记录 drops 的空中与反弹粒数、最高点减 .36 米。汇集后 uv run --no-project --with pillow tools/v106_finish.py --v107 合成与 V10.6 对比和 ZIP。仅样片。

V10.8 大水法样片：tools/v83_queue.py --v108、--v108-motion，独立 out/v108、out/v108-motion 的 code、render.log、collected，三机 20/60 秒复查，3 张 4K、48 帧 720p。沿用 V10.7 与 out/v105/geo，tools/v108_water.py 对弹道飞沫做 1/80 秒五次透明叠加、薄雾粒子及湿石和铜鹿水膜材质。out/studio-env/bin/python tools/v108_water.py 生成 metrics.csv；汇集后 uv run --no-project --with pillow tools/v106_finish.py --v108 导出与 V10.7 对比、MP4 和 ZIP。仅样片。

V10.9 大水法样片：tools/v83_queue.py --v109、--v109-motion，独立 out/v109、out/v109-motion 的 code、render.log、collected，三机 20/60 秒复查。tools/v109_detail.py 添加柱墩花饰、风化、铜鹿局部塑形和日光调整，沿用 V10.8 水效与旧碰撞缓存。3 张 4K、48 帧 720p 汇集后 uv run --no-project --with pillow tools/v106_finish.py --v109 输出 V10.8 对比、局部图、MP4 和 ZIP。仅样片。后续从 Studio 启动新版 tools/v83_queue.py，按物理卡使用 out/GPU-*.lock 协调不同队列的加载期；同队列仍可每卡双进程。

V11 大水法资产样片：先 python3 tools/v11_fetch.py 并同步 out/v11/assets、generated/animal-*-l0-v4.bin，沿用 V9.2 树木、V10.5 碰撞及 V10.8 水效。tools/v83_queue.py --v11、--v11-motion 独立 out/v11、out/v11-motion 的 code、render.log、collected，三机 20/60 秒复查。3 张 4K、48 帧 720p 汇集后 uv run --no-project --with pillow tools/v106_finish.py --v11 导出 V10.9 对比、局部和 ZIP。资产边界见 refs/V11.md。仅样片。

V11 另用 --v11-plants 在 out/v11-plants 独立调度 180 帧密植对照，完成后再运行 --v11 合成。

V11.1 前庭植被：python3 tools/v111_fetch.py，同步 out/v111/assets，沿用 V11 依赖。tools/v83_queue.py --v111、--v111-motion、--v111-lawn，分别在 out/v111、out/v111-motion、out/v111-lawn 使用独立 code、render.log、collected，三机 20/60 秒复查。3 张 4K 同机位、48 帧 720p 新前庭推进、额外 108 密植调色试样。全部汇集后 uv run --no-project --with pillow tools/v111_finish.py 合成对比、MP4 及 ZIP。见 refs/V111.md。仅样片。

V11.2 前庭：tools/v83_queue.py --v112、--v112-motion，独立 out/v112、out/v112-motion 的 code、render.log、collected，三机 20/60 秒复查。复用 V11.1 资产和机位，全部开启 YMY_LAWN 与 YMY_V112；3 张 4K、48 帧 720p 汇集后 uv run --no-project --with pillow tools/v112_finish.py 合成 V11.1 同机位对照、MP4、视线检查图及 ZIP。见 refs/V112.md。仅样片。

V12.1 大水法三张静帧：tools/v83_queue.py --v121 使用 out/v121/code 快照（含 v121_light.py、改版 v111_garden.py 和 dashuifa_v6.py），沿用 V11.2 资产和 V10.5 缓存。三机 20/60 秒复查，out/v121/3840/9 下 108 清晨、180 午后、264 黄昏，64 samples。确认 collected 后 uv run --no-project --with pillow python tools/v121_finish.py 生成三联图、校验清单与 ZIP。仅样片。

V12.2 大水法午后：tools/v83_queue.py --v122，独立 out/v122/code、render.log、collected，20/60 秒复查。3840/9 下 108 鹿、180 同机位、264 柱饰，均锁定 V12.1 午后 180 和 FLIP 76，非连续帧。汇集后 uv run --no-project --with pillow python tools/v122_finish.py 生成对照和 ZIP。仅样片。后续新队列先用不同空闲物理卡，再启用各卡第二进程。

V12.2 铜鹿构图修订：--v122-stag 独立 out/v122-stag，三机 20/60 秒复查，仅 108。正式选图使用 out/v122-stag/3840/9/0108.png（33 mm），首轮 out/v122/3840/9/0108.png（57 mm）仅留作躯干细节参考。两个 collected 齐全再运行 tools/v122_finish.py。

V12.3 大水法午后：tools/v83_queue.py --v123，独立 out/v123/code、render.log、collected，三机 20/60 秒复查。首次水珠索引越界已修正，重试错误日志 retry.err。3840/9 下 108 铜鹿、180 全景、264 高喷。汇集后 uv run --no-project --with pillow python tools/v123_finish.py，与 V12.2-stag 的 108 对照。仅样片。

V12.4 动态样片：tools/v83_queue.py --v124，独立 out/v124/code、render.log、collected；初次旧机位表 KeyError 已修正，重试错误日志 retry.err。三机 20/60 秒复查，1280/9 的 300–395，12 samples，V10.5 geo/0005–0100.npz。汇集后 uv run --no-project --with pillow --with numpy python tools/v124_finish.py 生成 4 秒 MP4、六帧图和校验清单。仅样片。

V12.4 恢复记录：sulab 八进程同时加载出现内存压力和进程退出，核实旧 worker 退出后从 70 帧续算，日志 resume.err。新版 tools/v83_queue.py 对 --v124 每张空闲物理卡限一个进程，尾段不足 36 帧且 M4 已参与则跳过 sulab 冷启动。使用 tools/ 的队列入口，不用旧快照内的队列启动。

V12.5 动态样片：tools/v83_queue.py --v125，独立 out/v125/code、render.log、collected。三机 20/60 秒复查；sulab 每张空闲卡一个进程，尾段不足 12 帧且 M4 已参与时不冷启动。3840/9 的 300–395，原生 4K、20 samples、V10.5 geo/0005–0100.npz。汇集后 uv run --no-project --with pillow --with numpy python tools/v125_finish.py，输出 4 秒 4K MP4、与 V12.4 并排对比、六帧图及校验清单。仅样片。

V12.6 雕塑与建筑：tools/v83_queue.py --v126，独立 out/v126/code、render.log、collected。沿用 V12.5，新增 v126_assets.py，三机 20/60 秒复查，每张空闲卡单进程。3840/9 的 300、348、395 三帧，128 samples。汇集后 uv run --no-project --with pillow python tools/v126_finish.py 生成同机位全图、局部对照、校验清单及 ZIP。仅静帧样片。

V12.6 收尾后更新：新任务优先将待算帧派给 sulab 空闲物理卡，再由 M4 Max 和 Studio 补位；小批次可由 sulab 全部承接，三机仍定时复查。已派发的帧不重复渲染。使用 tools/v83_queue.py 新入口。

V12.7 动态样片：先 mkdir -p out/v127/code，node tools/v127_deer.mjs 单独生成 stag.bin，无梅花斑凹刻。V12.6 快照更新 v11_assets.py、v124_motion.py、v127_court.py 和 v83_queue.py 后同步三机。tools/v83_queue.py --v127，独立 out/v127/code、render.log、collected；sulab 空闲卡优先、单卡单进程，三机 20/60 秒复查。3840/9 的 300–395，20 samples。汇集后 uv run --no-project --with pillow --with numpy python tools/v127_finish.py 生成 4K MP4、V12.5 同步对比及 V12.6 局部对照。仅样片。

V12.7 运行中更新，后续使用 tools/v83_queue.py 和新版 tools/cycles-render.py 快照：sulab 默认每卡双进程、不绑核，YMY_AUTO_THREADS=1 让 Cycles 自动选线程。先用各空闲物理卡，再派第二进程。V12.4 起大水法重场景按 /proc/meminfo 的 MemAvailable、进程 RSS 及加载预留动态控制（每进程至少预估 27 GiB，主机留 10 GiB）；内存不足时记录 RAM guard。V12.7 本轮已启动的四进程各约 24–25 GiB，主机可用 21 GiB，未在途中重启。

V12.8 假山和喷泉：tools/v83_queue.py --v128，独立 out/v128/code、render.log、collected。V12.7 快照更新 cycles-render.py、v83_queue.py、v124_motion.py，加入 v128_fountain.py 与 out/v12/library 下 rock_07、rock_09、namaqualand_boulder_05 三个目录的 blend 和 textures。3840/9 下 300、348、395 三张，128 samples。优先 sulab，三机 20/60 秒复查。汇集后 uv run --no-project --with pillow python tools/v128_finish.py。仅静帧。

V12.9 双镜头动态样片：tools/v83_queue.py --v129，独立 out/v129/code、render.log、collected；V12.8 快照更新 v83_queue.py、v128_fountain.py、v124_motion.py、v105_fluid.py、v107_water.py，新增 v129_surface.py。3840/9 的 300–443，20 samples，每 72 帧复用 29–100 碰撞缓存，高喷时间 5–148。按主机内存限制 sulab 第二进程，三机 20/60 秒复查。汇集后 uv run --no-project --with pillow --with numpy python tools/v129_finish.py 生成 6 秒原生 4K MP4、六帧预览、局部对照和校验清单。仅样片。

V12.9 贴石水效对照：tools/v83_queue.py --v129-water 仅复现 V12.8 机位 348、395，独立 out/v129-water/code、render.log、collected，128 samples，三机 20/60 秒复查。V12.8 快照更新 v105_fluid、v124_motion、v128_fountain、v83_queue，新增 v129_contact、v129_surface。汇集后 uv run --no-project --with pillow python tools/v129_contact_finish.py。仅光学修正，未重算碰撞，未替换 MP4。

V12.10 大水法石面流水：out/v1210/code 使用 V12.9 快照及 v1210_collision、v1210_water、v129_contact、更新的 v105_fluid、v124_motion、v83_queue。Studio 独立 Blender 4.5.3 tools/v1210_bake.py 对铜鹿和八块实际叠石做 148 格局部 FLIP，勿覆盖 cache。tools/v1210_run.sh 在 bake.log 出现 Blender quit 后校验并同步 geo，调用 tools/v83_queue.py --v1210 三机 20/60 秒复查，检查 run.log、render.log、render.err、collected。仅 3840/9 帧 300–347（对应缓存 13–60），20 samples；tools/v1210_finish.py 合成明亮蓝天版 2 秒 4K MP4 并校验。勿重复启动。

V12.11 仅大水法样片：Studio 一次性 launchd org.yuanmingyuan.v1211.bake、.run；tools/v1211_collision.py 与 v1211_rock.py 导出新石台，tools/v1211_bake.py 148 格 FLIP 108 帧。tools/v1211_run.sh 等待 bake.log 正常结束，校验并同步 code、geo 后调用 tools/v83_queue.py --v1211，20/60 秒三机检查、sulab 优先及 RAM 保护。out/v1211/3840/9，300–395（缓存 13–108），20 samples。tools/v1211_finish.py 输出 4 秒 4K MP4 和三组对照，V12.10 帧 300/324/347 对 V12.11 帧 300/348/395。确认 collected、run.log 和 MP4 后再通知。勿重复启动或覆盖缓存。

V12.12 大水法静帧：tools/v83_queue.py --v1212，out/v1212/code、render.log、collected 独立，三机 20/60 秒复查，优先 sulab。V12.11 快照加入 v1212_detail.py、更新 v124_motion.py、v105_fluid.py 和队列。十座猎犬石台按爪点重建；中央沿用 out/v1211/geo，按水面与岩石距离及法线调节反射折射，未重新求解。仅镜头 9 帧 300、348、395，64 samples。汇集后 uv run --offline --no-project --with pillow --with numpy python tools/v1212_finish.py 输出原图与同机位对比。

V12.13 仅大水法 4 秒动态样片，Studio 一次性 org.yuanmingyuan.v1213.run，tools/v83_queue.py --v1213，独立 out/v1213/code、render.log、collected。三机 20/60 秒复查，优先 sulab，先近景 348–395 后全景 300–347，3840/9，20 samples。V12.12 快照更新队列和 v1212_detail.py；沿用 V12.11 缓存 13–108。tools/v1213_finish.sh 校验合成及通知；tools/v1213_flow.py 检查近景水面连通跨度。勿重复启动。

V12.14 大水法铜雕静帧：tools/v83_queue.py --v1214，独立 out/v1214/code、render.log、collected，三机 20/60 秒检查，优先 sulab。V12.13 快照更新队列、dashuifa_v6、v124_motion，新增 v1214_cast.py；沿用 V12.11 水体缓存，未重烘焙。镜头 9 的 300、347、395 与 V12.13 同机位对比，346 为新雕塑全身机位，64 samples。汇集后 uv run --offline --no-project --with pillow --with numpy python tools/v1214_finish.py。

V12.15 大水法头部雕塑：tools/v83_queue.py --v1215，独立 out/v1215/code、render.log、collected。三机 20/60 秒检查，优先 sulab。V12.14 快照更新队列、dashuifa_v6、v124_motion，加入 v1215_face.py。镜头 9 的 300、346 为同机位对比，344 铜鹿与鹿角、345 猎犬口鼻为独立特写，非连续帧。4K 64 samples，沿用 V12.11 水体缓存。汇集后 uv run --offline --no-project --with pillow --with numpy python tools/v1215_finish.py。仅静帧。

V12.15 猎犬口部修订：--v1215-muzzle 独立 out/v1215-muzzle，仅 345，三机 20/60 秒检查。更新 v1215_face、v124_motion、v83_queue，内接水柱、缩小鼻头、调整侧视角。tools/v1215_finish.py 等待两组 collected，345 取修订版，其余用首轮。

V12.16 猎犬喷流与面部静帧：tools/v83_queue.py --v1216，独立 out/v1216/code、render.log、collected。三机 20/60 秒检查，优先 sulab 空闲物理卡，两台 Mac 按待算帧补位。镜头 9 的 345（优先口鼻特写）、346（雕塑全身）、300（全景），4K 64 samples。V12.15-muzzle 快照更新 v1215_face、v124_motion、dashuifa_v6、opening_v3、队列，新增 v1216_hounds：猎犬独立起伏截面与断裂网格、内嵌气泡、圆润飞滴，停用旧猎犬管状曲线及棱面水滴；眉弓、颧部、鼻梁与眼睑调整。沿用 V12.11 中央 FLIP 缓存，未重烘焙。tools/v1216_run.sh 队列完成后运行 tools/v1216_finish.py，生成三组同机位与局部对照、离线页、ZIP 和校验清单。仅三张静帧，勿重复启动。

V12.16 复核修订：首轮发现眉弓遮眼及近口水柱偏厚，正式选图使用 --v1216-final / out/v1216-final，三张帧号与三机 20/60 秒检查不变。眼窝局部保形、恢复眼珠尺寸，缩细水柱并提前断裂，提高含气散射及透射反弹数。tools/v1216_final_run.sh 只在未 collected 时启动队列，修正 launchd PATH，完成后 tools/v1216_finish.py --final 输出对照页和 ZIP，finish.done 防止重复收尾。首轮 out/v1216 保留。

V12.17 猎犬动态验证：tools/v83_queue.py --v1217，独立 out/v1217/code、render.log、collected。固定 V12.16 的 345 口鼻机位，1280/9 帧 300–347，48 帧、24fps、32 samples。V12.16-final 快照更新 v124_motion、队列，新增 v1217_water：三股细流、圆头短水丝与小飞滴，固定出生记录、浮点路径插值推进气泡，保留 V12.16 雕塑与 V12.11 中央缓存。三机 20/60 秒复查，优先 sulab 空闲物理卡，Mac 补位、RAM 保护。每帧 *.metrics.json 随 PNG 回传，跟踪粒子 ID 与前进距离。tools/v1217_run.sh 由 org.yuanmingyuan.v1217.run 一次性运行，started 防止异常后盲目重启；汇集后 tools/v1217_finish.py 编码并解码校验 2 秒 MP4、逐帧统计、离线页与 ZIP。动态复核后可用 --v1217-still 独立 out/v1217-still 渲染 345 的 4K 64 samples，再用 tools/v1217_finish.py --still 添加对照。仅样片。

V12.17 动态复核修订：首轮 out/v1217 的 48 帧与解码、粒子前进检查已通过，但飞滴过长、近口水流偏光滑。正式动态使用 --v1217-final / out/v1217-final，更新 v1217_water 与队列；增加圆滴、细泡密度、缩短长水丝比例、加强细流截面起伏，三机 20/60 秒复查不变。org.yuanmingyuan.v1217.final 运行 tools/v1217_final_run.sh，汇集后 tools/v1217_finish.py --final。4K 345 仍使用 --v1217-still / out/v1217-still，快照已同步本轮修订；tools/v1217_still_run.sh 完成后调用 tools/v1217_finish.py --final --still，将 4K 对照加入正式动态目录。不要沿用首轮 collected 或覆盖运行快照。

V12.18 猎犬口部局部流体：tools/v1218_collision.py 从 V12.17-final 导出特写猎犬 Hound.001（index 1）的实体与唇缘牙齿。Studio 独立 Blender 4.5.3、nice 12、10 线程 tools/v1218_bake.py，out/v1218/cache、geo、simulation.json 独立，224 格、72 帧，25–72 为 48 帧成片。org.yuanmingyuan.v1218.{bake,watch,run}；watch 每 20 秒检查 sulab、每 60 秒两台 Mac，基础缓存未完成时记录无可拆分帧。tools/v1218_run.sh 等待 baked.done 与 Blender quit，tools/v1218_check.py 检查流出唇缘、边界、体积与接触，随后同步并运行 tools/v83_queue.py --v1218。三机优先 sulab、1280/9 帧 300–347、32 samples，固定猎犬口鼻机位。v1218_water 仅替换 hero，其他猎犬沿用 V12.17，中央沿用 V12.11。汇集后 tools/v1218_finish.py 输出 2 秒 MP4、V12.17 同步并排、六帧图、校验清单及 ZIP。勿重复启动或覆盖缓存；render.started 要求恢复前核对旧 worker。仅局部试验。

V12.18 试验完成：48 帧、两秒 MP4 与 V12.17 同步并排已通过几何、时间戳、解码及校验和检查，out/v1218/finish.done。主流体越过唇缘，抽样最近接触约 +2.1 mm；SPRAY/BUBBLE 均为 0（独立 Blender 复核）。视觉仍偏粗、光滑且连续，出口较平，作为试验记录而非最终水感版本；未启动 4K。bake/run/watch 完成后已移除一次性 launchd 服务，保留缓存。后续调参须新缓存目录，勿覆盖或重启本轮。

V12.19 参数对照：out/v1219/{a,b,c} 独立缓存，A=23mm/224格/增强扰动，B=16mm/320格/原速度，C=16mm/320格/1.667倍速度；72帧取25–72。初始 A Studio、B sulab、C M4 Max，tools/v1219_trials.py 一次性三机 Blender 4.5.3，tools/v1219_watch.py 20/60 秒检查，配置 plan.json、assignments.json。B 原 sulab PID1710189 已释放，前11帧保留于远端；首次本地恢复缓存校验失败已停，tools/v1219_resume_b2.py 使用独立 cache-studio、checkpoint-11，校验98,668主粒子和旧缓存SHA后从12续算。A已汇集，tools/v1219_analyse.py 对照基准与三组连通体、断裂、截面和水滴；uv 依赖 numpy/scipy/pillow。--v1219-preview 独立 out/v1219-a-preview 渲染330、345，已派sulab空闲0/3卡，1/2卡有他人任务。--v1219 正式48帧入口预留 out/v1219/1280/9，YMY_FLOW_ROOT=out/v1219/selected；选择前勿启动全组渲染。详情 refs/V1219.md，勿覆盖缓存或重启已有 worker。

V12.19 B 再移交：Studio 已保留计算至27帧的 cache-studio；M4 Max 完成C后接收检查点，从28继续（tools/v1219_resume_max.py、远端 b/cache-m4 与 resume-max.log）。两次交接均先确认旧PID退出，未重复派算；原始11帧和Studio27帧副本保留。tools/v1219_collect_b.py 等待远端 baked.done，核对 CHECKPOINT_HASHES_UNCHANGED，汇集72份NPZ并自动运行三组分析，analysis.done后才能选型。A/C 两组各330、345预览已完成，目录 out/v1219-{a,c}-preview；不能把这些副本累加到最终48帧。watch已改读 assignments.json、cache-m4/cache-studio 和预览计数。

V12.19 已完成：三组各72帧缓存，取25–72比较；A脱落水团中位2.5/帧（短圆2），B/C中位0，三组主流均48/48帧贯穿域。选A渲染 out/v1219/1280/9 的300–347，复用A预览330、345，新增46帧；最终唯一帧分工 sulab16、M4 Max25、Studio7。finish.done、selection.json、validation.json、manifest.json、V12.19-review.zip与同步对照视频已校验。A仍有管状主流和过强摆动/水膜，视觉未最终通过，未补4K。试验、缓存和恢复日志保留；完成的一次性服务已清理。版本升级未混入本轮参数对照。

V12.20 已完成粒子/网格诊断：out/v1220 使用 A 组缓存32/48/64（渲染307/323/339），未重算流体。独立4.5.18读取与原参数重建均通过，三机缓存数组与4.5.3一致；实际三机Cycles/bpy原本已是5.2.5 LTS，本轮不变。新流体工具：Mac /Volumes/Blender-4.5.18/Blender.app/Contents/MacOS/Blender；sulab项目out/v1220/toolchain/blender-4.5.18-linux-x64/blender。旧版本/缓存保留，新求解或其他工作流仍需独立小样验证。tools/v1220_read、remesh、diagnose、project、finish及watch；半径1.2用 --v1220 / out/v1220，1.0用 --v1220-radius10 / out/v1220-radius10，均720p三帧，新增唯一帧sulab3、Max2、Studio1。三种粒子邻接尺度与全部网格均主流贯通，缩半径只减重建体积，未证实网格把已分离主流重新连管。out/v1220/complete.done、index.html、version-validation.json和V12.20-diagnostics.zip已校验。未启动新FLIP或完整动态；完成的一次性检查/渲染服务已清理。详见refs/V1220.md。

V12.21 小喷口＋强扰动：独立 Blender 4.5.18，Studio nice12/10线程求解 `out/v1221/control`（23mm/224格），M4 Max nice12/12线程求解 `out/v1221/combo`（16mm/320格），均强扰动、原速度、网格半径1.5、72帧。`tools/v1221_trials.py` 一次性启动，`tools/v1221_watch.py` 从求解开始20/60秒三机复查；勿重复启动或覆盖缓存。`tools/v1221_analyse.py` 比较两组和旧A，缓存25–72对应渲染300–347。队列 `tools/v83_queue.py --v1221` / `--v1221-control` 分别在 out/v1221、out/v1221-control，720p32 samples，sulab优先；每组完成后再启动另一组，最终校验合成。原有bpy渲染器5.2.5不变。本轮只做两个对照，结束后回到全园覆盖与空间审查；总计划见 docs/PROJECT_PLAN.md，清单 tools/project_inventory.mjs / docs/PROJECT_COVERAGE.md，勿自动追加下一轮水流试验或全片。

V13.0 三园空间与建筑审查：已完成13张1920×1080、16 samples原模型诊断图，独立 `out/v130/project` 快照，正式src和原二十景未改；仅快照CSite增加统计钩子。`tools/v130_setup.py` 新建快照（拒绝覆盖），`tools/v130_prepare.py` 同步依赖与源文件，`tools/v130_queue.py` 20/60秒三机检查，`tools/v130_worker.mjs` 固定构建后按独立相机出图；看 views.json、frames/*.json、owners.json、render.log、collected。sulab使用空闲0、3卡，Vulkan/Mesa按PCI绑定，独立Chrome155.0.8059.79置于 out/v130/toolchain；节点原有Node24.17.0路径 ~/.nvm/versions/node/v24.17.0/bin/node。Mac Node /opt/homebrew/bin/node。源图唯一归属sulab2、M4 Max10、Studio1；13为宫门遮挡复核，按启动实测M4约23秒对sulab约105秒选M4，无重复派发。tools/v130_finish.py生成报告页与校验；docs/V130_AUDIT.md和PROJECT_PLAN.md为当前审查主线。已确认含经堂东西路/重檐、正觉寺文殊亭缺项、59个匾额图集回退、218对象固定far。宫门具体年代、海岳开襟亭廊原址对应仍待核实，不据未落实来源直接改模型；未授权全片或发布。

V13.1 分期与结构修正：默认 src/world/period.js 约1790年；明确排除1809绮春新宫门区及外门、纳入1773正觉寺；未知年代仍待核，不把全部背景视为已验收。含经堂重檐／西路／待月楼、文殊亭及匾额分页已修改正式src，海岳几何不改，证据见 refs/V131.md。四处 closeRequested 代表建筑由既有精模系统按近景标记与距离切换。`tools/v131_setup.py`/prepare/queue/worker 使用 out/v131/project、frames、collected 独立快照，20/60秒三机检查；首轮M4完成15图，后按内务府档案追加排除1809涵秋馆；最终刷新sulab空闲卡补位，唯一15图sulab3、M4 Max12，Studio未空闲，无抢占。首轮保留out/v131-first。tools/v131_plaque_check.mjs 覆盖0/48/49/145匾额、分页和跨次材质隔离；tools/v131_finish.py 校验实际结构、默认分期、109块文字映射、4处精模切换并输出13组同机位对照。旧V13.0缓存保留。总计划与 docs/V131_CHANGES.md 已更新；下一步海岳原图、未核分期及正觉寺园墙关系。未启动全片或发布。

V13.2 海岳结构与正觉寺园墙关系：src/world/calibration.js 集中工作参数；海岳下台R39、上台R31.3（跨期尺度参考），新 haiyue.js 为三层四出轩／十字脊结构模型，不是最终古建精模；两穿堂、四方亭、四段九间廊、四牌楼。正觉寺中心改为模型坐标[1322,1105.5]，北边1047.5与近似园墙连接；绝对坐标、共墙及两门制为待核工作假设。tools/v132_{setup,prepare,queue,worker,finish}.py/mjs 使用独立 out/v132/project、frames、collected。首轮11图sulab4、M4 Max7保留out/v132-first；修订屋面UV、遮挡机位后最终11图加去植被诊断20，共12图由M4完成，基于实测GPU冷启动185–200秒对M4约21秒避免无收益冷启动，20/60秒三机检查持续。不要混算首轮和最终副本。tools/v132_geometry_check.mjs 验有限性与承托，v132_plans.mjs 生证据平面，v132_finish.py 验廊段、间距、寺墙与门洞、源图。docs/V132_CHANGES.md、refs/V132.md 标注推测边界。下一主线为三园统一总图与园墙时期／坐标校准，未授权全片或发布。

V13.3 三园总图已完成。out/v133/before 与 after 各自保留 project、views.json、owners.json、render.log、collected。tools/v133_setup.py before 或 after 创建新快照，tools/v132_prepare.py 和 tools/v132_queue.py 接收 out/v133/before 或 out/v133/after 路径，三机 20/60 秒复查。本轮 M4 Max 实算 12+32 张，含 12 对 1080p 对照和 20 张单采样导览回归，sulab 冷启动成本高，Studio 已有负载。勿重启已完成队列。node tools/v133_map.mjs 后用 uv run --offline --no-project --with pillow --with numpy python tools/v133_finish.py 可重建审查页，依赖 research 下 map.gif、gardens.gif、park.jpg。模型园界见 src/world/boundary.js，资料和残差见 refs/V133.md。未进行全园实测定位、全片或发布。

V13.4 三区样图完成。tools/v134_setup.py before、after、detail 各自快照；tools/v132_prepare.py 和 tools/v132_queue.py 接收 out/v134/对应阶段，分别有独立 views.json、owners.json、render.log、collected。三机20/60秒复查。before 12、after 14+6原机位、detail 3去植被，合计35张，M4 Max 29、sulab 6，Studio繁忙未接帧。勿重复启动。node tools/v134_check.mjs 后 uv run --offline --no-project --with pillow python tools/v134_finish.py 生成交付。refs/V134.md 记录勘察依据及假设，新增西南斜段，后续园界检查不能再按矩形或仅竖边求交。旧V13.3工具仍读旧快照。未启动全片或发布。

V13.5 水系审查已完成。tools/v135_setup.py before、after；tools/v132_prepare.py 和 tools/v132_queue.py 使用 out/v135/before、out/v135/after 独立快照、任务清单与 collected，三机20/60秒复查。M4 Max 8+17 张，Studio 忙，sulab 冷启动超过预计收益。勿重启。node tools/v135_check.mjs 后用 uv run --offline --no-project --with pillow python tools/v135_finish.py。快照 halls 字段记录九州自动桥端点。见 refs/V135.md、docs/V135_CHANGES.md，未启动全片或发布。

V13.6 岸石与桥路样图已完成。tools/v136_setup.py before、after、final，经 tools/v132_prepare.py 和 tools/v132_queue.py 对 out/v136/各阶段独立快照、任务清单及 collected 三机20/60秒复查。M4 Max 10+19+19 张，Studio忙，sulab冷启动收益不足。after 漏建一座岛际桥，仅留诊断；正式交付 before+final 共29图。node tools/v136_check.mjs 后用 uv run --offline --no-project --with pillow python tools/v136_finish.py。详见 docs/V136_CHANGES.md、refs/V136.md。勿重启，未启动全片或发布。

V13.7 建筑近景与临水石作样图已完成。tools/v137_setup.py before、after，经 tools/v132_prepare.py 和 tools/v132_queue.py 对 out/v137/各阶段独立快照、任务清单及 collected 三机20/60秒复查。M4 Max 12+23 张，Studio 忙，sulab 冷启动收益不足。复核 node tools/v137_check.mjs，再运行 uv run --offline --no-project --with pillow python tools/v137_finish.py。详见 docs/V137_CHANGES.md、refs/V137.md。勿重启，未启动全片或发布。

V13.8 抱厦屋面、第18景遮挡与旧墙取证样图已完成。tools/v138_setup.py before、after，经 tools/v132_prepare.py 和 tools/v132_queue.py 对 out/v138/before、out/v138/after 独立快照、任务清单及 collected 三机20/60秒复查；v138 走 sulab 优先模式（sulab worker 就绪前 Mac 最多等 240 秒、同时最多 2 个 sulab 进程、Studio 利用率阈值 60）。before 19 帧、after 26 帧，sulab 20、M4 Max 20、Studio 5；首轮 after 保留 out/v138/after-first。复核 node tools/v138_check.mjs（26/26 断言通过），再运行 uv run --offline --no-project --with pillow python tools/v138_finish.py。四项 B 闸条目（西爽村／秀清村旧墙、正觉寺东别院、早期水系、蓬岛殿额）证据不足，模型零改动，登记见 refs/V138.md；A 闸改动仅 src/arch-cn/hall.js、src/arch-cn/roof.js、src/vegetation/overhang.js、src/vegetation/instances.js、src/world/shots.js。详见 docs/V138_CHANGES.md。基线提交 da136ac 仅本地、未推送；勿重启，未启动全片或发布。

V13.9 西洋楼整体一致性审查样图已完成。tools/v139_setup.py before、after，经 tools/v132_prepare.py 和 tools/v132_queue.py 对 out/v139/before、out/v139/after 独立快照、任务清单及 collected 三机20/60秒复查（v139 走 sulab 优先模式）。before 21 帧（sulab 13、M4 Max 8），after 29 帧（sulab 13、M4 Max 10、Studio 6；before 时本机 Studio 被 checkmac 的 pgrep 误判，已修：滤掉 ssh 行，重启 after 后三机参与）。A 闸仅 src/modules/xiyanglou.js 写 engine.registry.xiyangVegCull.xianfashan、src/modules/vegetation.js 在 scatter 后过滤树干（线法山门楼 4 株、盘山道 6 株），不改 footprints，导览 6–10/17–19 同机冻结重渲 maxDiff 0。复核 node tools/v139_check.mjs（31/31 断言通过），再运行 uv run --offline --no-project --with pillow python tools/v139_finish.py。样式雷渠道只读检索未取正文，B 闸待核不变；详见 docs/V139_CHANGES.md、refs/V139.md。勿重启，未启动全片或发布；基线 da136ac 仅本地。

V13.10 九州与福海同标准全景与近景核验（审查轮，模型零改动）已完成。tools/v1310_setup.py before（27 审查机位 + tour11），经 tools/v132_prepare.py 和 tools/v132_queue.py out/v1310/before 三机20/60秒复查（sulab 优先模式）：sulab 14、M4 Max 10、Studio 4，28 帧约 3 分钟收齐。快照 185 个 src 文件与仓库 SHA-256 一致，无 A 闸修正，未跑 after。node tools/v1310_check.mjs（10/10 断言：中轴、七间+三间后抱厦、方壶三跑出阶、8 桥 16 端在岸、18 处接坡级差 ≤0.14 m、水陆采样），再运行 uv run --offline --no-project --with pillow python tools/v1310_finish.py。下一步为 P0 分期与资料（逐建筑年代/依据/推演点表），其余 P0 需到馆查阅样式雷图档。详见 docs/V1310_CHANGES.md、refs/V1310.md。勿重启，未启动全片或发布。

V13.11 分期与资料台账（模型零改动）已完成。node tools/v1311_register.mjs（6/6 断言）：docs/period-register.json → docs/V1311_PERIOD_REGISTER.md、out/v1311/{register.json,register.csv,index.html,validation.json}；58 行（纳入 9／隐藏 7／年代待核 42），9 条 includeDated 与 src 静态扫描一致，导览 20 机位参考标签（1–10 有、11–20 无逐机位参考标签）登记；src/ 未动，无渲染队列。详见 docs/V1311_CHANGES.md、refs/V1311.md。

V13.12 年代待核取证（第一轮，模型零改动）已完成。WebFetch 取正文 7 个来源（夸克百科 圆明三园/四十景图/天然图画/坦坦荡荡/泽兰堂、圆明园官网研究99期、360百科 西洋楼；百度百科 403、维基超时、MIT 404 等记未取得），逐字引文见 refs/V1312.md。pre-1790→included 28 项（九州 7 岛、长春园 11、西洋楼 10）；post-1790 指向 7 项（清夏斋、蔚藻堂、含晖楼、澄心堂、湛清轩、畅和堂、招凉榭）仍 undated、dateBasis 注待 B 闸；未取得 7 项。台账 included 37／hidden 7／undated 14，node tools/v1312_evidence.mjs（9/9 断言）重生成 docs/V1311_PERIOD_REGISTER.md 与 out/v1312/*；9 条 includeDated 不变、src/ 未动。详见 docs/V1312_CHANGES.md。

V13.13 年代待核取证（续，模型零改动）：WebFetch 夸克百科 展诗应律/鉴碧亭 与圆明园官网《圆明园戏场探微》（2021-08-31）；展诗应律 嘉庆六年 1801、鉴碧亭 嘉庆十六年 1811 记为 post-1790 确年（仍 undated、注待 B 闸）；post-1790 指向 7→9 项，未取得 7→5 项（绿满轩、镜绿亭、延寿寺、福海沿岸与三岛、谐奇趣南湖）；included 37／hidden 7／undated 14 不变。node tools/v1313_evidence.mjs（10/10 断言）重生成 docs/V1311_PERIOD_REGISTER.md 与 out/v1313/*；详见 docs/V1313_CHANGES.md、refs/V1313.md。

V13.14 嘉庆 9 处绮春园景群分期决定已完成（改模型）：src/sites/changchun/qichun.js +8 行，清夏斋、蔚藻堂、含晖楼、澄心堂、湛清轩、畅和堂、招凉榭（嘉庆三十景题咏 1796 分界）、展诗应律（1801）、鉴碧亭（1811）加入 includeDated，默认 1790 视图隐藏，period=all-recorded 仍可见。tools/v1314_setup.py before（改前快照）/after，经 tools/v132_prepare.py、tools/v132_queue.py 三机 20/60 秒复查（sulab 优先模式）：before 13 帧（sulab 10／max 2／studio 1）、after 13 帧同分布，26 帧。node tools/v1314_check.mjs 13/13 断言（新增 9 条 included=false；隐藏景 before 建 8 处 after 0；白名单仅 qichun.js；冻结重渲 view 01/11/12 显著变化，导览 1–5/11 像素差只记录——藏景改变植被散布随机流）；uv run --offline --no-project --with pillow python tools/v1314_finish.py；node tools/v1314_evidence.mjs 10/10（台账 hidden 16／undated 5／included 37，18 条 includeDated）。详见 docs/V1314_CHANGES.md、refs/V1314.md。勿重启，未启动全片或发布。

V13.15 三园总图与可游览路线核对（审查轮，模型零改动）已完成。tools/v1315_setup.py before（6 总图机位 + tour11）经 tools/v132_prepare.py、tools/v132_queue.py 三机 20/60 秒复查（sulab 优先）：sulab 5／max 1／studio 1，7 帧。node tools/v1315_atlas.mjs 生成 out/v1315/atlas.svg/png；node tools/v1315_check.mjs（15/15 断言：园界斜段 308.707 m／内偏 2.5 m／9410 墙点无水／分区互斥、三轴 x=0/1712/1690、8 桥跨水两端在岸、接坡 16 处 ≤0.14 m、中轴陆段无水、水陆采样、源清单一致）；uv run --offline --no-project --with pillow python tools/v1315_finish.py。更正：鉴碧亭接坡与桥随亭隐藏，接坡 18→16（V13.14 文档与 v1314 页已改并重生成）。详见 docs/V1315_CHANGES.md、refs/V1315.md。勿重启，未启动全片或发布。

V13.16 年代待核取证（三，模型零改动）已完成。WebFetch 北京旅游网转圆明园遗址公园《生冬室》（2019-11-20，refs/V1316.md E10）：乾隆明善堂（1777 起岁修）→嘉庆六年 1801 含淳堂→嘉庆十二年 1807 生冬室题咏，现有七间抱厦形制属嘉庆，V13.4 隐藏维持；补记「乾隆明善堂实体是否 1790 保留体量」待核（B 闸）；同文「含淳堂为嘉庆十年《绮春园三十景》诗目之一」旁证 V13.14 九处隐藏。剩余 5 项未取得（人大清史所页面自签名证书错误、zh-cn 维基超时、quark lemma 404，搜索摘要不引用）。台账 included 37／hidden 16／undated 5，evidence 41，node tools/v1316_evidence.mjs（10/10）重生成 docs/V1311_PERIOD_REGISTER.md 与 out/v1316/*。详见 docs/V1316_CHANGES.md、refs/V1316.md。

V13.27 视觉修订样片（用户授权三机，sulab空闲N卡优先）：CPU编码/压暗对照 tools/v1327_encode.py → out/v1327-encode（原PNG、48帧、软件x264）；首轮 out/v1327 三张静帧已汇集，片尾叶团过稀未通过。修订静帧 out/v1327-final，tools/v83_queue.py --review out/v1327-final/plan.json；11/150、4/168、91/168、13/54、16/168，4K/64spp。动态另用 out/v1327-motion 独立plan/code/collected，1280、32spp，每镜48帧；使用 tools/v1327_prepare.py 同步。队列20秒检查sulab、60秒两Mac，单卡单进程、sulab最多2 worker、27GiB/worker+24GiB主机预留；已派发帧不重复。YMY_REVIEW门控 v1327_scene，冻结快照勿覆盖。穿廊53片custom已核实为树根WebGL接触阴影（aCt），不是水池；新版导出跳过接触阴影，旧导出在镜头13跳过已核实四顶点水平代理，不挪树。书屋使用用户提供API生成的示意挂画，密钥不得入库。只有样片人工视觉验收后才能整片重渲；没有自动全片/发布流程。

V13.27 样片已完成：首轮3帧（各机1）、修订静帧5帧（sulab1/Max3/Studio1）、动态240帧（sulab43/Max147/Studio50），20:27:35汇集。out/v1327-review/index.html、10秒五镜头对照、validation.json（20段视频）与complete.done已生成，三机本轮worker均已退出。不要重启已完成队列。大水法仅V12.13前2秒全景待审候选，未找到明确用户视觉通过记录，不自动整合。acceptance.json全pending，tools/v1327_gate.py拒绝未验收整片启动；等待用户对样片的视觉判断。

V13.28 二次视觉修订：用户要求继续优先11/91，再拼短序列检查一致性；未授权跳过视觉关口整片重渲。tools/v1328_assets.py CPU准备现有CC0 tree_small_02_LOD1的减面共享资产，out/v1328/assets/tree-review.blend（packed纹理，58922面）；v1328_scene替换近景阔叶代理并重做书屋装订书册/毛笔/材质。tools/v1328_prepare.py冻结独立快照，tools/v83_queue.py --review out/v1328/plan.json（11/150、91/54与168，4K64spp）；后续动态out/v1328-motion独立plan/code/collected。sulab空闲N卡优先，20/60秒复查、单卡单进程和原RAM保护；三机均可分担，未分帧不可重复派发。YMY_REVIEW_1328门控，旧样片与快照不覆盖。

V13.28 修订静帧out/v1328-final已汇集3帧，树模型使用1000–2200m固定渐变选择（4433实例），旧硬阈值首轮out/v1328保留。正式动态tools/v83_queue.py --review out/v1328-motion/plan.json：11/120–167、91/150–197，共96帧720p/32spp；独立快照，spread_shots将不同镜头先分给空闲N卡、Mac补位，20/60秒复查照常。tools/v1328_finish.py汇集后生成4秒修改对照及20秒10段一致性序列至out/v1328-review；后者含V12.13全景待审候选、旧92案头供相邻一致性检查。所有人工状态仍pending，不把助手选片当用户验收。

V13.28 已完成：首轮3帧sulab；修订静帧sulab2/Max1；动态96帧sulab39/Max41/Studio16。out/v1328-review的18段视频（含20秒序列/4秒对照）、validation.json、complete.done已校验，三机worker退出，勿重复启动。review队列后续用同镜头/同主机实测首帧耗时与热worker速度，避免末段慢冷启动；本轮末帧98秒冷启动已记录，未重渲。用户视觉状态仍pending，20秒序列不是正式节奏/配音验收，未启动整片或发布。

V13.29 后续审查：用户要求继续Next。保留已修订11/91/4/13/16，修92案头与91书屋的陈设、灯光一致性；不把继续工作当作用户人工验收。tools/v1329_prepare.py冻结out/v1329/code，tools/v83_queue.py --review out/v1329/plan.json，92/36、168两张4K64spp；后续out/v1329-motion独立48帧720p动态。revision1329沿用1328资产，加YMY_REVIEW_1329使92调用同一study_detail/books/brushes/surfaces。sulab空闲N卡优先、20秒检查；两Mac60秒检查，原RAM保护和实测冷启动判断保留。旧code/collected不覆盖。评审收尾需明确逐镜头建议与正式片源/缺帧清单，不能循环把所有项目记成同一个泛泛pending。

V13.29 已完成：out/v1329两张4K均sulab；out/v1329-motion含92/150–197的48帧及六镜头12张首尾图，60张720p输出分工Max39/Studio15/sulab6。out/v1329-review完成15个视频、62份新渲输出SHA、首尾图、review-decisions.json及production-plan.json；三机worker退出，勿重启。选片方案明确为六镜头13/91/92/16/4/11采用修订，其余8/17/5与完整旧90/9复用；V12.13两秒候选不替代228帧复原段。M4旧90的144PNG已归档out/v1329-source且SHA全匹配。完整既有帧1002，修订场景1254（其中8个4K候选等价核对后可复用），保持2220成片帧/92.5s/双音轨。下一阶段是用户选定此具体方案后的完整4K生产，不再自动扩展一般样片轮；当前execution_enabled=false，未整片渲染或发布。

V13.30 完整4K生产已获用户授权（“begin the next step”，承接明确的V13.29选片方案）；release仍未授权。out/v1330-film独立目录，1254张修订场景帧中8张经精确代码快照与3840/64spp核对复用，新增1246张；其余1002张旧90/9/8/17/5复用，最终2220帧/92.5秒/原双音轨。按镜头冻结code/13、16、4来自v1327-final，code/11、91来自v1328-final，code/92来自v1329；所有13个输入文件SHA与两远端一致。org.yuanmingyuan.v1330.run一次性launchd由out/v1330-film/runner/v1330_run.py管理，tools/v83_queue.py --review out/v1330-film/plan.json，sulab空闲N卡优先、每20秒检查，两Mac每60秒检查；单卡单进程、sulab最多2worker、27GiB加载预留与24GiB主机预留，继续实测冷启动收益判断。满帧自动M4软件x264 slow CRF16合成，取消旧镜头4压暗，直接复制V13.26两个AAC音轨并比对，回传Studio再次解码与抽帧对源；不发布/不发邮件。状态status.html/json、render.log/err、assemble.log、finish.log；prepared.done、started、run.started、collected、assembled.done、finish.done各自独立。生产worker意外失联时停止派发并写recovery-required.json，不把SSH失败当退出而重复算；恢复须先核对全部旧worker退出、同步已有帧，禁止盲目重启或覆盖快照。原本旧预览acceptance已按本次明确生产指令记录获准，未宣称用户实际逐帧播放。

V13.30 已验证启动：两N卡(11/4)、M4(13)、Studio(91)均有首张4K输出；源PNG尺寸/CRC与首帧对照通过。org.yuanmingyuan.v1330.watch独立60秒三机进程/RSS/GPU/帧并集监测支持code/<shot>路径，watch.json为实际监测，主队列仍20秒看N卡。run/watch均由launchd持久管理，不依赖聊天会话；完成自动M4合成、Studio校验并生成finish.done，不发布。后续请查status.html/json和日志推进原任务，勿重新启动同一队列或再次把生产授权记成pending。

V13.30 正片已完成（2026-12-18 01:56）：新增1246帧sulab722/Max469/Studio55，复用8张已审4K+1002旧源；01:36:56 collected，01:56:17最终验证。out/v1330-film/yuanmingyuan-v1330-4k.mp4为706361303字节、3840×2160/24fps/2220帧/92.5秒；原双音轨逐字节一致，回传SHA/两端解码/10镜对齐/尾帧检查通过，finish.done已写，status=complete，run.log为PRODUCTION_COMPLETE，无failure/recovery标记。当前无待续渲任务，勿重启生产队列；未发布、未推送或发送邮件。成片及校验页out/v1330-film/index.html。

V13.30 已按用户“release, commit and push”发布（2026-12-18）：GitHub latest为cycles-v1330，生产标签提交6a76383；附件4K/1080p/预览/V13.30-validation.json/SHA256SUMS.txt五项均经GitHub大小和SHA核对。4K706361303字节、1080p119790611字节，均92.5秒双音轨且AAC码流不变。发布结果见out/v1330-film/publication.json和docs/V1330_RELEASE.md；不要把历史生产阶段的release_authorized=false或validation中的生成时未发布标记当作当前状态。无待渲染/待发布任务，旧版release保留，后续修改另立版本。

V13.31 用户对V13.30逐项提出视觉问题，当前仅复核和局部修订样片，不覆盖/替换已发布正片。out/v1331-audit记录8/5原生连续帧诊断及蛇弧线；旧蛇初始斜率-0.442，新候选+0.20、抬高约6.2cm，起终点不变；8的44片custom均匹配树根，拟剔除旧接触阴影代理。tools/v1331_assets.py仅CPU准备现有树/针叶/草丛/人体资产，独立out/v1331/assets（勿覆盖旧缓存）。tools/v1331_prepare.py冻结out/v1331-stills/code，tools/v83_queue.py --review out/v1331-stills/plan.json：8/100、17/126、13/54与180、16/168、91/54与168、92/36、5/94、11/150共10张4K/128spp，先目检再动态。YMY_V1331门控新植被完整替换、头手/连续袖面、两扇开窗及移椅构图。三机20/60秒复查，sulab空闲N卡优先、原RAM保护及单卡单进程；fail_on_worker_error防异常重复派发。后续闪烁须原生4K连续帧对照，不以静帧/技术校验代替视觉通过。未授权全片或新release。

V13.31 首轮10张静帧已汇集但视觉不通过（握杆、树根土裙、片尾沙盘感），不得沿用collected启动。用户授权继续下一步：out/v1331-repair独立code/plan/collected，16/168、13/54、11/150、91/54四张4K96spp，tools/v1331_prepare.py部署后tools/v83_queue.py --review out/v1331-repair/plan.json。新增v1331_grip将手指绕实际撑杆建模，袖口同杆变形；剪除针叶树扫描土裙；片尾地表多尺度颜色与收紧构图；书屋减窗外自发光。三机20/60秒检查、sulab空闲N卡优先及原RAM保护。先看静帧再独立48帧动态；原生4K闪烁对照另列，不把低分辨率动态代替。未启动全片/发布。
V13.31 局部复核第二轮使用out/v1331-refined（16/168、13/54、11/150，4K96spp），首轮repair四张保留且已退出。修正前襟误归类握杆变形；穿廊仅对实际铺地三角形内的树根补明确边界树池（视觉布置，不作历史实证）；片尾跳过原WebGL shoreWet乘法透明叠层，改为地表高度湿痕，消除错误实体白岸。相同三机20/60检查。91沿用repair，不重复算。
V13.31 第二轮refined三张已汇集；后续out/v1331-detail仅11/150、91/54两张4K96spp，修正芦苇/菖蒲导出全白（还原src/water/plants.js的绿色区间）及书屋近侧窗扇可见开合。out/v1331-window只是未启动的准备目录，不派发。三机20/60秒复查，旧worker已结束，不覆盖refined。片尾建筑地形仍需审查，当前不扩展其动态。
V13.31 书屋补核out/v1331-window-final仅91/54：中央与两侧共四扇窗同步开合，覆盖摄影机实际看见的侧窗；detail的11/150作为片尾最后静帧，91旧试样保留。随后out/v1331-repair-motion独立144帧720p32spp（16/144–191、13/30–77、91/6–53），三机20/60秒复查，sulab优先；新plan/code均已更新，不复用旧完成标记。片尾不进动态，不启动全片。
V13.31 本次局部修订已完成：repair4张/refined3张/detail2张/window-final1张共10张4K（sulab7/Max2/Studio1）；repair-motion144张720p于07:20汇集（sulab59/Max61/Studio24）。out/v1331-repair-review含最终4张静帧、三镜各2秒对照、6秒合辑及10视频校验、148源图SHA、review-decisions.json。三机worker已退出，勿重启旧队列。握杆和开窗逻辑改善；树池土壤、人物写实度仍有限，片尾未通过仅静帧；海晏堂/方壶原生4K闪烁验证尚未做。V13.30成片SHA不变，未全片/发布/推送。

V13.32 闪烁专项（用户授权下一步）：CPU射线归因out/v1332-audit确认8的浅蓝道路覆盖物为旧树木接触阴影custom平面；5高亮点落在丢失贴图/程序色的匾额、金饰、铜器及石座。tools/v1332_plaque_assets.mjs仅CPU Canvas恢复方壶14匾图集，110三角形精确匹配、30三角形仅UV有限距离映射（最大3.74cm），保留旧几何，其他景区950三角形不动。out/v1332-imports为独立24帧4K48spp（8/96–107、5/84–95），tools/v1332_prepare.py冻结V13.26基线加导入修正，tools/v83_queue.py --review out/v1332-imports/plan.json。revision1332不启用V13.31换树/人物/书屋等，保持原采样和机位，先隔离导入问题。三机20/60秒复查、sulab空闲N卡优先、单卡单进程/RAM保护/失联停止。12帧目检及时间变化分析有效后才扩各2秒，原生4K，独立完成标记，不自动全片或发布。
V13.32 首轮24帧已汇集；12帧诊断右路运动补偿残差-21.4%，方壶roof/shore孤立高亮均降为0，trees仍有少量金属反光，front_road残差基本不变。现扩展out/v1332-motion：8/96–143、5/84–131，各48原生4K帧，仍48spp/imports；核对独立code、资产、采样设置SHA相同后从imports复用24PNG（reuse.json），新增72帧。工具tools/v1332_prepare.py及v83_queue.py --review，三机20/60复查；保留共享机既有OOM保护的最多2个N卡worker、27GiB加载预留+24GiB主机预留，其余空卡不突破上限，两Mac分担。新目录/新完成标记，不重算已复用帧；未全片或发布。
V13.32 已完成：首轮24帧(sulab14/Max5/Studio5)，扩展新增72帧(sulab43/Max15/Studio14)，24帧复用，96唯一帧于08:04:02 collected。out/v1332-review为交付页，12个MP4校验通过，96源PNG尺寸/CRC/SHA已记录。完整48帧右路残差-9.41%；方壶roof高亮均值11.75→0.0208、shore8.46→0、trees4.65→3.23；front_road残差基本不变。不是全画面无闪烁，不用12帧的roof=0覆盖完整结果。三机worker已退出；原V13.30 SHA不变，未全片/发布/推送。已有code/collected勿重启。匾额CPU生成器支持独立输出目录，拒绝覆盖既有图集；以原BIN边框恢复蓝/黑样式，不依赖手工styles前置文件。

V13.33 人物专项（用户授权下一步）：CPU构建独立人物原型out/v1333/assets-v2/actors.blend，保留assets首稿（绑定梯度过大，未用于GPU）。tools/v1333_people重建连续衣身/袖面、贴合饰边、固定在网格上的actor_rest纹理、实际头颈与发套；保留V13.31握杆网格/杆轨迹。v1333_motion按显式角色处理脚底支撑、身体、袖口与杆，先tools/v1333_check.py做48帧CPU检查。仅视觉造型，不新增衣冠史证。out/v1333-baseline以revision1331补13/180同场景旧人物基准；16/168复用out/v1331-refined。out/v1333-stills以revision1333渲染16/168、13/180两张4K96spp。tools/v1333_prepare.py独立冻结code和资产哈希；tools/v83_queue.py --review <root>/plan.json，三机20/60秒检查，sulab空闲N卡优先、单卡单进程/最多2worker与原RAM保护。静帧复核后再做各2秒动态，未全片/发布。旧collected/资产勿覆盖。
V13.33 用户提醒sulab四卡空闲后已实查：4卡无进程、约121GiB主机可用。此轮中等人物场景允许plan指定sulab_worker_limit=4、sulab_load_reserve_gib=16；保留24GiB主机预留，按实际RSS上调峰值并动态限流，20秒逐卡复查，其他版本默认2worker/27GiB不变。首轮v2静帧发现帽子细节减弱、裤脚过平及网格撑杆不触发旧涟漪，未进动态。修订assets-v3加入帽子编织、垂褶与系带、网格杆端点兼容；CPU48帧握杆/脚底/纹理检查通过，另核对三圈涟漪。out/v1333-final独立4张4K96spp（16/144与168、13/150与180），四空闲N卡优先，Mac继续60秒检查；旧v2与旧完成标记保留，不重复派发。
V13.33 四张修订静帧已由sulab四张空闲卡各完成一帧（约68秒），v3样片修复帽子细节/裤褶/系带和网格杆涟漪；人物仍属程序化造型，不宣称写实最终通过。现进入out/v1333-motion：16/144–191、13/150–197，共96帧1920×1080、48spp；四N卡优先，四worker/16GiB加载预算+24GiB主机预留仅适用本轮人物场景，Mac主动补位。GPU检查已补充满卡时RSS记录，退出PID的ps状态1不当成SSH失联。独立tools/v1333_watch.py在out/v1333-watch-v2记录N卡20秒、两Mac60秒状态/进程/各机实际帧；tasks.json包含本轮四组任务，准备和目检间隙也持续监测。首个watch版本已停（远端未同步plan造成计数缺失，v2改传本地清单）。全部汇集并交付后写watch-v2/stop，不沿用旧标记。
V13.33 已完成并交付：基准1张N卡、首轮v2静帧2张N卡、修订v3静帧4张由四N卡各1张；动态96张1080p于10:46:17汇集（sulab52/Max29/Studio15），未重复派发。out/v1333-review含选定4张4K+96动态源图SHA、9个MP4完整解码/帧数/时长校验、4秒对照、原像素静帧和姿态表。握杆/纹理/支撑脚CPU检查通过；外观、重心转移仍偏程序化，未声称全片视觉通过。三机本轮worker均退出；独立watch-v2在交付检查完成后写stop，日志保留。V13.30 SHA不变，未全片/发布/提交推送。已有code/collected不得重启。20秒N卡、60秒两Mac、空闲N卡优先为长期规则。


V13.34 片尾材质/景观小样：独立 out/v1334-stills，镜头11/150，4K 96samples，tools/v83_queue.py --review out/v1334-stills/plan.json。只恢复项目屋瓦主色、地形源掩膜及有地面命中检查的林下植被，保留湖形、地形坐标、建筑布局与V13.31机位。tools/v1334_watch.py 使用 out/v1334-watch/tasks.json，准备期也20/60秒三机复查。sulab优先，最多4张空闲物理卡、每卡一进程，初始RAM预留27GiB/进程+24GiB主机余量；单张静帧不重复派发，视觉复核后才准备2秒动态。屋瓦aux剪边掩膜未恢复，不能宣称完整材质/历史复原。未授权全片。

V13.34 动态补验：同静帧快照，out/v1334-motion/3840/11 的126–173，48帧/2秒/96samples；150无损复用静帧，只新算47帧。静帧目视确认主瓦色与地表有改善，但庭院/岸线模型感未通过。静帧sulab实测RSS18.1GiB后，动态加载预留22GiB/worker、主机留24GiB，允许4张空闲N卡并由两Mac分担；20/60秒独立复查持续，勿重复派150。

V13.34 动态复核：48帧解码/相机检查虽通过，连续帧检查发现Studio的131、142、161出现庭院十字路口黑块，初轮不通过。原始帧和初轮视频/指标留存 out/v1334-review/initial-motion；仅用同快照 tools/v83_queue.py --review out/v1334-repair/plan.json 在N卡复核3张，独立out/v1334-repair和out/v1334-watch-repair，20/60秒三机检查，勿覆盖初轮PNG或重复派已运行帧。后端差异与共面路面交叠仅为待核实原因。

V13.34 复核结果：N卡同场景131/142/161三张的路口黑像素36/38/34→0/0/0，机位检查通过；原帧不覆盖，最终48帧由 out/v1334-selected 来源表/符号链接选择，selected是选片目录不是渲染队列。初轮48个唯一帧号+3张明确复核（不可加成51个唯一帧）；最终来源N卡34、Max14，Studio原3张被替换保留。src/sites/changchun/site.js已消除十字甬路5.72㎡共面重叠，tools/v1334_path_check.mjs验证5种庭院覆盖不变，但当前冻结11.bin未重新导出。后续须从修正生成器重新导出再验证，不能只依赖后端绕过。整体模型感仍未通过，未整片或发布。


V13.35 源导出验证：使用旧导出前的17807e43源码隔离快照，仅应用与当前site.js一致的十字甬路去重。CPU软件导出位于out/v1335-export/baseline；geometry只替换旧11.bin的613/751两组brick-path，其余1250组中非修订项保留原偏移和字节。materials另附全部34类建筑材料的匹配UV/aux/uniforms，覆盖率100%；当前源码全导出有布局变化，out/v1335-export/full只留审查，不纳入样片。
V13.35 首步两后端对照：out/v1335-geometry-n与out/v1335-geometry-studio均镜头11/142、4K96samples、同冻结code和新geometry源，分别allowed_hosts=sulab/studio。明确的两后端验证，不是同队列重复派帧。tools/v1335_watch.py独立out/v1335-watch/tasks.json，从准备期20/60秒复查三机；两组验证后才做材质静帧与2秒动态。未授权全片。

V13.35 两后端几何142均通过：Studio/N卡问题区域黑像素均0，旧Studio为38。实际新导出两组道路共23处重叠归零、覆盖面积完全相等；相机一致。随后out/v1335-stills仅11/150，4K96samples，source_materials=true，使用out/v1335-export/materials；source aux.z恢复屋瓦剪边，34类源颜色/粗糙度和UV匹配全覆盖，琉璃roughness下限0.38。本轮独立watch继续，不沿用已完成队列。静帧视觉复核后再2秒动态。

V13.35 材质静帧修订：首轮out/v1335-stills/11/150保留。屋瓦4022678个三角形中39640个跨越aux.z剪边阈值，改为在着色点对插值后的原始aux.z执行step(0.5,aux.z)，避免先着色再插值的混色边界。正式候选out/v1335-final，仅150/4K96samples；source uniforms、几何、相机、曝光不变。后续动态必须复制final/code并复用final150，不得用首轮stills150混入。watch继续20/60秒复查；未启动全片。

V13.35 动态补验已按修订静帧开启：out/v1335-motion/3840/11的126–173，48帧/2秒/96samples；150只复用out/v1335-final，新增47帧。code_from=out/v1335-final/code，源out/v1335-export/materials，4N卡+两Mac、22GiB加载预留、24GiB主机余量、20/60秒复查。frame_priority让Studio先计算142，复核去重路口和新材质；不要重复派150。静帧材料区别改善，但整体模型感尚未通过；未整片/发布。

V13.35 已完成：动态48帧12:32:47汇集，新算sulab30/Max14/Studio3，复用final150；Studio优先142验证新几何+新材质。原路口48帧黑像素均0，三个MP4的48帧/2秒/24fps/解码和48帧机位检查通过，六worker场景/材质审计一致。out/v1335-review含静帧、原像素对照、拖动比较、MP4、连续帧诊断与决策；几何修复已进入本轮实际源文件，不需要后端换帧。watch在worker全退出后停止，out/v1335-watch/{stop,done}保留。整体建筑/庭院/岸线模型感仍未通过，用户验收未记录，未全片/发布/提交推送；原V13.30 SHA未变。请勿重启collected队列；下一轮使用新目录/任务清单。


V13.36 含经堂样板：独立out/v1336-stills，镜头11/150、4K96samples。out/v1336/assets-v2从17807e43同布局源码重建主殿，保留原屋顶外形与饰件包络，檐口/屋脊/建筑占地和包围盒均一致；只升级檐下、柱梁、门窗和台基，并恢复这些网格的源法线。前院沿原86×50.5m范围，最多8cm横坡、既有树木落点的树池、浅排水带与有缝铺地；不更改其他建筑/机位/曝光/既有材质。精确匹配删除旧主殿+前院12574三角形，匹配坐标误差0；原其他索引保留。首轮assets为屋顶装饰包络扩大试验，仅保留，不纳入渲染。tools/v1336_watch.py从准备期独立20/60秒三机复查，空闲N优先。静帧改善后才做2秒动态，不得全片重渲。

V13.36 静帧已完成、视觉未通过：sulab仅渲染11/150一张4K96samples（13:00:55汇集），out/v1336-review提供总览、主殿/前院原像素对照及明确标注3倍最近邻放大。主殿投影约137px宽，新增细节在当前机位收益有限；新主殿501904三角形中约99.2%的单三角形投影面积小于1px²（未做遮挡剔除，不等于可见像素数）。没有启动2秒动态或全片，不推广此候选。范围/尺度/材质参数/机位检查通过，原V13.30 SHA未变。watch在确认三机本任务worker退出后停止，保留stop/done和日志。旧版本与候选均保留；后续先做主景占屏比例/景观整体层次静帧，不盲目扩大微细节渲染。


V13.37 构图×景观静帧测试：独立out/v1337-stills，四张4K96samples，ID150=A构图/原景观、151=B构图/原景观、152=A构图/树群灌丛、153=B构图/树群灌丛。这些不是连续帧，场景时间统一150。源用out/v1335-export/materials，不推广V13.36微细节候选；建筑/湖形/地形/材质/光照/曝光保持基线。A在原相机位置收紧取景，B更低更近、减少全园覆盖。景观仅复用现有树灌资产补林群，候选789树+1569灌丛，实际导出建筑/铺地/小围合庭院1m占地图并按树冠半径避让，再以场景地面射线验收。out/v1337/assets-v3为选定数据；早期assets与assets-v2过稀，只保留。tools/v1337_watch.py独立20/60秒三机监测，从准备期启用；四张独立静帧优先空闲N卡，不重复派发，Mac随待算帧补位；仅静帧，不做动态或全片。

V13.37 已完成：四张静帧13:38:29汇集，sulab四N卡各一张；785树/1538灌丛落地，A/B景观版位置哈希相同。相机对照、时间150、曝光/世界光强一致性检查通过。out/v1337-review提供四组原图、拖动对照、结论；倾向B构图，补植收益较小，整体模型感仍未通过。未动态/全片/发布/提交推送，原V13.30 SHA不变。watch确认三机worker退出后停止；勿复用旧完成标记。用户反馈token增长快，后续压缩中间说明、合并检查，只汇报关键结果与异常。

V13.38 B机位景观静帧：仅out/v1338-stills/3840/11/0153.png，4K96samples，固定V13.37 B机位/时间150/日光/曝光。沿用V13.35源和V13.37补植，新增主岛外围树群/岸边低灌候选（33树281灌），实际地面射线验收；v1338_landscape仅地表/低位石头的岸边色调及远地表/树叶距离调色，建筑/湖形/地形几何不变。tools/v1338_prepare.py冻结同步独立code/assets，tools/v83_queue.py --review out/v1338-stills/plan.json，tools/v1338_watch.py在out/v1338-watch从准备起20秒查sulab/60秒查两Mac。单张优先空闲N卡，无可拆分余帧则Mac监测，不重复计算。仅静帧，未授权跳过视觉验收动态/全片；tools/v1338_finish.py生成同机位对照。

V13.38 已完成：一张4K静帧14:07:01汇集，sulab一张N卡；最终817树/1818灌，较V13.37净增32/280。相机/焦距/时间/曝光/世界光一致；out/v1338-review提供原图、滑动对照、岸线原像素裁切。树群局部层次改善，但白色护岸硬边/庭院平铺/重复树形仍明显，整体视觉未通过，不进入动态或推广。三机本轮worker退出后停止独立watch，日志保留；未全片/发布/提交推送。

V13.39 护岸专项静帧：CPU屏幕射线定位三处亮白护岸命中stoneQingshi（1072/1078/1070），源见17807e43的rockery/compose.js和materials/stone.js；上一轮rock材质未覆盖青石。tools/v1339_source.py在out/v1339-source只拆分主岛前/东/南岸180个实例，顶点/索引原字节及实例多重集保持，独立名stoneQingshi-V1339。v1339_shore继承V13.38景观，目标青石改青灰/近水湿暗色及5.5cm限角/防交叠两段倒角；树群位置哈希、B相机/曝光/光照冻结。out/v1339-stills仅11/153一张4K96samples，tools/v1339_prepare.py独立冻结同步，v83_queue.py --review；v1339_watch从准备起20秒sulab/60秒Mac复查，单帧优先N卡，Mac无余帧不重复算。仅静帧，未动态/全片。out/v1339-source/pixel-probes.json、split-validation.json保留定位和源拆分证据。

V13.39 已完成：sulab单张4K护岸静帧，out/v1339-review有前后对照、180石块选区投影、原像素岸线裁切和技术检查。相机/光照/曝光/时间与V13.38相等，817树/1818灌的完整落位审计相同。亮白护岸明显收敛，但重复块状轮廓与岸坡过渡未解决，倒角收益有限；整体视觉未通过，材质方向仅候选，未动态/全片/发布/提交推送。确认三机本轮worker退出后停止独立watch，日志保留，勿重启旧collected。

V13.40 局部护岸组合静帧：仅out/v1340-stills/11/153、4K96samples，V13.39 B机位基准。tools/v1340_source.py从v1339-source保留全部顶点/索引和其他实例，仅调整x>1880、z约-113至-92的一段21.5m岸线20块青石的高低/沿岸长度/轻微朝向/埋深。out/v1340-source/changes.json逐实例记录前后矩阵，validation.json核验恰好20实例变更。v1340_bank继承V13.39材质及倒角，仅在背后0.45–3.8m宽、海拔>0.5m的土坡带做最多9cm局部抬升/土草混色，水网格及水线不改，其他地形不改；树群在调整前按冻结配置落位，位置不动。v1340_prepare独立快照同步，v83_queue --review独立plan；v1340_watch从准备起20秒sulab/60秒Mac复查，单帧空闲N卡优先。未动态/全片，tools/v1340_finish.py交付同机位全图与460×300原像素局部对照。

V13.40 水线保护修订：CPU相邻面复查发现原74候选顶点关联30个接水三角面，已在出图前仅终止本轮sulab worker PID401921，首轮out/v1340-stills保留中止记录。v1340_bank排除全部接水三角面顶点，剔除13、保留61个候选，172关联面接水数0。正式候选改out/v1340-final独立code/plan/collected，watch任务清单同步更新并持续20/60秒复查，不能重启首轮。

V13.40 已完成：out/v1340-final唯一一张4K静帧，sulab计算，首轮stills在加载期中止无出图。out/v1340-review提供同机位全图及460×300原像素局部对照。相机/光照/时间/曝光/完整植被审计一致，CPU预检61个候选、Blender实际修改63个顶点（以运行审计为准）；运行时仍排除所有接水三角面的顶点。视觉未通过：连续积木感减弱，但可见空隙偏大、石头仍显散摆；不推广此几何。后续应建立连续底层与土体承托，不继续仅随机缩放下沉。三机worker退出后停止watch，日志保留；未动态/全片/发布/提交推送。

V13.41 单段护岸结构试样：从V13.39恢复，完全不复用V13.40缩放/下沉/抬坡几何。tools/v1341_assets.py生成out/v1341-source-v2与out/v1341/assets-v2：移除同段20实例，换27块双层青石，底层连续覆盖22.24m、上层错缝；13cm为设计高度区间搭接，不冒充精确接触求解。独立连续背衬土体最外顶点距水线SDF约0.439m，原地形/水面网格不改；土体在树群落位后添加。初始CPU输出out/v1341-source/assets仅保留，v2修正实例坐标轴手性，未用于GPU。局部先out/v1341-local（1920/11/1基准、2候选，48spp），专用tools/v1341_local.py冻结为code/cycles-render.py兼容队列，仅显示原地形局部/护岸/简化水面，不能作正片验收。局部复核后才启动out/v1341-stills的B机位153、4K96spp。v1341_prepare独立快照，v83_queue --review；v1341_watch从准备起20秒sulab/60秒Mac复查、N卡优先，任务清单含两组。树群冻结，不扩展其他岸段，不动态/全片。

V13.41 近看修订：首轮out/v1341-local（旧段1/首轮2）两张由两N卡各完成一张；首轮上层太低且退台太深，岸坡三角面穿出，未进B机位。正式候选out/v1341-source-v3/assets-v3：26石（底11/上15），底顶0.45、上底0.30，合并末端短块，保留原地形/水面；v1341_structure在植被落位后添加岸内背衬。out/v1341-local-v3仅2一张修订近看已完成，低模外观仍待审，仅结构方向进入out/v1341-stills/3840/11/0153.png的4K96spp B机位检查。watch清单已加入local-v3、active=stills；不得将近看当4K或正式验收。v1341_check.py核对恰好移除20/新增26及其余实例不变。旧CPU/近看版本保留，不重启collected。

V13.41 已完成：局部近看3张（基准/首轮/v3）+B机位4K1张，共4个独立输出，均sulab，首次两卡并行后续单张；不累加同步副本。out/v1341-review包含两类对照、同区域原像素裁切和完整校验。26石双层承托比上一轮清楚、断续大缝减轻，但低模棱面/排列整齐仍明显，全景收益有限，整体视觉未通过、未推广。B机位相机/光照/时间/曝光/817树1818灌完整落位审计与V13.39相同，原地形和水网格不改。确认三机worker退出后停止watch，旧CPU/局部试验保留；未动态/全片/发布/提交推送。

V13.42 前景树冠静帧：out/v1342-stills仅11/153、4K96spp，V13.39 B机位/源/护岸基准，未纳入V13.40/41。CPU从原有前景阔叶树选7根点；out/v1342/assets/crowns.blend包含3个broad_high高细节树冠变体（376155面，旧broad_mid58922面），归一化到旧包围盒，根区不变、树冠平滑受限变化，不加新树。v1342_crowns仅换选定对象网格，复用原矩阵和材质；投影包围盒重叠建筑保护矩形的候选跳过，全体树/灌丛矩阵前后哈希核对。v1342_prepare冻结同步，v83_queue --review；v1342_watch从准备起20/60秒三机复查、空闲N卡优先。仅一张同机位测试，未动态/全片，候选不自动推广。

V13.42 材质索引修订：首轮实际替换5树、跳过2树，发现materials.clear使面索引归零，树冠误用枝干材质；该帧及out/v1342-initial-review仅诊断、不验收。v1342_crowns保存/恢复面片材质索引，CPU三个变体核验314603叶片面/47407枝面/14145干面完全恢复。正式改out/v1342-final独立plan/code/collected，资产不变、watch清单更新并持续20/60秒。禁止重启或覆盖首轮。

V13.42 已完成：正式out/v1342-final一张4K，实际替换5树、跳过2个视线候选；首轮错误帧单独保留out/v1342-initial-review，不纳入最终选图。每树58922→376155面，5树净增1586165面；矩阵全体哈希、相机/时间/曝光/世界光/补植落位一致，叶片材质映射已修复并逐项核验。out/v1342-review含同机位和原像素前景对照；枝叶更完整但同源主分枝仍相似、全景收益有限，整体视觉未通过，不推广全园高面数替换。两次尝试均sulab，最终选图1张；确认三机worker退出后停止watch，未动态/全片/发布/提交推送。

V13.43 三种树形局部测试：以V13.39为园景基准，目标根点取V13.42已验证的V1331 broad_mid.207/.497/.091，不纳入V13.40–42几何。tools/v1343_leaf_probe.py提取原broad_high叶片连通片段及逐角UV；v1343_assets.py生成低分叉宽冠、直立分层冠、偏侧不对称冠三种连通主枝结构，材质仍用原树，约束在旧原型包围盒内，根点不动。v1343_trees.py保留原材质面索引并核对全体树变换哈希。先out/v1343-local（1旧3树、2首轮新树，1920/48spp）；首轮过稀，out/v1343-local-v2/2补叶及连续树干UV后仍层板感重。当前out/v1343/assets-v3/trees.blend与local-v3/2加入非均匀分枝高度/方向和枝叶上下起伏；v3保留generator.py/leaf-extractor.py和checks.json。三树面数413232/368377/345279，叶片片段23040/20480/19200，不把片段数当生物叶数。v1343_prepare独立冻结、v83_queue --review，v1343_watch从准备起20/60秒三机复查，N卡优先。B机位out/v1343-stills只建plan，尚未启动；局部有效后才出4K，不自动推广/动态/全片。

V13.43 已完成局部试验并止步：out/v1343-local基准1/首轮2、local-v2/2、local-v3/2，共4张1920样图，均sulab（首轮两卡并行）；out/v1343-review交付同机位对照。三种主枝轮廓不同，稀疏/层板感有所改善，但树干及分叉生硬，自然度不如原扫描资产，局部视觉未通过。未启动out/v1343-stills，not-started.json记录原因，不能统计为4K或声称已做园景矩阵校验。没有替换生产树、未动态/全片/发布/提交推送。确认三机worker退出后停止watch，所有候选/快照保留。后续不继续仅给生硬骨架加叶，先选择可靠独立树形资产或成熟生成方法。

V13.44 独立资产筛选：本地阔叶树基本同源，转查官方Poly Haven目录，下载island_tree_01/02、jacaranda_tree作者LOD1与1k纹理，33文件MD5核验，目录/作者/许可页保留out/v1344/catalog和downloads/manifest.json。assets为原打包，assets-clean只移除两扫描树245/202个低位外缘地面片，jacaranda原样；不直接作为历史树种依据。local/1920/11的1旧树、2新资产及local-clean/2已由N卡完成，同机位、统一最大展示尺寸、等比缩放。自然分叉/独立轮廓改善，现仅进入out/v1344-stills/3840/11/0153一张4K96spp B机位，V13.39基准。v1344_trees保留三个原根点和竖轴方向，作者原材质，等比尺寸按原树高起算并保护建筑视线；不强行保持旧非均匀矩阵。其他树网格/矩阵哈希核验，根点误差阈值0.2mm。stills用assets-clean/b-cases.json，local使用旧cases.json{}未改；快照独立，watch清单已更新，20/60秒三机检查，N卡优先/26GiB预算。未推广/动态/全片。

V13.44 已完成：局部3张+B机位4K1张，均sulab；out/v1344-review交付来源/局部/原像素/B机位对照。3资产全部入镜，无额外缩小，树高约8.569/13.899/8.232m，根点误差0；其他树网格/矩阵、相机/时间/曝光/世界光及补植审计与V13.39一致。独立形态减少重复，但叶色/根部融合待审，历史树种未确认，保留候选不推广。公共资产API仅用于目录/文件下载，未用用户API密钥或图像生成API。确认三机worker退出后停止watch，原文件/清理副本/快照和许可记录保留。未动态/全片/发布/提交推送。

V13.45 色彩/根部融合静帧：out/v1345-stills仅11/153、4K96spp，基准V13.44三树及尺寸/根点/机位/照明不变。v1345_integration继承v1344_trees，仅复制目标材质、适度叶色校正和根部0.45m内土色/AO过渡；不新增阴影贴片或修改几何。CPU材质图检查保留透明度/法线/粗糙度纹理连接；源根点中心距地约+5/−1/+1mm。运行时实际地形BVH探测低位根部样点，至少一个6cm内近地样点才继续，记录分布；不将凸起根面全当悬空。顶点/拓扑SHA与矩阵前后核对。v1345_prepare独立快照同步，v83_queue --review，新watch清单20/60秒，N卡优先/30GiB预算，单帧无余量不重复派Mac。未动态/全片/推广。

V13.45 已完成：sulab一张4K同机位静帧，out/v1345-review含全图、树群及三根部原像素对照。三树顶点/拓扑SHA、矩阵、根点/尺寸/包围盒与V13.44一致，透明度/法线/粗糙度纹理连接未改；根部样点来自实际面片顶点，均有近地接触，分布见validation和报告，不把凸起根表面当悬空。叶色更协调、根部过渡略改善，静帧仍待人工验收；未动态/推广/全片/发布/提交推送。确认三机worker退出后停止watch，日志与旧样片保留。

V13.46 两秒动态已按用户“do next”授权启动：out/v1346-motion，11/126–173共48新帧、原生4K96spp/24fps。三树/根点/材质/照明沿V13.45；B机位150帧为锚点，原shot11 smoothstep位移相对B施加，焦距38mm方向固定，场景时间连续；不加风摆。旧静帧153的旧回调时间不同，不能复用为动态150。v1337_scene仅motion_review标记分支调用v1346_motion逐帧SHA/矩阵/根点/照明审计；真实资产起中末CPU检查通过。独立watch从准备起20秒sulab/60秒Mac，三机主动分担，30GiB预算+24GiB主机余量；Max先150、Studio先142。v83_queue新增可选tail_balance和历史启动估计，只在空闲worker领取下一帧前比较暖机ETA释放慢worker，未分配帧留全局队列，无抢帧/重复算；纯ETA案例已验证。v1346_finish/temporal汇集后生成静音2秒MP4、裁切及技术/时间残差诊断；未整片或发布，视觉待审。

V13.46 输入补齐恢复：首轮Max缺out/v1339-stills/3840/11/0153.v1337.json，队列fail-closed停派。tools/v1346_recover_inputs.py逐机确认本轮Python worker全退出，校验/同步已成帧（0），补齐相机参考并核对三机SHA一致后恢复同一计划；未改渲染参数或冻结worker代码。首轮日志/incident留attempt1-*，input-recovery.json记录检查，source-hashes补入遗漏输入；v1346_prepare今后自动同步此参考。watch持续20/60秒。恢复渲染使用新的render.log/err，不重派仍在运行的帧。

V13.46动态审查完成：out/v1346-motion镜头11帧126–173共48张原生4K/96spp，唯一分工sulab20、Max23、Studio5。out/v1346-review含2秒4K、1080p、原像素前景裁切、抽帧及时间诊断；解码/帧数/相机/根点/几何/照明通过。抽帧仍见近岸地面平、岸线硬、叶冠偏软；未记录原速人工视觉通过，不推广全片。三机worker已退出，汇集完成后停止独立20/60秒检查器。优先sulab规则持续有效，额外冷启动须考虑RAM及总工期。

V13.47近岸层次静帧：out/v1347-stills仅11/153、4K96spp、固定scene150/B机位，基准复用V13.45静帧。v1347_assets依据冻结水线/地形和V13.37真实占地图生成近岸场；v1347_bank继承V13.45三树及V13.39护岸，不用V13.40/41几何。岸内2.5–30m浅起伏最高42cm，接水面顶点原字节保护，所有旧植被中心6m内不抬地；370低植被候选32–77cm，运行时排除近旧植被点并射线贴地，禁止移树。v1347_prepare冻结同步三机，v83_queue --review单张优先N卡，Mac无余帧只监测。独立v1347_watch从准备起20/60秒检查三机，不能沿用旧完成标记；静帧验收前不动态或全片。

V13.47完成但不采用：sulab唯一一张B4K，out/v1347-review提供基准/候选全图与原像素近岸对照。新增243低植被；1881仅为正向位移顶点数。视觉收益有限，水线折角/成排石块/庭院平面仍明显，未动态/全片。原渲染起伏最低约−2cm跳过正向筛选的根部保护，审计6m规则不能视作完整通过；三主树实测接地和相机/既有补植一致检查通过。tools/v1347_bank已改非负位移并CPU预检，冻结code/图片保留，未重渲修正源码，不得误用为修正后验证。三机worker退出后停止独立watch；后续新任务新根目录。

V13.48岸坡结构静帧：out/v1348-stills仅11/153、4K96spp、B/scene150，基准V13.45；不纳入V13.47。v1348_geometry使用冻结源exact水距，对前景一段源38地形做共享边自适应细分与连续水下/湿岸/岸上截面，外边界相等/覆盖面积差0；6630旧面→48136面，23970顶点。保护131旧植被中心、52石岸中心及垂直遮缝面。v1348_bank在固定植被落位后准确匹配删除旧面、插入新岸坡，实际根点和旧植被矩阵/网格身份再核验；水面不改，无新增植物。CPU真实源38演练通过，不能代替全场景结果。v1348_prepare冻结同步，v83_queue --review单张N卡优先；独立watch从准备期20/60秒查三机。未动态/全片，待静帧视觉复核。

V13.48正式导入修订：首轮stills加载期因匹配6322/6630面而安全中止，无出图。已复现mesh.validate删除重复面（源38全组20480重复面、本段308）；assets-final基于实际有效拓扑重建，开放边界不拆分，6322旧面→47060新面/23816顶点，接缝/覆盖/CPU接地再次通过。确认三机worker退出后使用独立out/v1348-final，watch任务清单已更新持续20/60秒；旧快照保留，勿重启首轮。

V13.48完成：正式out/v1348-final仅一张4K由sulab完成，首轮stills0帧。完整场景匹配6322面→47060面，匹配误差0.056mm，三根点接地约+5/−1/+1mm，旧植被身份/矩阵与B机位/照明/时间审计保持。out/v1348-review全图/原像素/几何交线对照已交付；岸线折角减弱、局部坡面改善，保留候选待人工验收，整镜模型感仍未通过，未动态/全片/推广。交线叠图未做遮挡剔除。三机worker退出后停止独立watch；勿重启已collected队列。

V13.49岸坡动态：用户继续指令授权out/v1349-motion的11/126–173共48张新4K96spp，2秒24fps静音。V13.48-final岸坡/材质冻结，V13.46运镜/cases原样复用，不复用静帧153。v1349_motion逐帧核验实际岸坡23816顶点/47060面SHA/矩阵及三树；原218代码文件与V13.48-final相同，起中末岸坡CPU预检通过。v1349_prepare同步三机，v83_queue --review；新watch从准备起20/60秒复查，N优先、30GiB预算、Mac主动分担，Max先150/Studio先142，按暖机ETA收尾。v1349_finish输出4K/1080p/原像素/与V13.46同帧左右对照，逐帧核验相机照明一致；静帧/动态视觉不等于整镜或全片通过。勿重复启动。

V13.49完成：48新4K帧，唯一分工sulab20/Max23/Studio5；out/v1349-review含2秒4K、1080p、原像素与V13.46左右同步对照，全部帧数/24fps/2秒/解码通过。逐帧相机照明与旧动态一致，岸坡SHA/矩阵及三树根点/几何通过。三个岸线区域抽样/高残差帧未见明显裂口跳位，指定孤立亮点检测0；不等于无细闪，原速人工验收未记录，整镜模型感仍未通过。未全片/发布/推广。worker退出、帧汇集后停止独立20/60秒watch；勿重启collected队列。

V13.50整体景观静帧：记住最终目标是改善后完整正片，六组用户问题/验收路径已集中docs/FILM_VISUAL_ACCEPTANCE.md并链接总计划。out/v1350-stills只新增11/153一张4K96spp，V13.48-final机位/三主树/岸坡基准不动。v1350_landscape移除六段180旧石实例19896面，换207作者LOD1扫描岩石+连续土体承托；32树/1063低灌候选按四处林缘组织，实际地面/间距/视线筛选，CPU预计13树。源石CPU按正式validate匹配通过，避免重复面旧坑。v1350_prepare冻结同步三机，v83_queue --review单张N优先；独立watch20/60秒从准备持续。全图可见改善才进入后续验收，不能无上限片尾微调；未动态/全片/发布。

V13.50完成：sulab唯一1张4K，实际13新树/1027低灌/207扫描岩石。相机曝光时间、三主树、旧补植及V13.48岸坡审计一致；19896旧石面准确匹配。全图可见前景林缘成片、石岸方块感减弱，但中央庭院与远景仍偏程序化，整镜未通过；保留候选，未动态/全片/推广。out/film-visual-review/index.html汇集六组原反馈与证据，下一步回到统一正片审查，不无限增加前景小细节。watch在汇集且三机worker退出后停止；最终交付路径见docs/FILM_VISUAL_ACCEPTANCE.md。

用户已要求按六项统一收尾，不无限追加片尾小样；视觉通过后才必要重渲/合成/全片验收。本轮CPU复核与12秒汇编在out/film-visual-review/closeout.html，candidate-selection.json分别记录保留候选/未解决/证据缺口，approved_shots为空、full_render_eligible=false（审查记录，不是执行计划）。书屋两项功能有证据；海晏堂道路草地、人物仍未解决；蛇口已有V13.31静帧/解析上抛但缺动态；方壶残余待原速审看；片尾当前暂停追加。下一工作优先海晏堂和穿廊/舟行共用人物修订，不再自动跳回片尾局部加细节。本轮无GPU任务、无新渲染帧，无全片或发布。

V13.51 六项收尾（2026-12-19）：本地 out/v1351-review/index.html、six-issues-16s.mp4、review-only.json。独立三机巡检 out/v1351-watch 已结束，全部本轮队列已 collected，勿重启。拟采用 8=v1351-garden，17=v1351-snake，13=v1351-actors-final，16=v1351-boat（不要用 actors-final 的 16），91/92=v1351-study，5=v1332-motion，11=v1349-motion。V13.50 仅静帧，未混入。候选 386 张，含本轮选用 290 张（sulab 170、Max 91、Studio 29）及两组既有 48 帧；排除旧人物试验和副本。不同快照与采样须分别核对，详见 docs/FILM_VISUAL_ACCEPTANCE.md。审查清单不代表人工通过，正片取决于用户视觉选择。后续生产须另建任务清单、目录、三机巡检和完成标记。

V13.51 正片（2026-12-19）：用户确认六项右侧候选，授权必要补渲、合成与验收。Studio 一次性 org.yuanmingyuan.v1351.film 运行 tools/v1351_run.py，独立 out/v1351-film，status.html、status.json、render.log、render.err、run.err；org.yuanmingyuan.v1351.filmwatch 使用 YMY_WATCH_ROOT=out/v1351-film/watch 的 tools/v1351_watch.py，watch/log2、err2、三机 JSON。sulab 20 秒、两 Mac 60 秒，空闲 N 卡优先。所有 code_roots 直接复用审过的七份冻结目录，严禁改写。plan.json 中 1674 帧包含已放入的 386 张候选；新增 1288，复用原片 90/9/4 共 582。uv run --offline --no-project --with pillow python tools/v1351_progress.py 统计唯一新帧和实收，输出 first-frames.jpg。满帧后自动停止巡检、M4 合成回传、Studio 解码和时间戳/音轨校验。核对 finish.done、validation.json 和 yuanmingyuan-v1351-4k.mp4。任何失败均先查 recovery-required.json、failure.json 及三机进程和已回传文件；不要重复启动或再运行 prepare。未授权发布。

V13.51 已完成：2026-12-19 04:12 Studio 验收结束，sulab 789、Max 307、Studio 192，全部 1288 张回传。finish.done、watch/done 和双音轨及 2220 帧时间戳已核实，两项一次性 launchd 服务已移除，不再重启。用户随后授权提交、推送及发布 cycles-v1351；发布包工具 tools/v1351_release.py，见 docs/V1351_RELEASE.md。

V13.52 视觉对照已完成（仅候选）：out/v1352-motion 为穿廊袍摆和蓬岛铺地各 48 帧，out/v1352-detail 为近树、草地、蛇口、船夫各 48 帧。两轮均为原生 4K 画幅局部窗口、64 samples，288 帧全部汇集（sulab 178、Max 82、Studio 28），不可计入正片。两轮巡检分别见 out/v1352-motion/watch/done 和 out/v1352-detail-watch/done，勿重启。tools/v1352_finish.py、v1352_compare.py、v1352_titles.py、v1352_review.py 生成 out/v1352-review/index.html 和 V13.52-review.mp4（左 V13.51，右候选，10 段共 20 秒）。最后两段仅用旧片试调色。袍摆、铺地和标题建议采用，其他项待视觉确认；未启动正片重渲或发布。

V13.52 资产复核（候选）：tools/v1352_pass2.py 从 out/v1352-detail 冻结快照构建 out/v1352-assets，近树、海晏堂草床、蛇口、船夫各 48 帧。首轮船夫腰褶干扰腰带，--refit 独立 out/v1352-refit 重做 16/144–191。两批 collected、对应 -watch/done 已完成，合计 240 次局部出帧（sulab 147、Max 72、Studio 21），勿重启。tools/v1352_asset_review.py 选 assets 的 13、8、17 与 refit 的 16 共 192 帧，对照上一轮；out/v1352-assets-review/index.html、V13.52-assets.mp4、checks.json。近树仍有细直枝，船夫面手改善有限。尚未确认采用；不计入正式源帧。

V13.52 人物局部复核：tools/v1352_cast.py 首轮 out/v1352-cast，--final 选图 out/v1352-cast-final（柔化穿廊肩线、减弱船夫补光），分别为 13/150–197 和 16/144–191 两个原生 4K 窗口。两轮均 collected、对应 -watch/done，合计 sulab 117、Max 49、Studio 26，勿重复启动。tools/v1352_cast_grip.py --final 检查握篙顶点和篙轨迹，tools/v1352_cast_review.py 校验落脚与对位，输出 out/v1352-cast-review/V13.52-people.mp4 和 checks.json。左侧基线分别为 v1352-motion、v1352-refit；近树改动在独立快照，正片前须合并验证。船夫手形仍偏规整。仅候选，未做正片重渲。

V13.52 综合审片：tools/v1352_wide.py 合并穿廊人物和近树，采用 8/17 assets、16 cast-final、4 motion，取消局部窗口。out/v1352-wide 15 张全幅 4K 64 samples，--motion 独立 out/v1352-wide-motion 240 帧 720p 24 samples；三机合计 sulab 135、Max 84、Studio 36，两组 collected 和 -watch/done 已核实，不重启。92 原片源帧复用，深字改 (935,90) 避开移动木框，16 标题 (3210,1730)，沿用正式淡入淡出。tools/v1352_wide_review.py 输出 out/v1352-wide-review/index.html、V13.52-wide.mp4 和 V13.52-AB.mp4。综合视觉暂未通过：13/32 左侧 us-decal 白片，16/94 门上 props-plaque-field 空白，方壶图集不能直接套用。见 issue13.png、issue16.png 和 trace.py。未启动正片补渲。

V13.52 两处修订：tools/v1352_repairs.py 从 wide 冻结快照生成 out/v1352-repair，13 跳过丢失透明通道的 us-decal 四边形，16 按 refs/V138.md 门楼额，用 tools/v1332_plaque_assets.mjs out/v1352-gate --gate16 重建「鏡中閣」匾心及纹带并匹配 10 个原面。6 张 4K 后 --motion 复用同快照，out/v1352-repair-motion 13/20–67、16/74–121 各 48 帧。两轮均 collected 和 -watch/done，合计 sulab 46、Max 41、Studio 15，勿重启。tools/v1352_wide_review.py --repairs --stills 后用 --repairs 汇合其余四段至 out/v1352-repair-review；局部 V13.52-repairs.mp4 左上轮右修订，综合 V13.52-AB.mp4 左 V13.51 右修订。待视觉确认，未启动正片补渲。

V13.52 正片（2026-12-19 09:00 启动）：用户要求执行复核通过后的补渲、合成和验收。六段全幅复核通过，见 out/v1352-film/approval.json、out/v1352-repair-review/gate.jpg。Studio 的 org.yuanmingyuan.v1352.film 以 caffeinate 运行 tools/v1352_film.py run；日志 out/v1352-film.{log,err}，不要重复启动。独立 out/v1352-film-watch/tasks.json，sulab 每20秒、两 Mac 每60秒。tools/v83_queue.py --review out/v1352-film/plan.json 使用 production 校验，空闲 N 卡优先、四卡单进程。13、16 用 repair，8、17、4 用 wide；各 210 帧全幅 3840×2160、64 samples。队列 1050 已含 15 张已审静帧，实际新增 1035，progress.json 中 completed_updated_frames、synced_updated_frames 分别减 15；status.html 自动刷新。其余 1206 张复用，92 只改标题，16 右下标题。全部 collected 后自动停表并在 Studio 运行 tools/v1352_master.py，日志 assemble.log；tools/cycles-film.py 的 YMY_FILM_CUT=1352 路径直接复制 V13.51 双音轨，软件 x264 CRF16。以 finish.done、validation.json、source-vs-delivery.jpg 及 yuanmingyuan-v1352-4k.mp4 验收，未授权发布。smoke/ 仅两帧合成试验，非正片。恢复前核实三机旧 worker 全退、回传和本地帧并集，不覆盖运行目录。

V13.53（2026-12-19）仅四镜对照，未授权正片或发布。tools/v1353.py 默认 out/v1353-still（13/91/16/11 各三张 4K），--window 为 out/v1353-window 的 91 三张天空边界修正，替代首轮 91，不重复计入入选静帧。--motion 由以上选定快照校验后进入 out/v1353-motion，720p 24 samples，每镜 48 帧：13/70–117、91/6–53、16/144–191、11/126–173。各自独立 -watch/tasks.json、render.log、collected，sulab 每20秒、两 Mac 每60秒。11 静帧 sulab 首帧约540秒，M4 Max 175秒，动态 11 由 Max 优先，其余优先空闲 N 卡。勿覆盖目录或重复启动。三组汇集后 tools/v1353_review.py 生成 out/v1353-review/index.html、同步对照及 checks.json；原段取 V13.52 assembly-source-map，片尾复用来源按 V13.51 seed-reuse 追溯。11 本轮收口，不追加小样。

V13.54（2026-12-19）仅镜头16船夫。out/v1354-still 为未采用的首轮（上臂褶皱过重），tools/v1354.py --refined 在 out/v1354-refined 生成第94、154、185帧 4K 64 samples，tools/v1352_cast_grip.py --v1354 out/v1354-refined 检查两手顶点与竹篙的距离和轨迹。--motion 核对修订快照后在 out/v1354-motion 生成144–191共48帧 720p 32 samples。每批独立 -watch/tasks.json、render.log、collected，sulab 每20秒、两 Mac 每60秒，N卡优先。勿覆盖或重启。tools/v1354_review.py 输出 out/v1354-review/index.html，左 V13.53 右 V13.54。selected.json 记录13和91入选来源，11保留原片。未授权发布。

V13.55（2026-12-19）仅舟行16，tools/v1355_model.py 生成独立 boatman.blend，原模型/帧保留。out/v1355-still 为首轮，有颈侧接缝和低位拇指外伸，不采用。tools/v1355.py 使用 out/v1355-final（94/154/185，4K 64 samples），--motion 核对快照后进入 out/v1355-motion（144–191，720p 32 samples）。各批独立 -watch/tasks.json、render.log、collected，N 卡优先，sulab 20秒、两 Mac 60秒复查。勿覆盖或重复派算。tools/v1354_review.py --v1355 生成 out/v1355-review/index.html、boat-AB.mp4（左 V13.54 右 V13.55）、boat.mp4。Boatman-154.blend 仅为原点第154帧姿态展示，正式动态需从 code/16 的资产库和原 rig 生成。未修改正片或发布。

V13.55 正片（2026-12-19 20:48 启动）：用户已授权按 out/v1355-gate/decision.json 正式补渲、合成、验收。Studio 一次性 launchd org.yuanmingyuan.v1355.film（out/org.yuanmingyuan.v1355.film.plist）用 caffeinate -i python3 tools/v1355_film.py run，日志 out/v1355-film.{log,err}。独立 out/v1355-film-watch/tasks.json，sulab 每20秒、两 Mac 每60秒。out/v1355-film/plan.json 仅 13（v1353-still）和 91（v1353-window）各210帧，3840×2160 64 samples，四张空闲 N 卡优先、单卡单进程，两 Mac 分担。progress.json 的 completed_updated_frames 和 synced_updated_frames 各减6才是新增数，目标414；status.html 自动刷新。其余1836帧含16、11复用 V13.52。汇齐后自动 tools/v1352_master.py --v1355，日志 assemble.log，输出 yuanmingyuan-v1355-4k.mp4，核对2220帧、双音轨和章节，finish.done 只表示技术完成，需再看成片。未授权发布。不要重复启动，恢复前检查三机进程及唯一帧并集。

V13.56 仅人物审查，tools/v1356.py 首轮 out/v1356-still：穿廊 156/182/205、舟行 94/154/185，4K 64 samples。首轮背部横褶与下颌形变不采用。--motion 独立 out/v1356-motion：核对静帧快照后去掉横褶、收窄后颈修订范围，穿廊 156–203、舟行 144–191 各 48 帧，原生 4K 像素裁切，不能作为完整帧替换。各批独立 -watch/tasks.json、render.log、collected；sulab 20 秒、两 Mac 60 秒，空闲 N 卡优先。静帧首次队列目录预检记录 preflight.err，未派帧；修正后已汇齐。uv run --offline --no-project --with pillow --with numpy python tools/v1356_review.py 生成 out/v1356-review/index.html、同帧对照与检查记录。左 V13.55 源帧、右 V13.56。勿重复启动；未授权正片替换或发布。

V13.57 景观复审（2026-12-20）已完成。tools/v1357.py → out/v1357-still：13/18、32，8/60、120，11/126（唯一一次片尾整体试验，原机位 42mm）。tools/v1357_motion.py → out/v1357-motion：修订枝根，穿廊 12–59，原生 4K 右上 1344×1344，48 帧。各批独立 -watch/tasks.json，sulab 20 秒、两 Mac 60 秒，空闲 N 卡优先；均 collected、watch/done，勿重复启动。uv run --offline --no-project --with pillow --with numpy python tools/v1357_review.py 生成 out/v1357-review/index.html。穿廊枝根暗缝仍在，海晏堂全景变化有限，片尾远景发白；保留 V13.55，未进入正式补渲、发布或追加片尾试样。

V13.58 仅穿廊、舟行同机位审片。out/v1358-assets 放入 V13.56-motion 的 boatman.blend 和 refs/SOURCES.md 对应 skins.zip 后，用 out/studio-env/bin/python tools/v1358_cast.py out/v1358-assets 重建 UV 和材质。tools/v1358.py → out/v1358-still，tools/v1358_refit.py → out/v1358-refit，均为 13/18、32、55 和 16/94、154、185 六张 4K 64 samples。首轮树冠挡匾、手偏白；修订抬高分叉并校正肤色。两轮都检查 144–191 握篙。动态入口 python3 tools/v1358.py --motion 后接入选镜头号，核对修订快照后才裁切，独立 out/v1358-motion。各批有自己的 -watch/tasks.json、render.log、collected，sulab 20 秒、两台 Mac 60 秒，空闲 N 卡优先。禁止重复派发；审片用 uv run --offline --no-project --with pillow --with numpy python tools/v1358_review.py。动态裁切不可替换正片。

V13.58 三批均 collected、watch/done。--motion 13 16：13/12–59（1344×1792，树根下移，调整分叉及树冠），16/144–191（1152×1024），各 48 帧。out/v1358-review/index.html、13.mp4、16.mp4；左 V13.55 右试样，24fps 各 2 秒，已解码。匾额蓝底区域逐帧平均绝对通道差最大 0.444/255。树皮拉长、根土交界硬，船夫袖口和下摆仍僵，保留底稿，未通过正片替换。未追加片尾。

V13.59 仅同机位局部审片。python3 tools/v1359.py 以 V13.58-motion 快照为底，tools/v1359_detail.py 负责树干材质、土面、袖口、肘部和衣摆。握篙检查 144–191。out/v1359-motion 共 96 帧，13/12–59（1344×1792）和 16/144–191（1152×1024），64 samples。第一轮根部几何有接缝，不采用。首轮 collected 后 python3 tools/v1359_flare.py 单独运行 out/v1359-flare，仅重做穿廊 48 帧，以原扫描网格连续外扩。各批独立 -watch/tasks.json；sulab 20 秒、两 Mac 60 秒，空闲 N 卡优先。审片命令 uv run --offline --no-project --with pillow --with numpy python tools/v1359_review.py，左 V13.58-motion，右穿廊取 V13.59-flare、舟行取 V13.59-motion，输出 out/v1359-review。勿重复启动或将局部裁切混入正片。

V13.60 仅舟行船夫局部对照。tools/v1360.py 复制并校验 V13.59-motion 的 16 快照，tools/v1360_costume.py 处理发辫、斗笠、竹节、衣料、袖形与裤腿；原竹篙和手部运动不变。首轮 out/v1360-motion 斑驳与膝褶过强，不选用。python3 tools/v1360.py --final → out/v1360-final，降低染色对比和形变。两批均 16/144–191，1152×1024 原生局部、64 samples，独立 -watch/tasks.json、render.log、collected，sulab 20 秒、两 Mac 60 秒。uv run --offline --no-project --with pillow --with numpy python tools/v1360_review.py 导出 out/v1360-review/index.html、16.mp4、五张原尺寸对照和 validation.json。context.jpg 为新局部放回旧正片的构图参考，不是全帧重渲。穿廊沿用 V13.59-flare 候选。勿重复派发。

V13.62 正片（2026-12-20）：用户授权按 V13.61 六项复审仅补渲 13、16 各 0–209，420 张完整 3840×2160、64 samples，其他 1836 张复用 V13.55 源映射。首轮 out/v1362-film 因快照 film_v4.py 写死局部边界已停，三机旧进程已退出，所有裁切排除。正式目录 out/v1362-full，Studio 一次性 org.yuanmingyuan.v1362.full 运行 tools/v1362_film.py run，核验 v1359-flare 与 v1360-final 后只关闭边界。独立 out/v1362-full-watch/tasks.json，sulab 每20秒、两 Mac 每60秒。查看 out/v1362-full.{log,err} 与目录内 status.html、progress.json、render.log、render.err，勿重复启动。自动调用 tools/v1352_master.py --v1362，assemble.log、yuanmingyuan-v1362-4k.mp4、validation.json；finish.done 仅指技术完成，另需独立视觉复审。未授权发布。

V13.62 已完成，勿重复派发。09:06:54 汇集 420/420（sulab 265、Max 122、Studio 33）；out/v1362-full/match-{13,16}.json 为两镜各48张候选裁切与全幅同位置平均通道差，最大 0.4864、0.4414。finish.done、validation.json：2220 帧 24fps 92.5s，10 章、双音轨码流与 V13.55 相同。tools/v1362_review.py 独立解码成片，out/v1362-review/index.html、ready 与各210帧上下对照（上 V13.55 下 V13.62）。已查看全片抽帧、切换与淡出、两镜同帧局部，替换通过，远处人物、船夫前臂与片尾沙盘感仍有局限；未发布。

V14.0 电影感静帧（2026-12-22）：仅六张 4K 128 samples 样张，待用户视觉选择，未授权动态、正片或发布。机位、太阳方位、天空、雾和景深在 tools/v140_cine.py，5/100 落日、101 暮色，13/150 斜阳、151 逆光，16/154 金雾、155 青灰雾（帧号只区分光线，不是连续动画）。tools/v140_still.py prepare 三机各自从 v1362-full 的 13、16 和 v1332-motion 的 5 建 out/v140-still 独立快照，哈希一致；run 在 Studio 单一调度，20/60 秒巡检。08:18:42 collected，sulab 4、Max 1、Studio 1，watch/done，勿重启。sulab 的 out/v140 为试机位用的转存场景与低清预览，不计入样张。tools/v140_review.py 生成 out/v140-review/index.html（2.39:1，加轻微光晕与颗粒，原帧不改），左为 V13.62。待修：暮色亭内灯光偏绿偏红，舟行金雾对比偏软。

V14.0 动态样片（2026-12-22）：用户授权三个首选（方壶落日、穿廊斜阳、舟行青灰雾）各 5 秒 1080p，帧 90–209 各 120 帧、192 samples。tools/v140_motion.py 管运镜、水面、雾、枝叶、船体平移和 180° 相机运动模糊（人物、枝叶是逐帧网格变形，自身无拖影）；tools/v140_clip.py 建 out/v140-motion 独立快照并由 Studio 调度，三机哈希一致，脚本在 out/v140-motion-src。360/360 collected、watch/done，勿重启：sulab 290、Max 48、Studio 22。本轮 plan 放宽为 sulab 4 worker、每个预留 22 GiB，内存守卫使第四卡稍晚加入。方壶每帧约 50 秒，关闭运动模糊也不变，耗时疑在场景同步。合成在 Studio：tools/v140_film.py，2.39:1、24 fps、轻光晕与颗粒，两个水景裁切窗下移以留住倒影；out/v140-motion-film/v140-motion-1080p.mp4 共 360 帧 15 秒，解码通过，无重复帧，整幅亮度逐帧跳动不超过 0.062/255。舟行船尾水面的深色小三角见下条。无音轨；未授权整片重渲、提交或发布。

V14.0 舟行修正（2026-12-22）：小三角是尾橹橹板的外端，源模型 src/props/close.js 的橹板倾角符号写反，外端翘出水面；水线泡沫轮廓 fuhai_boatline.json 的前两点也取自该角。tools/v140_motion.py 的 sink_blade 把橹板转到顺着橹柄并没入水中，tools/v140_clip.py boat-prepare 在快照里去掉那两点；源模型未改。out/v140-boat 三机重渲 120 帧，collected、watch/done，勿重启。Studio 合成到 out/v140-motion-film-v2（穿廊、方壶沿用原帧），360 帧解码通过，抽查 12 帧无三角；旧版 out/v140-motion-film 保留。

V14.0 大水法小样（2026-12-22）：PR #2（万同学，tools/film9）已 rebase 合并为 6511eb5。sulab 的 out/film9-main/repo 重建，57 项输入哈希一致，用 Blender 5.2.5、OptiX、四卡渲 408 帧（正面 228、铜鹿 96、石雕 84），1280×720、24 samples，每帧约 4 秒。Studio 汇集并逐帧核对 SHA 后合成 out/film9-sample/dashuifa-720p.mp4（228 帧、9.5 秒，无声）。仅供看动态，非正片。sulab 新增 toolchain/blender 固定入口（5.2.5）；旧 4.5.x 保留。

V14.0 工具与分镜（2026-12-22）：两台 Mac 的项目目录装入官方 Blender 5.2.5（SHA、签名通过，Metal 试渲通过），入口与 sulab 相同，均为 toolchain/blender/blender；macOS 入口是启动脚本，目录软链接会让 Blender 找不到自带 Python。两台 Mac 未见其他独立 Blender，无需替换或删除。用户认可 15 秒样片与大水法小样的方向，分镜初稿 docs/V140_STORYBOARD.md（24 镜、132.5 秒）待审定。

V14.0 试镜（2026-12-22）：用户授权 18 张 1080p 静帧（192 samples），分镜 docs/V140_STORYBOARD.md 中尚无样片的镜头各一张。tools/v140_dump.py 从各镜冻结代码的副本转存自带贴图的 .blend（out/v140-test/scenes；蓬岛 4 改用 v1351-snake 代码并换上第 8、11、13 镜的树木资产），tools/v140_test.py 定机位、灯光与雪、芦苇、归鸟、灯火、搁笔等艺术处理，旧快照未改。tools/v140_test_queue.py 在 Studio 调度，代码与场景三机哈希一致；11:01:33 collected，18/18、无失败，M4 Max 12、Studio 6、sulab 0，勿重启。sulab 只承担转存和第一轮低清预览：10:20 起四卡被他人 vLLM 占满，调度器每 20 秒复查，全程无空闲卡。M4 Max 每张 27–66 秒，Studio 61–127 秒（均含载入）。对照页在 Studio 由 tools/v140_test_page.py 生成：out/v140-test-review/index.html。待修见 tools/v140_test_notes.json；未授权动态预演、整片渲染、提交或发布。

V14.0 遗址补模（2026-12-22）：tools/v140_ruin_carve.py 用 PR #2 的 tools/ruins90 轮廓雕出 16 件遗址石件（CPU 约 4 秒），缩放与平移同 tools/film9/restoration.py，因此与完整门面同机位叠化可对齐；tools/v140_ruin.py 读 90.blend，删去旧线脚、悬空花饰、木纹断柱、圆石和花坛黑条，补基座条石、倒地残雕、散石和枯草，石色着色器取自 tools/film9/finish9.py 并压掉黄褐，另存 out/v140-test/scenes/90-ruin.blend（在 M4 Max），原场景未改。残块位置、枯草、薄雪为示意，不是现状测绘。第 1、2、3、24 镜 1080p 192 samples 在 out/v140-ruin/s1。待修：侧翼石侧面的横向拉丝纹、背后枯树枝干偏粗。

V14.0 动态预演（2026-12-22）：用户授权八镜（6、15、16、18、20、21、22、23）低清动态，960×540、24 samples，共 1104 帧。tools/v140_previs.py 管运镜、点灯、移焦、浮尘、归鸟和行走（复用 v1333_motion，先还原静止姿态），tools/v140_previs_queue.py 在 Studio 调度，out/v140-previs 三机代码一致；12:18:08 collected，M4 Max 596、Studio 508、sulab 0（四卡全程被他人 vLLM 占用，每 20 秒复查），用时 60 分钟，勿重启。tools/v140_previs_film.py 在 Studio 合成 out/v140-previs-film/v140-previs-960.mp4：960×402、24 fps、46 秒，解码通过，无缺帧或重复帧，亮度二阶跳动最大 0.37/255。预演无运动模糊、无声；第 22 镜船夫为静止姿态。未授权整片渲染、提交或发布。

V14.0 完整低清预演（2026-12-22）：out/v140-full，21 镜 2928 帧（960×540、24 samples），其中第 6、15、16、18、23 镜 696 帧复用 out/v140-previs，新渲 2232 帧；14:06:15 collected，M4 Max 888、Studio 386、sulab 958，用时 61 分钟，勿重启。sulab 当日重启两次并新增第五张 4090 D，起初断线、烤机测试中，文件同步核对后 13:38 加入；同步脚本漏建目录，耽搁约半小时。第 21 镜近柱偏红，另在 out/v140-fix21 用 sulab 补渲 120 帧（未覆盖原帧）。第 7–9 镜取 out/film9-sample/seq。tools/v140_full_film.py 在 Studio 合成 out/v140-full-film/v140-full-previs.mp4：960×402、24 fps、3156 帧、131.5 秒，解码通过、无重复帧，带临时合成环境声。
行人：tools/v140_robe.py 生成连续袍身并跑 Blender 布料解算，缓存 out/v140-robe/v3（步态帧 146–345，两人各一份）；头、鞋、裤沿用 v1333，源资产未改。船夫由转存网格反推静止姿态后逐帧摆放（v140_previs.poler）。预演无运动模糊。整片渲染、提交、发布未授权。

V14.0 1080p 定剪（2026-12-22）：用户通过整片节奏和廊下两人，授权修好第 2 镜石纹、枯树后渲染 1080p 整片；未授权提交、推送、发布和 4K。遗址石件侧壁原把正面轮廓直接向后拉伸，锯齿成了横向拉丝，v140_ruin_carve.resurface 按深度抹平并补起伏，正面不动；v140_ruin.bare_trees 收细枝干并加细梢。新场景另存 90-ruin2.blend（9716a3b3…，三机一致），90-ruin.blend 保留。
out/v140-1080：21 镜 2928 帧，1920×1080、128 samples，V140_BLUR=1 给机位、船和人物加 180° 运动模糊（布料、枝叶、水滴、飞鸟为逐帧网格，无拖影）。plan.json 定宽、采样和模糊，code/ 冻结并核对三机哈希，日志 queue.log，14:33 启动，sulab 14:34 加入；collected 后勿重启。第 7–9 镜 252 帧由 sulab 的 out/film9-main/run9-1080.py 渲染，按镜头分目录汇总到 out/v140-1080/film9-shots/07、08、09（同级 film9/ 是首次混放的副本，第 240–263 帧互相覆盖，不用）；第 9 镜改取第 240–335 帧，补足 4 秒，第 3 镜末尾叠化随之对齐第 240 帧，整片 132.5 秒。
18:18:04 collected，2928/2928、无失败，用时 225 分钟：sulab 2452、M4 Max 359、Studio 117。sulab 1 号卡 15:50 起被 vLLM 服务占用，调度让出后用其余四卡。tools/v140_full_film.py 在 Studio 合成 out/v140-1080-film/v140-1080p.mp4（9b83483c…）：1920×804、24 fps、3180 帧、132.5 秒，解码通过、无重复帧。帧间变化偏大的第 16 镜（移焦）、第 21 镜（逐盏点灯）、第 7 和 12 镜（水花）已核对，无闪帧；第 3→9 镜叠化对位正常。制作方抽帧看过，待用户审看。遗留：环境声为临时合成；第 11 镜兽首石像身躯粗糙；第 11、12 镜水滴无拖影，近看呈白色圆点。4K、提交、发布未授权。

V14.0 三镜修正短样（2026-12-22）：用户授权先修第 11 镜石像、第 11 和 12 镜水滴并出 1080p 短样，一并处理第 21 镜开场过暗；sulab 被占用，按用户要求只用 M4 Max 与 Studio。第 11 镜原来用的是十二生肖坐像的远景级网格，tools/v140_haiyan.py 用逐点对应求出摆放（误差 0.06 mm），换成 generated/ 里同源的近景级网格（打包为 out/v140-fix11/zodiac.npz），造型未改。水柱、水滴、溅珠、浮沫重做：按重力弧线运动，速度写入 velocity 属性取运动模糊，去掉自发光；落点加同心细浪。原水滴在蛇首处用了另一条弧线，悬在水柱外，现已贴合。两镜各补一盏暖色逆光，属艺术处理。第 21 镜最远一对灯开场已亮，曝光先多给 1.1 档，2.9 秒内收回，因此只重渲前 72 帧。
out/v140-fix-short：第 11 镜 120 帧、第 12 镜 96 帧、第 21 镜 72 帧，1920×1080、128 samples，两机代码哈希一致，19:08 启动，日志 queue.log；v140_previs_queue.py 的 plan.json 新增 frames、hosts 两项。
实录环境声：用户从 34 条候选中选定 15 条 CC0 实录（来源见 docs/V140_SOUND.md），tools/v140_mix.py 在 Studio 混音，−23 LUFS；试听版 out/v140-sound-mix/v140-1080p-sound.mp4 只换音轨，画面仍为 1080p 定剪原片。用户决定按制作方凭频谱和电平选定的取段与混音为准（制作方未能听音）。

三镜修正短样 2026-12-22 20:33 全部汇集：288/288 帧，零失败，85.4 分钟（M4 Max 204、Studio 84），`out/v140-fix-short` 已 `collected`，勿重启。tools/v140_short.py 在 Studio 合成第 11、12、21 镜（第 21 镜第 72–119 帧沿用 `out/v140-1080`），配实录混音对应段落，成品在 `out/v140-fix-short/final`；解码通过、无重复帧，第 21 镜第 71/72 帧接缝逐帧差与前后一致。用户已认可。

1080p 定剪第二版（2026-12-22，Studio 合成）：换入第 11、12、21 镜修正帧，配 `out/v140-sound-mix/mix.wav` 实录混音，成片 `out/v140-1080-film-2/v140-1080p.mp4`（SHA-256 072bc6a894d7…），3180 帧、132.5 秒、1920×804、24 fps，−23.1 LUFS、峰值 −2.2 dBFS，解码通过。与第一版逐帧比对，只有第 1212–1427、2508–2627 帧（即上述三镜）不同。第一版保留。待用户审看；4K、提交、发布未授权。

V14.0 4K 测速（2026-12-22）：out/v140-4k-test，只用两台 Mac，3840 宽、128 samples、带运动模糊，每项两帧取第二帧。V140_CROP=1 只渲 2.39:1 成片窗口（上下各留 3%）：M4 Max 第 5 镜 75 秒、11 镜 76 秒、23 镜 91 秒、17 镜 142 秒、20 镜 164 秒（全幅 181 秒）；Studio 第 21 镜 177 秒、12 镜 279 秒、24 镜 307 秒、20 镜 485 秒。约为 1080p 的 3.1 倍。裁切与全幅在成片范围内平均差 0.04/255；64 samples 省约 45%，但相邻帧差增约 13%，暂不用。推算 24 镜共 3180 帧：两台 Mac 约 64 小时，加 sulab 五卡约 10 小时（sulab 未实测）。第 20 镜亭檐下有斑驳绿块，4K 下明显，渲 4K 前需逐镜查静帧。

V14.0 发布（2026-12-22）：用户授权发布。发布第二版 1080p，画面与声音文件未改，仅改名；tools/v140_release.py 生成发布件，标签 cycles-v140。

V14.1 观众反馈修正（2026-12-22，仅静帧与 960 宽低清动态，未整片、未发布）：两台 Mac 分工，sulab 满载未用。代码快照 `out/v141/code`；素材 `out/v141/{robe,rower.npz,figure.blend,zodiac.npz,tex}`；动态 `out/v141/previs`（Studio，第 4、22 镜）、`previs2`（M4 Max，第 5、10、11、13、19、21 镜），汇集 `out/v141/all`，Studio 合成 `out/v141/samples/v141-samples.mp4`。
- 步态 `v140_gait.py`、布鞋脚步声：脚步时刻取自步态触地时刻，长廊段峰值约降 9 dB；整轨 −23.0 LUFS、−2.0 dBFS。只凭电平和频谱判断。
- 船 `v140_rower.py`：斗笠艄公、竹篙、乌篷换成园中当差人推桨、小布棚。臂长固定，手由桨定、肘由骨长反求。船型依“小棚子船”名目推演，衣着、立姿推桨、棚式均为**示意、待核**。
- 海晏堂 `v140_stone.py`：撤去 1–2 米大小的噪波斑，换 Poly Haven CC0 实拍贴图 beige_wall_001、plaster_grey_04。时间由“巳时”改“正午”，日光改南偏西 36°：十二首同喷只见于正午的说法（港城大展览页、澎湃新闻文章，均非一手档案）。
- 其他：第 13 镜午后灯笼熄灭；第 15 镜远山由雪峰改低缓灰绿；第 20、21 镜灯火约 1.6 秒渐亮；第 22 镜删去悬空匾额、船灯移到棚前；第 23 镜院灯降到约三成。
- 噪点：渲染一直开着降噪；V14.0 合成另加了 2 像素胶片颗粒，平坦区标准差由 0.5 升到约 1.3–1.8（8 位灰阶）。已改为单像素、强度约五分之一。
- 大水法 `v141_dashuifa.py`（第 7–9 镜，读万同学的 Morning-Cut.blend，不改原件）：依 refs/ref9.png 铜版画补鹿角八柱、狮首、七层分股水舌，撤最上三级台阶；八个角尖与模型样条一一对应。水柱高度、狮首样式（借 `src/props/lion.js`，由 `v141_lion.mjs` 导出）为推演；龛内补光为艺术处理。鹿座短喷铜版画中也有，保留。
- 第 16 镜：笔改搁在山形笔搁上（样式示意），只有日影移动。原片的笔本来不动，因悬空摆成书写姿势而像无人运笔。
- 第 20 镜檐下闪动：灯光下暗部采样噪声逐帧变化所致。`v140_full_film.steady` 对岸线以上按前后 6 帧加权平均（机位不动），V14.0 原帧上檐下局部闪动 3.29→0.11、红柱 4.64→0.13，水面不变。固定随机种子只降到约一半，已弃用。
- 未做：海晏堂全景（第 10 镜）换新兽首；第 7 镜近景水束仍偏带状；诗卷仍是字库字形。
- V14.1 低清小样（960×402，1620 帧，67.5 秒，十三镜：4 5 7 8 9 10 11 13 16 19 20 21 22）已在 Studio 合成：`out/v141/samples/v141-samples.mp4`，解码与帧数通过，待用户审看听。第 20 镜 0–55 帧由 Studio、56–143 帧由 M4 Max 渲染，分界处无跳变；檐下闪动较 V14.0 原帧 3.37→0.47、红柱 4.75→0.59（同口径缩至 960 宽，含后加颗粒与压缩）。`out/v141` 两机队列均已结束，勿重启。
- 第 8、9 镜再改（经用户同意）：鹿角飞沫 9000→6000 颗；角尖靠内几股外倾约十度，撤去会从狮首前穿过的水珠，龛内补光 80→110 W，使狮首和水帘可辨。铜版画水柱近乎直上，此倾角为艺术处理。新帧 `out/v141/previs3`（M4 Max），新小样 `out/v141/samples2/v141-samples.mp4`（Studio），旧版保留。第 7 镜未随之重渲，出整片时会一并更新。
- V14.1 1080p 整片（2026-12-23 01:37 启动，用户授权渲染与合成，未授权提交、推送、发布）：`out/v141-1080`，十七镜 2148 帧（4 5 7–16 19–23），1920 宽、128 samples、运动模糊开；其余七镜（1 2 3 6 17 18 24）沿用 `out/v140-1080/frames` 1032 帧，合计 3180 帧。`tools/v140_previs_queue.py` 在 Studio 单一调度（大水法三镜走 `v141_dashuifa.py --queue`，帧号沿用 film9 时间线），代码与素材三机哈希核对，日志 `queue.log`；sulab 每 20 秒复查，只用空闲卡。第 14 镜灯笼特写原也亮着，与第 13 镜矛盾，改为未点灯、仅天光透纱。`collected` 后在 Studio 合成到 `out/v141-1080-film`，勿重启。

2026-12-23 07:13 用户告知 sulab 各卡在跑任务，要求暂停每 20 秒的空闲卡查询，需要时再通知。调度器停下，两台 Mac 渲完当前帧后，以 `hosts: ["max", "studio"]` 续跑（原清单存为 `plan-3hosts.json`），续跑时 815/2148 帧；sulab 此前未出过帧。

2026-12-23 11:07 用户同意 sulab 用 1 张空闲卡：调度器新增 `cards` 上限，放在 `out/v141-1080/sched/`（冻结的 `code/` 未改），`cards: 1` 续跑，续跑时 1564/2148 帧；51 个代码与素材文件 Studio、sulab 逐一核对一致，首个进程在 3 号卡渲第 12 镜。

V14.1 1080p 整片完成（2026-12-23 12:15 帧齐，12:19 合成）：接入 sulab 后 584 帧用 68.1 分钟，sulab 3 号卡 290、M4 Max 187、Studio 107。成片 `out/v141-1080-film/v141-1080p.mp4`，1920×804、24 fps、3180 帧、132.5 秒，SHA-256 `efd590b056517731e894b4e47794b16855b91630fb5f391d6f272a8d8b990b17`；完整解码无报错，各镜重复帧 0，响度 -23.1 LUFS，真峰值 -2.2 dBFS。第 21 镜末尾 freezedetect（-70 dB）报近似静止，核对为画面暗、运动慢，帧差非零。以上为技术校验与抽帧目视，视觉和听感待用户审定。
- V14.1 成片复查：第 20 镜岸线以上 8 像素小块闪动均值 0.303→0.035，主亭一带 0.372→0.061（V14.0→V14.1，同口径含压缩）。第 8 镜（37.5–40.5 秒）1080p 下可见低清小样看不出的瑕疵：鹿角旁有发丝状弯曲细线，角尖水柱下端平截、似冰柱，飞沫大小过匀；原因未查，待用户决定是否单独补渲该镜 72 帧。
- 第 8 镜水再修（用户同意先出静帧）：发丝线是水柱断处仍留 0.4 毫米细管，冰柱感是角尖处水柱过粗且平底，已改为断处归零、角尖收细（`jets`）；水珠改为成团甩出、大小按对数正态、短拖影、掺 42% 全透（`drops`、`sheer`）。只对第 8 镜生效，第 7、9 镜沿用原算法。静帧 197、228、257（M4 Max，1920 宽、128 samples，每帧约 24 秒）在 Studio `out/v141/deer8/stills`，新旧对比 `out/v141/deer8/compare-0228.jpg`；动态未验，72 帧未补渲，待用户看静帧。
- 观众反馈（2026-12-23，用户转来）：第 16 镜毛笔放大后不像毛笔；第 13、21 镜两人衣帽颜色是否有别。毛笔已重做（`tools/v140_test.py` 的 `brush`）：竹管带节、牛角笔斗与笔顶、丝绳挂圈、五千余根笔毫，横陈于镜头前露出笔头侧面，尺寸与样式为示意。静帧 20、65、112（Studio，128 samples）在 `out/v141/brush/stills`，对比图 `out/v141/brush/compare-0112.jpg`；120 帧未补渲，待用户看静帧。衣帽：袍色现为深青蓝、深褐两种，帽同为黑色瓜皮帽，未带官阶标识，身份与服色仍待核，未改。
- 第 8 镜 72 帧补渲完成（M4 Max，`out/v141/deer8/full/08`，两机哈希一致），Studio 合成 `out/v141-1080-film-2/v141-1080p.mp4`：3180 帧、132.5 秒，解码无报错，SHA-256 `1f53a4da815359854ac6993733d8e91113cd1c033ee0e497b33bbccab979f1cb`；第 1–6 镜与前一版逐帧一致。连续帧核对水珠分布平稳、无整体闪跳；听感与动态观感待用户审定。
- 第 4 镜船头穿石阶（用户在 23 秒处发现）：换船工时整船前移 3.43 米所致，自第 0 帧起即相交，抽帧检查漏看。改为以船工为轴右转 45 度、沿岸驶向湖面（`tools/v140_previs.py` 的 `TURN`、`AWAY`），用网格求交核对第 0、56、112、167 帧均无相交。转向后露出源船体船头漏缝、船尾敞口，按船体断面加衬板封口（`tools/v140_rower.py` 的 `lining`，样式示意，只用于第 4 镜）。静帧 0、84、167（M4 Max，128 samples，每帧约 39 秒）在 Studio `out/v141/bow/final`，对比图 `out/v141/bow/compare.jpg`；168 帧未补渲，待用户看静帧。
- 2026-12-23 13:31 用户授权补渲第 4 镜 168 帧、第 16 镜 120 帧并合成新整片：`out/v141-fix3`，M4 Max 与 Studio 分担，不用 sulab；49 个代码与素材文件两机哈希一致，`collected` 后合成到 `out/v141-1080-film-3`，前两版保留。
- 第 4、16 镜 288 帧补渲完成（2026-12-23 15:17，105.4 分钟，M4 Max 161 帧、Studio 127 帧），Studio 合成第三版 `out/v141-1080-film-3/v141-1080p.mp4`：3180 帧、132.5 秒，解码无报错，-23.1 LUFS，真峰值 -2.2 dBFS，SHA-256 `f9a399f99955681920add85096527a3e6d2a679585ae4245c2482161b5a18810`；其余 22 镜分镜文件与第二版逐字节一致。第 4 镜每 7 帧目视，另在第 0、56、112、167 帧用网格核对：船与石阶不相交，船工与船篷、桨与船体不相交；右鞋底略嵌入船板，被船帮遮住。背景彩船是岸边固定泊船，与石阶横向隔约 2 米。动态观感与听感待用户审定。`out/v141-fix3` 已 `collected`，勿重启。
- 第 18 镜脊兽（2026-12-23，用户转来同学意见：走兽数量、次序有规制）：此镜为方壶胜境中亭，原为仙人加三只，数目写死、无依据；垂兽与走兽脱节，下檐无兽。依据分歧：四十景图此亭每脊约画三只（图小，待核）；故宫博物院郑连章《仙人走兽与大吻》载东西六宫五只、坤宁宫七只，次序引《大清会典》龙、凤、狮子、天马、海马……；网上转载的营造资料有“柱高二尺一兽取单数”，按现柱高得七只，但柱高本身是推定。用户定为**五只，折中推演，待核**。新模块 `tools/v141_fanghu.py`（素材由 `tools/v141_beasts.mjs` 导出，`src/arch-cn/beasts.js` 只加了导出函数）：两层檐八条戗脊重做，仙人、五兽、垂兽等距相连；宝顶依四十景图由葫芦改圆珠，比例示意；归鸟换为有躯干、翼指的造型，航线不变；另把上檐翼角四处顶出瓦面的彩画木构件压回屋面下。只作用于第 18 镜。静帧 12、48、90（M4 Max，1920 宽、128 samples，每帧约 32 秒）在 Studio `out/v141/beast/stills/18`，对比图 `out/v141/beast/compare-0048.jpg`；动态未验，96 帧未补渲，待用户与同学看。第 17、20 镜仍是旧亭，远景可辨葫芦宝顶，与第 18 镜不一致。
- 方壶三亭统一（2026-12-23，用户通过第 18 镜静帧，要求第 17、20 镜三亭一并改）：`tools/v141_fanghu.py` 改为按亭参数通用，`v140_previs.py` 在第 17、18、20 镜启用；两侧亭也取五只，尺寸按 0.85 缩小，数量与形制同为推演、**待核**（四十景图右侧亭屋顶画法与现模型的四角攒尖不同，未改）。仔角梁原偏在脊线一侧并露出瓦面，形成青绿条：靠内几段压到瓦面下，靠外几段改琉璃色，梁头保留彩画。静帧第 17 镜 84、第 20 镜 108（M4 Max，1920 宽、128 samples，44、50 秒）在 Studio `out/v141/beast/stills`，对比图 `compare-17-0084.jpg`、`compare-20-0108.jpg`。第 18 镜第 48 帧复渲与通过的静帧平均差 0.05/255。408 帧未补渲、未授权，待用户看静帧。
- 2026-12-23 17:24 用户授权补渲第 17 镜 168 帧、第 18 镜 96 帧、第 20 镜 144 帧并合成第四版整片：`out/v141-fix4`，M4 Max 与 Studio 分担，不用 sulab；代码、脊兽素材与场景 54 个文件两机哈希一致，首帧与旧帧比对，变动只在三亭屋顶及倒影。`collected` 后合成到 `out/v141-1080-film-4`，前三版保留。
- 第 17、18、20 镜 408 帧补渲完成（2026-12-23 21:32，248.1 分钟，M4 Max 298 帧、Studio 110 帧，无失败帧），Studio 合成第四版 `out/v141-1080-film-4/v141-1080p.mp4`：3180 帧、132.5 秒，解码无报错，各镜重复帧 0，-23.1 LUFS，真峰值 -2.2 dBFS，SHA-256 `696c0730c04fd5588b42e7424d508b5de9a38cb2877c0e33960a08c3604a27fd`；其余 21 镜分镜文件与第三版逐字节一致。屋顶区域逐帧比较，帧间跳动量比旧帧高约 4%–6%（推测来自新增的细小脊兽轮廓），无单帧突跳；三镜各取中段连续 6 帧放大，脊兽数量与轮廓稳定。动态观感与听感待用户审定。`out/v141-fix4` 已 `collected`，勿重启。
- V14.1 发布（2026-12-23）：用户授权提交、推送、发布。发布第四版 1080p，画面与声音文件未改，仅改名；`tools/v140_release.py` 改为按版本号取片，响度与峰值改为实测，生成发布件 `out/v141-release`，标签 `cycles-v141`。4K 未授权。

V14.2 观众反馈修正（2026-12-23，PR #4 已合并到 main；本轮只出静帧和低清动态，未授权整片补渲、合成、发布）：
- 船头缆绳（第 19、22 镜）：小船源模型自带一段绕缆桩后垂入水中的缆绳，行船时像下了锚。`v140_rower.strip_boat` 拆去这段，`stowed` 补一截松绳，由缆桩落到甲板、接上原有绳盘。第 4、5 镜同一条船，原画面看不到该绳，不重渲。
- 两人的脚（第 13、21 镜）：原鞋为椭球、裤腿细直，背后看像蹄子和木棍；蹬地时整只脚硬翻。换成布靴（`v140_robe.boot`：靴筒、收细的脚踝、白色厚底，脚尖外撇约 11 度），步态加前掌弯折（`v140_gait.sole`），着地脚跟、蹬地前掌不滑（约 1 毫米内）。袍摆布料按新步态和新碰撞体重算到 `out/v142/robe`，隔帧查 100 帧靴筒未穿出袍面。脚跟着地时刻未变，脚步声不用改。靴式为示意，**待核**。
- 1080p 静帧：第 13 镜 84、第 21 镜 60（M4 Max），第 19、22 镜 60（Studio），在 Studio `out/v142/stills`，新旧对比 `out/v142/compare.jpg`。低清动态 `out/v142-previs`（第 13、21 镜，1280 宽、48 samples，288 帧）。
- 低清动态完成（23:40，22 分钟，M4 Max 199 帧、Studio 89 帧）：Studio 合成 `out/v142/v142-walk.mp4`（36 秒，每镜常速、半速各一遍，下附脚部放大），解码通过、无重复帧；`out/v142-previs` 已 `collected`，勿重启。待用户审看。
- 2026-12-23 深夜用户授权补渲第 13、19、21、22 镜共 576 帧并合成 V14.2 整片：`out/v142-1080`，M4 Max 与 Studio 分担，不用 sulab；代码、布料、场景 56 个文件两机哈希一致。`collected` 后合成到 `out/v142-1080-film`，其余 20 镜沿用 V14.1 源帧，混音不变。
- 2026-12-24 00:07 用户要求用 sulab 空闲卡：代码、布料、场景已同步且哈希一致，0–3 号卡显示空闲，但 CUDA `cuInit` 报 Driver not initialized、`nvidia-smi` 挂在驱动锁上，4 号卡利用率读为 `[N/A]`，判断为驱动卡死，须管理员处理；各进程启动即退，未出帧。00:18 撤下 sulab，两台 Mac 续跑（58/576），未丢帧。调度器改为读不到数值的卡按占用处理（`out/v142-1080/sched`，冻结 `code/` 未改）。
- 2026-12-24 03:10 四镜 576 帧汇齐（两台 Mac 渲染，sulab 未出帧），`out/v142-1080` 已 `collected`，勿重启。03:13 在 Studio 合成 `out/v142-1080-film/v142-1080p.mp4`：1920×804、24 fps、3180 帧、132.5 秒、89,852,895 字节，SHA-256 `562c165c933d6e9964a9888756a9f975aa763a1f93f2a36128324781afce75ca`；解码无报错，重渲四镜无重复帧，-23.1 LUFS、峰值 -2.2 dBFS；只有第 13、19、21、22 镜与 V14.1 不同，其余 20 镜逐字节一致。混音沿用 V14.1。四镜抽帧看过：脚能分出鞋帮、白底和抬跟，船头不再有缆绳入水。连续动态和声音待用户过目，未提交、未发布。
- V14.2 发布（2026-12-24）：用户授权提交、推送、发布。画面与声音文件未改，仅改名；`tools/v140_release.py` 加入 V14.2，生成发布件 `out/v142-release`，标签 `cycles-v142`。4K 未授权。

V15 写实试验（2026-12-23，分支 `feat/v150-realism`，用户同意下载素材并用 M4 Max 各出一张静帧；未授权动态、整片、提交、推送、发布）：
- 起因：同学说“还是像看动画片，不够真实”。先改第 10 镜（帧 72）、第 13 镜（帧 84），只动天空、材质、植被；机位、日光方向、建筑几何、人物、水柱不变。
- `tools/v150_fetch.py` 取 Poly Haven CC0 素材 79 件、616 MB，MD5 全部核对，清单 `out/v150/manifest.json`；`tools/v150_real.py` 套在 V14.2 冻结代码的副本上，原 `out/v142-1080/code` 未改。
- 第 10 镜：实拍云天（为取云多转 38 度，与日光方位不完全对应）；石面加雨痕、积尘、磨圆棱角；屋面用凹凸补瓦垄；池心 17 块白石换扫描石；左侧两株树原位换扫描树。
- 第 13 镜：砖地、灰墙、朱漆柱凳换实拍质感，左侧草地种扫描草约 1.2 万丛，24 株灌木换小叶种；日光加强到 1.6 倍。左侧大树原本就是扫描类素材，未换。
- 树种为外来类比素材，磨损与雨痕程度为艺术处理，均**待核**。
- 坑：园林构件的物体坐标是横放的（y 朝上），程序纹理与取点须用世界坐标，否则雨痕横走、树石落到地下。
- 静帧（1920 宽、128 samples，41、47 秒）在 Studio 与本机 `out/v150/stills`，对比图 `compare.jpg`，无标注盲测图 `blind.jpg`（1A、2B 为新版）。动态未验：草、树静止不动，远处细纹是否闪烁未知。
- 第 10 镜水柱重做（2026-12-23，用户同意，M4 Max）：全景原用最早的光滑水管，改接第 11 镜的 `v140_haiyan.water`，加 `wide` 选项（只第 10 镜用）：下游断成水团、拖影减半、落水水花加大；石像与兽首同时换成第 11 镜精模，水口才对得上。17 块山石中 11 块向墙根退、略缩小，让开水柱；左侧树加轻风。断续程度与水花大小为艺术处理。
- 3 秒低清动态：第 36–107 帧，1280 宽、48 samples，每帧约 9 秒；Studio 合成 `out/v150/clip/new.mp4` 与上下对照 `clip/old-new.mp4`（各 72 帧，解码通过，无重复帧）。
- 闪烁（第 70–74 帧，相邻三帧二阶差均值，8 位灰阶，含运镜位移；正片规格 1920/128 缩至 1280）：石墙 1.23→2.09、瓦面 0.89→1.99、窗 1.77→2.36、天空 0.29→0.45、左树 2.73→4.82；无单帧突跳。增量来自新增纹理随运镜移动和采样噪声，二者未分开；瓦面增幅最大，推广前宜减弱瓦垄凹凸。水、溅珠所在区域变化大属正常。低清与正片规格不能直接互比。
- 正片规格每帧约 37 秒，全镜 144 帧约 1.5 小时。动态观感待用户审看；整镜 1080p 未授权。
- 第 10 镜整镜 1080p（2026-12-24，用户同意，只用 M4 Max）：`out/v150-10`，144 帧、1920×1080、128 samples，代码冻结在 M4 Max 的 `out/v150-10/code`；两进程交错分帧，11:50 前后启动，13:10 `collected`，渲染进程已退出，勿重启。
- 瓦面先减弱再渲：只调淡瓦垄几乎无效，主因是屋面釉色所叠灰泥贴图与瓦垄细线小于一个像素（Cycles 不随距离缩小贴图）。屋面改用缩小贴图 `coarse()`，逐块随机改成片深浅，瓦垄明暗 .42→.10、凹凸 .045→.012。
- Studio 用冻结的 V14.2 合成代码出 `out/v150-10/film/10.mp4`（1920×804、144 帧）、上下对照 `10-old-new.mp4`、接前后镜的 `09-10-11.mp4`（360 帧，配 V14.2 声音）；解码通过、无重复帧、无亮度突跳。
- 抵消运镜后的相邻帧残差（143 对，旧→新均值，缩至 1280，满刻度 255）：绿瓦 .63/.64→1.39/1.43，黄脊 .68→.80，石墙 1.33→1.70，女儿墙 1.34→1.51，天空 .13→.15；全镜没有单帧突跳。
- 待决：第 10→11 镜切点石色、磨损程度和左侧树种不连贯，第 10 镜不能单独换进整片；须把同一套石材与树推广到第 11、12 镜，或减轻第 10 镜的旧化。连续播放观感待用户审看；换入整片、发布均未授权。
- 写实石材推广到第 11、12 镜（2026-12-24，用户同意，M4 Max）：`tools/v150_real.py` 对海晏堂三镜共用石材、池石、树、天空和随机种子，位置一致；近景釉面用全精度贴图。池沿加紧贴水面的湿痕；第 10 镜水团间隔打散、扭摆减弱。
- 1080p 静帧 `out/v150/join/{10/0143,11/0000,12/0000}.png`（1920、128 samples，取两处切点），对照图 `out/v150/join/衔接对照.jpg`。石色、磨损、树种已连贯；第 10 镜平均色仍比第 11 镜灰暗（117,109,96 对 131,120,99），V14.2 亦有同向差（120,117,106 对 139,130,109），来自第 11 镜补光与景别。阳光未调。
- `out/v150-10` 的 144 帧用的是改动前的水柱与池沿，若三镜一起换入须重渲。第 11、12 镜动态未测，未整镜渲染。
- 池水与阳光（2026-12-24，用户同意，M4 Max）：原池水是不透明、金属度 .32 的青绿漆面，改为 `clear_water()`：折射与反射按菲涅耳分配，水色随视线在水中的路程加深（水深 .36 米），少量悬浮物；池底受光时光线直接穿过水面。露出原有石池底，藻斑与晃动光纹为艺术处理。落点圈纹由叠放的圆片改为水面起伏。第 10 镜太阳强度 ×1.15、颜色 (1, .81, .59)，方向不变。
- 三镜低清连播 `out/v150-seq`：360 帧、1280 宽、48 samples、只渲成片画幅，两进程 13:32–14:23，`collected`，勿重启。Studio 合成 `film/10-11-12.mp4`（1280×536、360 帧、15 秒，配 V14.2 声音）与上旧下新 `10-11-12-old-new.mp4`；解码通过、无重复帧、无单帧突跳。
- 抵消运镜残差（新低清均值/最大）：第 10 镜石墙 2.12/2.31、绿瓦 2.05/2.58；第 11 镜栏板 2.37/4.54、窗间墙 1.65/2.03、树 4.60/6.50；第 12 镜池底 7.70/8.70、远墙 1.08/1.23。低清不能与 V14.2 正片数值直接比。第 12 镜数值高来自水波与阳光亮点，抽看第 48–53 帧圈纹连贯。
- 待审：第 12 镜水色中段略发白，亮点跳动是否过快须原速看。三镜 1080p 未授权。
- 三镜 1080p 与新整片（2026-12-24，用户同意，M4 Max 与 Studio）：`out/v150-1080`，360 帧、1920×1080、128 samples，池水、阳光与低清小样相同；18:26–22:11 收齐，224.7 分钟，无失败帧，`collected`，勿重启。M4 Max 286 帧（第 10、11 镜全部，第 12 镜第 74–95 帧），Studio 74 帧（第 12 镜第 0–73 帧）。
- 坑：海晏堂壁柱线框转角有完全重合的面，Studio 渲成黑块，M4 Max 正常，两机混帧会逐帧闪；故第 10、11 镜只用 M4 Max。第 12 镜第 0、48、73 帧两机同帧比对，8 像素块均差约 .29、最大 3–5，可混用；第 73/74 帧接缝处相邻差与前后一致。以后混机渲同一镜前先各渲一帧比对。
- Studio 合成 `out/v150-1080-film/v150-1080p.mp4`：1920×804、24 fps、3180 帧、132.5 秒、95,866,318 字节，SHA-256 `ee2121d3755d3c8ca9c69a6e9cf92ea1fbe0c93d3f1d0d2a4d8f5ad4c5c76885`；解码通过，-23.1 LUFS、峰值 -2.2 dBFS，音轨与 V14.2 解码后逐字节一致。只有第 10、11、12 镜与 V14.2 不同，其余 21 镜文件逐字节一致；三镜无重复帧，单帧闪点只落在水、溅珠、水面反光和树叶上。上旧下新对照 `10-11-12-old-new.mp4`（1440 宽、15 秒）。
- 连续观看待用户审看；第 9→10、12→13 镜为新旧画风交接处。未提交、未发布，4K 未授权。
- V15.0 发布（2026-12-24）：用户授权提交、推送、发布。画面与声音文件未改，仅改名；`tools/v140_release.py` 加入 V15.0，生成发布件 `out/v150-release`，标签 `cycles-v150`。4K 未授权。

第 13 镜写实静帧（2026-12-24，用户同意，只出静帧，M4 Max，分支 `feat/v151-corridor`）：
- 以 V15 试验静帧为底，`tools/v150_real.py` 另加：灰墙去掉花斑，改成片深浅、雨痕和墙脚返潮，贴图用缩小版（墙离镜头约 50 米，一像素约 17 毫米）；柱础改青白石；朱漆压去橙味，柱脚露地仗、柱身细裂，凳面磨旧；灯笼改透光绢面；两人袍服加细褶、褪色和下摆浮土，按布料静止坐标取纹；凳脚边少量落叶。太阳强度 ×1.75（原试验 1.6），方向、机位、人物动作不变。
- 1080p 静帧（1920、128 samples）第 0、84、167 帧在 `out/v151/b1/13`，对照 `out/v151/对照-上旧下新.jpg`。磨损、落叶、灯笼绢色为艺术处理，**待核**。
- 出静帧时动态未测，草木静止；低清动态见下条。

第 13 镜轻风与低清动态（2026-12-24 至 25，用户同意，M4 Max）：
- `breeze13`：树与灌木按离地高度摆，根部不动；草丛各自绕根倾斜，风自左向右掠过，前后错开。草色压暗。风速、摆幅为艺术处理。
- 坑：草的分布原随起渲帧号变，分段渲会在接缝处换一片草。改为固定首帧机位、取首中尾三帧的合并范围、随机数先抽好；两进程草丛指纹一致（`0x855fdbcf`）。
- `out/v151-seq`：168 帧、1280 宽、48 samples、只渲成片画幅，两进程各 84 帧，约 20 分钟，`collected`，勿重启。Studio 合成 `film/13.mp4`（1280×536、168 帧、7 秒、无声）与上旧下新 `13-old-new-v142.mp4`（先前的 `13-old-new.mp4` 误用 V14.1 帧作旧片，作废）；解码通过，无重复帧，第 83/84 帧接缝无突跳。
- 抵消运镜残差：低清远砖地 4.49，旧正片 1.98（V14.2 帧）；用正片规格（1920、128 samples）补渲第 48–51 帧（`out/v151/f1`）缩小后再比，降到 2.42，砖面反差本身也高约两成，故主要是低清所致，材质未改。黄瓦墙头 2.71 对 2.14、右树 3.61 对 2.92，略高于旧片。只测了这四帧。
- 用户看过后同意渲 1080p 并换入整片，见下条。

V15.1 第 13 镜 1080p 与新整片（2026-12-25，用户同意，M4 Max 渲染、Studio 合成）：
- `out/v151-1080`：168 帧、1920×1080、128 samples，代码同低清动态；M4 Max 两进程 04:35–06:25，约 110 分钟，无失败帧，`collected`，勿重启。
- 坑：第 84 帧柱边有一个只亮一帧的噪点（约 5×20 像素）。与该帧随机种子有关，早前静帧同位置也有，换渲染次序无用；采样加倍到 256 后消失。原帧保留，替换帧在 `out/v151-1080/fix/s256/13/0084.png`，定稿源目录 `out/v151-1080/film2`。其余单帧亮点为灯笼竹骨、铜边反光，很轻。
- 定稿 `out/v151-1080-film-2/v151-1080p.mp4`：1920×804、24 fps、3180 帧、132.5 秒、96,416,546 字节，SHA-256 `1196a9917018b176e8afe9382e51979c93e6953a6b6dd5fb20b1caf477c66ad8`；解码通过，无重复帧，-23.1 LUFS、峰值 -2.2 dBFS，音轨与 V15.0 解码后一致。只有第 13 镜（59.5–66.5 秒）与 V15.0 不同，其余 23 镜文件逐字节一致。上旧下新 `13-old-new.mp4`。第一版 `out/v151-1080-film` 含该噪点，保留不用。
- 连续观看待用户审看；第 14 镜灯笼仍是旧的橙红色，与第 13 镜的暗红绢面不同。未提交、未发布，4K 未授权。

V15.2 人物动作（2026-12-25，用户反馈“僵硬，像提线木偶”，低清动态，M4 Max 与 Studio）：
- 行人（第 13、21 镜）：`tools/v152_walk.py` 换真人步态，数据 `tools/v152_walk.npz` 由 CMU 动作捕捉库（mocap.cs.cmu.edu，BVH 转换版）的行走段 07_05/07_04（高个）、104_35/82_08（矮个）改编；该库允许研究和商业使用，请求致谢，致谢文字见 V152_RELEASE.md。步幅收小，两人错开三分之一步，袖手、侧头为艺术处理。支撑脚滑动 ≤0.2 mm。袍子按身体实际前进重新解算（`tools/v152_robe.py`，缓存 `out/v152/robe`）。
- 船夫（第 4、5、19、22 镜）：`tools/v152_rower.py` 重编推桨。只参照 CMU 79_95（向后拉桨）的发力次序和幅度，改编成面朝船头推桨，**示意，非史实动作**。胸前后摆约 32 度、胯移 19 厘米，每桨 2.5–2.8 秒各不相同，船身随桨轻微起伏。头离船篷最近 17 厘米，不相交。
- 坑：衣摆压短时布料在网格尺度起横纹，改抗弯和摩擦无效；用 `v152_rower.py iron` 对偏移做保体积平滑后消失。
- 入口 `tools/v152_motion.py`；`V152_OFF=1` 渲旧动作，五镜第 60 帧与 V15.1 源帧比对，除裁切边和采样噪声外一致。
- `out/v152-seq`：第 13 镜 168 帧，1280 宽、48 samples，M4 Max，`collected`。`out/v152-people`：第 4、5、19、21、22 镜共 672 帧，1280 宽、24 samples，两机约 35 分钟，`collected`。均勿重启。Studio 合成 `film/`，无重复帧、解码通过。
- 坑：第 21 镜 M4 Max 首渲的第 90–119 帧，最前两盏灯笼突然不发光；同机重跑第 84–94、60–94 帧均正常，属偶发，原因未明。这 30 帧由 Studio 重渲替换，坏帧留在 `out/v152-people/bad/21`。以后含灯镜头收齐后须逐帧查灯笼亮度。
- 用户看过低清小样后同意（2026-12-25）：修皱褶、对声音、六镜渲 1080p 并合成新整片。
- 皱褶：高个左腰侧碎褶来自布料网格尺度的抖动，`tools/v152_robe.py iron` 平滑（高个 45 轮、矮个 14 轮，最大改动 1.4 厘米），变成柔和竖褶。
- 声音：`tools/v140_mix.py` 改用 `v152_walk.contacts` 的落脚时刻；桨的水声与船木声抹平录音自身起伏后，按 `v152_rower` 每桨发力曲线涌落（桨叶不出水，不加入水声），各镜电平不变。旧脚本复现旧混音逐字节一致；新混音 `out/v152/mix/mix.wav` 只在这六镜内容有变，其余只差 0.2 dB 总增益。未经人耳审听。
- `out/v152-1080`：第 4、5、13、19、21、22 镜共 840 帧，1920×1080、128 samples、运动模糊，两台 Mac 约 5 小时 35 分，`collected`，勿重启。第 21 镜 0–79 帧由 Studio 渲、80–119 帧由 M4 Max 渲，交接处连续，灯笼亮度逐帧正常。各镜无缺帧、重复帧和突跳；闪点复查为水面反光和遮挡变化。
- 坑：第 13 镜第 84 帧柱边又出现单帧白点（V15.1 同帧也有过），256 samples 重渲后消失，坏帧留在 `out/v152-1080/other/bad/13`。重渲这一镜时这帧直接用 256 samples。
- 整片：Studio 合成 `out/v152-1080-film/v152-1080p.mp4`，1920×804、24 fps、3180 帧、132.5 秒，-23.1 LUFS、峰值 -2.2 dBFS，解码通过，音轨与新混音零偏移；分镜文件只有第 4、5、13、19、21、22 镜与 V15.1 不同。SHA-256 `f2461f28acd51bfc9d4493235cc72abd4a617824107b65462ffcd616ad5671ca`。
- V15.2 发布（2026-12-25）：用户授权提交、推送、发布。画面与声音文件未改，仅改名；`tools/v140_release.py` 加入 V15.2，生成发布件 `out/v152-release`，标签 `cycles-v152`。4K 未授权。

V15.2 成片审片（2026-12-25，用户要求“挑毛病”，纯审片）：
- 只审看与核对源帧/代码，未渲染、未启动队列或巡检、未改冻结代码与已出帧。完整报告与修改优先级建议见 [docs/V152_REVIEW.md](V152_REVIEW.md)，已排除误报和已修项单列防返工。
- **复核更正**：下面“S03 未几何对位、差约 210px”“S19 横穿被抵消”的量值、“S12→S13 掉 9.3dB、S16→S17 抬 5.4dB”的说法为误报或不准，见报告开头“复核更正”，勿照此返工。
- 最重的几处问题：S03 两场景未几何对位（券顶差约 210px）致叠化双重错版，且 `smooth(0, BLEND-6, ...)` 让末 6 帧（16.75–17.00s）100% 播第 9 镜画面后又硬切冷雾船；切点亮度断崖（S04→S05→S06 为 128→41→122 的 4 秒黑闪，S23→S24 一跳 +105.6）；S01 用 `DAWN` 太阳高度角 +6°、功率 7.5 与“太阳未出”相反，S24 非“同机位后拉”；S05 桨尖全程水下 34–46cm（与分镜“篙尖入水”冲突，混音亦按“桨叶不出水”处理）且涟漪圆心固定；S11 无依次开喷与转焦、S14 无转焦且地砖不在画内、S16 拉焦占 64% 且焦点落笔毫、S19 横穿被相机摇移抵消、S20 裸发光球与粉紫天光、S22 天色如灰雾白昼且船只缩到 0.89、S23 高空沙盘俯瞰与无转拂晓；S10/S13/S17/S20 字卡对比度仅 1.91–3.48:1。
- 声音（新混音仍未人耳审听）：S12→S13 电平掉 9.3dB、S16→S17 抬 5.4dB；疑失真撑篙录音 `700576` 仍用于推桨特写；S13 脚步比蝉鸣低约 11dB；片尾声音比画面提前约 1.6s 衰到底。

V15.3 衔接与片尾（2026-12-25，按审片意见，用户同意；只改合成与混音，未渲新帧，Studio 合成）：
- 代码 `tools/v140_full_film.py`、`v140_mix.py`、`v140_sound.py`，冻结在 Studio `out/v153/code`，合成脚本 `out/v153/compose.sh`，检查 `out/v153/film.sh`。源帧全部沿用 `out/v152-1080-film-src`。
- 第 3→4 镜：叠化满到最后一帧，再用 1.25 秒把完整门冠化进晨雾里的船，不再硬切；喷泉声同步淡出。“晨”字推后 0.5 秒。
- 字卡：字下加大片淡暗与贴字暗边（“晨”不加），“午后”“落日”对比度约 3.9、4.3。
- 第 23→24 镜：切点前后各 26 帧叠化，约 2.2 秒；越过首尾的帧按量得的运镜由首尾帧顺延（1 秒缩放不到千分之三）。
- 片尾：第 24 镜由 9 秒延到 11.5 秒（216 帧，第 150 帧起放慢到停住），字全亮约 4 秒，留约半秒黑；说明加“动作”二字；声音随画面淡出。
- 坑：字刚淡入时全透明，取不到文字范围，首次合成报错，已修。
- 成片 `out/v153-film/v153-1080p.mp4`：1920×804、24 fps、3240 帧、135 秒，-23.1 LUFS、峰值 -2.2 dBFS，解码通过、无重复帧；分镜文件只有第 3、4、10、13、17、20、23、24 镜与 V15.2 不同。SHA-256 `bc543baca51e04fac1c4f1940fe8ab8b4bbcd3bf31fd81876b94fdec73400416`。
- 第 5、22 镜各出三档调色静帧 `out/v153/grade`，待用户挑；第 23 镜另议。连续观看与声音待用户审；未提交、未发布。

**V15.3 续：第 5、22 镜调色，行人步态（2026-12-25）**

- 用户选 B 档，两镜调色写进 `tools/v140_full_film.py` 的 `GRADE`，在源帧上做，不重渲。Studio 合成 `out/v153-film-2/v153-1080p.mp4`：3240 帧、135 秒、97,967,505 字节，SHA-256 `56e297cbf95c95f418a72b03aa1ae2317275843a011d757e82ed125e2e34c3e3`，解码通过、无重复帧。这一版行人仍是旧步态。
- 用户指出两人“有点跳着走”。原因在 `v152_walk.pelvis()`：为防止支撑腿被拉长，逐帧硬限骨盆高度，脚一落地身体就在一两帧里沉下又弹起 3–4 厘米，竖直速度峰 55–74 厘米/秒（动作捕捉原始约 18–24）。V15.2 只查了滑步和膝角，漏查这一项。
- 改法：骨盆高度先取前后 3 帧的最低上限再平滑（`height()`）；左右摆收到 .55，步幅收到 .92，动作片段拼接处抹平；脚掌转动换成不停顿的三次曲线。落脚时刻不变，脚步声不用重做。竖直速度峰降到约 15 厘米/秒，支撑脚仍不滑。自检新增竖直速度和加速度两项；末尾几帧（步态帧 318 以后）动作表本身不可用，两镜用不到。
- 袍子按新步态在 Studio 重新解算并熨平，存 `out/v153-walk/robe`。低清 1280 宽、32 采样，M4 Max 渲第 13 镜 168 帧，Studio 渲第 21 镜 120 帧，约 22 分钟，未用 sulab，灯笼亮度正常。
- 画面里跟踪第 13 镜两人头部：一帧最大跳动，高个 2.23 降到 0.60 像素，矮个 1.77 降到 0.33 像素（1920 宽下）。第一次跟踪框住了背景，数字作废；换成含脖颈和衣领的大块，并与动作数据对照后才采用。
- 用户看过低清小样，认可走路，授权两台 Mac 渲 1080p。`out/v153-1080`：M4 Max 两进程渲第 13 镜 168 帧（约 84 秒一帧，第 84 帧用 256 采样），Studio 渲第 21 镜 120 帧（约 61 秒一帧），约 1 小时 57 分收齐，未用 sulab。核验：无缺帧、无重复帧，灯笼亮度正常；单帧闪点第 13 镜 1 处、第 21 镜 2 处，放大看都是走动中的鞋底和袍角。
- Studio 合成 `out/v153-film-3/v153-1080p.mp4`：3240 帧、135 秒、97,938,249 字节，SHA-256 `58583b2bd7804adfe0eb212ad862f1c323d570bb48b72ce3e6059de486a24408`，-23.1 LUFS、-2.2 dBFS，解码通过；与 `out/v153-film-2` 相比只有第 13、21 镜不同。

## V16.0（2026-12-25 至 26，已发布 `cycles-v160`）

按 V15.3 成片挑出的毛病分三批改。只用两台 Mac，未用 sulab。入口 `tools/v160_fix.py`，Studio 与 M4 Max 的代码在 `out/v160/code`，混音与合成代码在 Studio `out/v160/cut1`。

**第一批，不重渲**：第 14、20、22 镜剪为 2.75、5、4.5 秒，全片 131.25 秒、3150 帧；第 9 镜取景窗上移，柱顶不再被裁，第 3 镜末 66 帧随叠化平滑抬窗；第 6 镜 28 秒处突响，来源是湖水录音 568819 每 1.7 秒一阵的涌浪，不是鸟声，按包络压平。整片 `out/v160-film-2/v160-1080p.mp4`，SHA-256 `f09bc844b3cfe2eec6b2eca02ffcc8072ef690226d8891417f7336c36b4604d1`，-23.1 LUFS，峰值 -2.1 dBFS，全片解码通过。前一版 `out/v160-film-1` 用旧混音，突响仍在，保留不用。

**第二批、第三批，模型与机位**（整镜渲染见本节末）：

| 镜 | 改动 |
|---|---|
| 4、5、19、22 | 船改平底、方头方尾、平接船板（`v160_boat.py`）。园中小船的船头、板缝、油色未查到直接记载，形制为示意，待核 |
| 6、19、22 | 伞形树换程序化垂柳（`v160_willow.py`）；19 镜补草丛与岸草，盖住橙褐楔形；22 镜拆远处石台，船灯改暖 |
| 11 | 袍身用布料模拟重做，手换成船夫手模并补持物（`v160_statue.py`）。坐像无实物，衣褶、姿势为示意 |
| 16 | 诗卷改行书，加墨色浓淡、飞白和纸纹（`v160_verse.py`）。诗为本片自拟，不是历史手迹 |
| 17、18、20 | 中亭交叉断木换成 8 根角梁，亭后碎叶隐藏 |
| 23 | 改低机位沿岸，加 14 盏岸灯；灯与机位属艺术处理 |

- 第 10 镜石像很小，新旧看不出差别；第 12 镜没有石像。两镜都不重渲。
- 推桨数据两台机器不同：正片用 `out/v153-1080/rower.npz`（SHA 114bda03…），`out/v152/rower.npz` 是早期试样，勿用。
- 第 23 镜换机位后，第 23→24 镜叠化原先按旧运镜推算的 26 帧不能再用，须实渲到第 218 帧；`v140_full_film.py` 的 `raw()` 已按此改。

**盛夏晴天（用户 2026-12-25 定）**：园中一日统一为盛夏晴天，首尾遗址仍是冬晨。此前季节从未写明，绿树、蝉鸣与浓雾、冬风互相矛盾。

- `tools/v160_summer.py`：第 4、5、6、17–20、22、23 镜减雾、换晴空、提阳光；天空为 Poly Haven CC0 全景 `kloppenheim_06_puresky`（晨、落日）和 `qwantani_dusk_2_puresky`（掌灯），下载清单已并入 `v150_fetch.py`。
- `tools/v160_lotus.py`：第 6、19 镜加荷叶、荷花、莲蓬，立叶随风轻摆；位置、疏密、品种为示意。
- 第 4 镜雾散后对岸是光坡，补一线柳树。
- `v140_full_film.py` 的 `GRADE` 增加饱和与反差两项，各镜按晴天重配。
- 声音已换夏天（Studio `out/v160/mix/mix3.wav`，合成代码 `out/v160/cut2`）：冬风只留首尾遗址，园中改用原录音滤成的枝叶轻响；蝉声自正午起，日落前歇；夜虫自第 19 镜尾起。
- 静帧（`out/v160/look2`）通过后，用户授权整镜渲染第 4、5、6、11、16–20、22、23 镜。

**1080p 正片（2026-12-25 晚起，两台 Mac，128 采样）**：队列 `tools/v160_queue.py`，目录 `out/v160-1080`；目录内放 `pause-max` 或 `pause-studio` 可让单机渲完手上一帧后停，删掉即恢复。过程中查出并修正：

- 第 5 镜：桨杆与桨叶接缝有锯齿，木纹随桨滑动。换成一整根（`v160_oar.py`），重渲在 `out/v160-1080-05`；第 4、19、22 镜桨很小，未换。
- 第 11 镜：羊、鸡两尊石像左手装反，埋进衣摆，袖口空洞发黑，卷轴两端未封。左手模是右手沿握轴的镜像，装配时轴须取反。修正在 `v160_statue.py`，重渲在 `out/v160-1080-11`；`out/v160-1080/frames/11` 的 49 帧作废保留。
- Studio 上两个 Cycles 进程同时用显卡，后来者被系统以 “Impacting Interactivity” 中断。试渲前先用暂停文件让队列让出。
- M4 Max 跑本地大模型时显卡占用约 97%，与渲染不能并行。
- 12-26 13:52 收齐。正片用帧共 1502：第 5 镜取 `out/v160-1080-05`，第 11 镜取 `out/v160-1080-11`，其余九镜取 `out/v160-1080`。三处均已完成，勿重启。单帧耗时：M4 Max 第 17、18、19 镜约 40、18、28 秒，第 11 镜约 53 秒；Studio 第 16、20 镜约 41、130 秒。
- 逐镜核验：均无缺帧、重复帧，渲染日志无显卡报错。单帧闪点第 4、16、20、22、23 镜为 0，第 17 镜 2 处（很小）；第 18 镜 1157 处全部落在飞鸟路径上，第 19 镜 52 处为水面夕照边缘（旧版 235 处），第 11 镜 7747 处为喷水（旧版 7854 处），第 5、6 镜为桨和前景荷叶的动作。
- 已知未改：第 11 镜开头约 1.7 秒内，画面最左的鸡首铜像底部露出石领，V15.2 起就有。

**整片**：Studio 用 `out/v160/film3.sh` 合成 `out/v160-film-3/v160-1080p.mp4`，SHA-256 `3b3711ad00dda92ca2f4c7544a06ff72baef0a41eb6d1e967d15f92ae2fc25b2`，1920×804、24 fps、3150 帧、131.25 秒，-23.1 LUFS、峰值 -2.1 dBFS。全片解码通过，21 处硬切和第 3→4、23→24 镜两处叠化位置正确，画面无卡帧，音轨与混音偏移 0 毫秒。以上是技术校验和抽帧目视，动态观感与声音以用户审看为准。用户 2026-12-26 授权提交、推送并发布 1080p；发布件在 Studio `out/v160-release`。

## V17 试验：把大水法的做法推到其他镜头（2026-12-26，只出静帧）

用户认为大水法观感好，问其他镜头能否参照画质技能改进。逐镜对照技能的症状表，先挑差距大的第 4、6、11、14、15 镜，机位、动作、建筑几何不动。入口 `tools/v170_look.py`（套在 `v160_fix.py` 外），代码与试样在 Studio `out/v170`，未动冻结快照和旧帧。

- 素材：`v150_fetch.py` 加 `rosewood_veneer1`、`rough_linen`（Poly Haven，CC0）。
- 坑一：第 15 镜的墙、书是拉伸过的方块，按物体坐标铺贴图会放大数倍，白墙成了碎石。改按世界坐标铺。
- 坑二：Studio `out/v160/code` 里的 `v160_statue.py`、`v160_fix.py` 是旧版，缺 `v160_oar.py`，照它复制的试验代码会让羊首石像少一只手。开新目录须从仓库同步，不从旧试验目录复制。
- 第 11 镜在 Studio 只看水，墙面黑角不算；正片仍只用 M4 Max。当天 M4 Max 显卡被用户的本地模型占满，未派任务。
- 静帧结果（Studio，128 采样 1080p，单张含首帧载入：第 4 镜约 53 秒、第 6 镜 59 秒、第 14 镜 75 秒、第 15 镜 42 秒；第 11 镜只有 960 宽低清）。取用：第 4、15 镜 `out/v170/hd2`，第 6 镜 `hd`，第 14 镜 `hd3`，第 11 镜 `c`。新旧同帧对照图在本机 `out/v170`。
- 自评：第 4、14、15 镜提升明显，第 11 镜水柱不再像玻璃管，第 6 镜是远景，提升中等。未解决：第 14 镜天空仍偏灰粉，不够蓝；第 4 镜对岸草坡仍偏光滑；第 15 镜窗下木裙板、书架背板改木色为艺术处理。动态未看，闪烁未查；用户未审。
- 用户 2026-12-26 看过对照图，第 4、6、11、14、15 镜静帧全部通过；授权在 Studio 渲第 4、6、14、15 镜低清动态（960 宽、32 采样，共 522 帧），目录 `out/v170/move`，代码冻结在 `out/v170/code-move`。整镜 1080p 未授权。
- 低清动态已完成：第 4、14、15 镜由 Studio 渲，第 6、11 镜由 M4 Max 渲（用户 12-26 告知可用），共 642 帧，无缺帧、无重复帧；第 15 镜修正后重渲在 `out/v170/move2`，其余在 `move`。小样在 Studio `out/v170/reel`：`连播.mp4`（第 4–6、10–16 镜，52.75 秒，无声）、`对照-上旧下新.mp4`（五镜，26.75 秒）。
- 闪烁要同条件比：旧片是 1080p 高采样，缩到 960 宽再和低清小样比，新版会显得差很多倍。用旧材质按同样的 960 宽、32 采样另渲一小段（`out/v170/base`，脚本 `fair.py`）后：第 15 镜明显闪点 6258→8157、轻微闪点 86800→82825；第 4 镜 12393→16325，多出的在新换的树上。1080p 高采样连续三帧：第 14 镜与旧版持平（258→275），第 4 镜整幅 1574→1824。
- 第 15 镜书架的书口纸线、布纹在远处不足一两个像素，会跳，改为只留褪色深浅；桌面粗糙度起伏减弱。第 4 镜试过去掉树叶高光和法线，闪点不变，已撤回，不是原因。
- 接续问题：第 5 镜船身仍是旧的浅色木纹，和第 4 镜做旧后的深色船不一致；第 13 镜仍是灰雾天，夹在第 12、15 镜的晴天之间。待用户定。
- 用户 2026-12-26 看过低清小样，授权用两台 Mac 渲第 4、6、11、14、15 镜共 642 帧 1080p，并先出第 5 镜改船的静帧。队列 `out/v170-1080`（`tools/v160_queue.py`，plan 新增 `script`、`env` 两项；`V140_CROP=1` 只渲成片窗口），17:38 启动。整片合成、第 5 镜整镜、发布均未授权。
- 更正：第 4、5 镜船色不一致是 V16.0 就有的，第 4 镜的船本轮没有动；改的是第 5 镜 `hull()`：木色压深、实拍木纹、水线潮痕、舷木磨亮，桨压旧。花纹取船身坐标，船动不滑。静帧 `out/v170/s5b`。油色、磨损为艺术处理，待核。
- 1080p 队列 20:35 收齐：第 4、6、11、14、15 镜共 642 帧，历时约 3 小时；`out/v170-1080` 已 `collected`，勿重启。核验（该目录 `check.py`、`flick.py`，结果在 `log/`）：无缺帧、无重复帧，尺寸正确，日志无报错。
- 1080p 闪点新旧对照（缩到 960 宽，明显闪点，旧→新）：第 4 镜 27807→30672，第 6 镜 154008→162620，第 14 镜 655→696，第 15 镜 8718→20717，第 11 镜 957445→1413541。第 15 镜热图显示增量全在浮尘的飞行轨迹上：背景变深，原有浮尘更显眼，桌面、书架不闪。第 11 镜集中在喷水和随镜头移动的石纹上，旧版分布相同，新水丝更碎。
- `V140_CROP=1` 出的帧只有成片窗口有画面，窗口高低各镜不同（第 11 镜偏下，`SHIFT` 表）。拼图检查须按各镜窗口裁，统一居中裁会误见黑边。
- 1080p 无声小样在 Studio `out/v170/reel-1080`（脚本 `out/v170/reel-1080.py`，走正式合成的裁切与调色）：`连播.mp4`（第 4–6、10–16 镜，52.75 秒，其中第 5 镜仍是旧船）、`对照-上旧下新.mp4`（26.75 秒）。解码通过，帧数正确，无重复帧，抽帧未见黑边。用户未审。
- 用户 2026-12-26 授权：第 5 镜 96 帧渲 1080p，并在 Studio 合成新整片。队列 `out/v170-1080-05`（代码冻结自 `out/v170/code`，含 `hull()`），21:01 启动，M4 Max 从头、Studio 从尾。合成脚本 `out/v170/film1.sh`，输出 `out/v170-film-1`，源帧链接 `out/v170-1080-film-src`，混音沿用 V16.0。`v140_full_film.py` 的 `GRADE`：第 4 镜 ev .45→.70，第 6 镜 .50→.70，新增第 15 镜 ev .15。提交、推送、发布未授权。
- 第 5 镜 21:16 收齐（约 15 分钟；M4 Max 第 0–66 帧，Studio 第 67–95 帧），`out/v170-1080-05` 已 `collected`，勿重启。无缺帧、重复帧；明显闪点 193109→141801；第 66/67 帧两机交界的平均色差 0.05，小于邻近帧。

**V17.0 整片第一版**：Studio `out/v170-film-1/v170-1080p.mp4`，SHA-256 `db0d0b576828c69f0050b0ba1204d3072208c509596c0c5951d54a2bb0809ee9`，1920×804、24 fps、3150 帧、131.25 秒，-23.1 LUFS、峰值 -2.1 dBFS。核验脚本 `out/v170/chk.sh`（四段并行）：全片解码通过，21 处硬切位置正确，只有片头片尾黑场有相同帧，音轨与混音偏移 0 毫秒；第 4、5、6、11、14、15 镜为新，其余 18 镜的分镜文件与 V16.0 逐字节相同。抽帧所见遗留：第 13 镜灰雾天、第 14 镜天空灰粉，夹在晴天之间；第 15 镜书桌变深后，第 16 镜的桌面仍是偏橙的旧木色；第 4 镜对岸草坡偏光滑。以上为技术校验和抽帧目视，用户未审；提交、推送、发布未授权。
- 用户反馈（12-26，看 V17.0 第一版）：0:11 右侧残石与地面有空隙，像悬空。实测第 3 镜场景 `90-ruin2.blend`：右侧主座、贝壳、卷翼底面高出条石顶面约 10–14 厘米，透光能看见后面的树干；左侧 2–5 厘米。V14.0 起就有。591 块倒石、碎石最低点均埋入地面，无悬空。第 1、3、24 镜都拍得到，第 2 镜画面在底边以上，不受影响。
- 修法：`v170_look.py` 新增 `seat()`，把六件的底部往下接实到条石顶面，1.2 米以上不动，轮廓和雕花不变；代码在 Studio `out/v170/code-seat`。静帧 `out/v170/s3/new`（第 1、3、24 镜各一张），缝已合上；`V170_OFF=seat` 渲同一帧与 V16.0 旧帧平均差 0.28，改后只有底边一带像素变化。
- 坑：整镜补渲第 1、3、24 镜不要开 `V140_CROP=1`：第 3 镜末尾取景窗会上移到第 9 镜的位置，只渲固定窗口会露黑边。整镜补渲待用户授权。
- “打开是黑窗口”：Studio 的 MP4 默认打开程序是第三方视频客户端，成片用 AVFoundation 能完整解出 3150 帧。发路径时写明用 QuickTime Player 打开。
- 用户 2026-12-26 授权：第 13、14 镜改晴天，第 16 镜桌面改深色，第 1、3、24 镜石件落座，全部整镜补渲，合成只做一次。
- 第 13 镜接进 `v170_look.py`（先装 `v150_real` 的材质、草木、行人，须带 `V140_ROBE=out/v153-1080/robe`）。第 13、14 镜是同一条廊，天空都取 `kloofendal_48d` 多转 330 度：蓝天带云；原先第 14 镜转 60 度，镜头正对一大片云，所以发灰粉。雾留 5%～6%，镜头直接看见的天压暗偏蓝（相当于偏振镜），廊内受光不变；第 13 镜日光由橙调白。
- 第 16 镜桌边那道亮橙是诗卷下的黄绢垫（`Silk`），不是桌面；两者都压深，接第 15 镜。
- 调色表 `GRADE` 新增第 13 镜 ev .25、第 14 镜 ev .15；合成代码 Studio `out/v170/cut2`。
- 队列：`out/v170-1080-ruin`（第 1、3、24 镜 528 帧，不裁窗口，M4 Max 主渲，21:49 启动）、`out/v170-1080-day`（第 13、14、16 镜 354 帧，Studio 主渲，21:58 启动）；`out/v170/relay.sh` 在一方收尾后放它去帮另一方。
- 用户问 macmini-m1-2020（M1 八核显卡、16 GB）能否参加：渲染环境装在它的 `~/ymy-cycles`，bpy 5.2.5 可用，正在用第 16 镜实测速度。
- 第 13 镜雾散后，右侧瓦顶后的远山上露出几团悬空的旧树冠（两百多米外的 `Garden.*`）。`corridor()` 删掉 200 米外、高于 8 米的顶点；首尾帧看过，干净。`out/v170-1080-day` 只渲了 7 帧，作废（目录内 `VOID`），改用 `out/v170-1080-day2`，22:12 启动。
- 第 13 镜前六帧同规格闪点 328→663（四帧合计），多在左侧树叶随风处，可接受。
- Mac mini（macmini-m1-2020）实测第 16 镜 1080p、128 采样约 190 秒一帧（首帧 257 秒），内存偏紧，只派轻镜头。分给它第 16 镜第 70–119 帧，输出在其 `~/ymy-cycles/out/v170-1080-day2/frames`；队列里第 16 镜只排 0–69，由 `out/v170/film2.sh` 合成前并入。
- 22:36 用户加派第二台 Mac mini（macmini-with-disks，M1、16 GB）：同样装在它的 `~/ymy-cycles`，渲第 16 镜第 25–69 帧；Studio 队列的第 16 镜缩为 0–24（旧清单存 `plan-a.json`）。第 16 镜三机分段：Studio／M4 Max 0–24、with-disks 25–69、m1-2020 70–119，收齐后查两处交界。
- 四台 Mac 渲染固定成规则：新增 `tools/mac_farm.py`（体检、送料、派帧收帧），步骤写进 `AGENTS.md`。用不占显卡的假渲染脚本连四台真机试过：暂停与恢复、坏机器绕开、坏帧放下并报未齐，82 帧无漏无重。第一版收尾时各机互相谦让会卡死，已改。当晚六镜仍由旧队列加手工分帧渲完，新工具还没跑过真渲染。
- 第 1、3、24 镜 528 帧由 M4 Max 渲完（每帧约 24 秒）。旧队列 `v160_queue.py` 在最后一帧落盘前几秒收完帧就报“未齐”退出，第 24 镜第 215 帧手工收回并核对 MD5，01:19 补记 `collected`。`mac_farm.py` 先确认没有机器在渲、再收一次帧才下结论，没有这个毛病。
- 第 13、14、16 镜 01:46 收齐（第 16 镜：M4 Max 0–24、with-disks 25–69、m1-2020 70–119；第 14 镜：M4 Max 0–60、Studio 61–65）。
- **坏帧**：第 13 镜由 Studio 一个进程连渲，第 133 帧起右侧地面和柱子上一块日光消失、左侧树变暗，直到第 167 帧，日志无报错，每帧用时同时由 74 秒降到 65 秒。两台机器新开进程渲第 133、167 帧，日光都在，且彼此一致，所以不是场景问题；进程为何出错未查明。常规核验只列出“相邻差最大”，容易漏看，另写 `out/v170-1080-day2/chk/step.py` 按分块亮度找持续跳变，11 个新镜头只有这一处。35 帧用 `mac_farm.py` 在 `out/v170-1080-13fix` 重渲（两机约 15 分钟，新工具首次真渲染），好帧拼在 `merged/13`，坏帧原样保留在 `out/v170-1080-day2/frames/13`。复核：无跳变、无缺帧、无重复帧。
- 第 13 镜剩下的单帧闪点已放大看过：日光漏过树叶落在柱边，或衣摆转进日光，几个像素，不修。第 14 镜与旧版持平，其余四镜没有明显闪点。

**V17.0 整片第二版（发布版）**：Studio `out/v170-film-2/v170-1080p.mp4`，SHA-256 `59c52337ce7ff8e52d9096d80292347c93159ee660fda07db79a84476b5ea01d`，1920×804、24 fps、3150 帧、131.25 秒，-23.1 LUFS、峰值 -2.1 dBFS。合成脚本 `out/v170/film2b.sh`（第 13 镜取 `out/v170-1080-13fix/merged/13`）。`chk.sh` 核验：解码通过，21 处硬切位置正确，只有片头片尾黑场有相同帧，音轨偏移 0 毫秒；与第一版比只有第 1、3、13、14、16、24 镜和叠化带到的第 23 镜变化。抽 24 帧目视通过，动态未连续观看，声音未听。用户 2026-12-26 深夜授权：做好后提交、推送、发布，并发邮件通知。

## V17.1：修 V17.0 列出的已知不足（2026-12-27，四台 Mac）

用户授权“修正发现已知不足”“四台 Mac 渲染”。入口 `tools/v171_fix.py`（套在 `v170_look.py` 外，`V171_OFF` 可逐项关闭）。

- 第 4 镜：对岸坡面去掉地面高光，铺约 1.18 万丛草、319 丛灌木；岸脚薄片 `Garden.005` 原发蓝，改湿泥。
- 第 5 镜：桨压深、顺纹、叶端湿亮；受光面仍比船身稍浅。
- 第 7–9 镜：雾留三成，镜头所见天空改蓝天白云，曝光 +.25；日光方向、石作、水不动。
- 第 11 镜：鸡首“底部露石头”实为颈羽正面有豁口，石胎顶了出来；把豁口后的石面内收，铜件不动。水丝节奏放慢，`braid()` 参数化，缺省值等于 V17.0。
- 第 13 镜：柱边只亮一帧的亮点用 `tools/v171_speck.py` 在原帧上修，64 帧 242 块，每帧最多动 1504 像素；修后 168 帧在 `out/v171/13`，未重渲。
- 草种、油色、天色均为艺术处理，待核。
- 队列 `out/v171-1080`（`mac_farm.py`，08:59–12:16，636 帧，约 3 小时 17 分，零报错），已 `collected`，勿重启。M4 Max 渲第 7、8、9、11 镜，Studio 第 4 镜，两台 Mac mini 第 5 镜。每帧：M4 Max 第 7、8、9、11 镜约 30、27、21、47 秒；Studio 第 4 镜约 45 秒；Mac mini 第 5 镜约 123–133 秒，峰值内存 7.9 GB。第 8 镜在 Mac mini 上 9 分钟未出一帧，不派。
- **坏帧**：第 8 镜由 M4 Max 一个进程连渲，第 53 帧（第 245 帧）起鹿角四周的水珠由白变黑，直到第 262 帧，日志不报错，单帧用时同时由 27 秒降到 25 秒。新开进程重渲，水珠正常；两头各多渲一帧，与原帧平均差 0.006。这是继 V17.0 第 13 镜之后第二次，两台机器都出过。18 帧补渲在 `out/v171-1080-08`，拼好的整镜在 `out/v171/08`（软链），坏帧原样保留。
- 预防：`mac_farm.py` 改为每个进程最多连渲 40 帧就换新的（`FRESH`，plan 可用 `fresh` 改）；用假渲染脚本试过 125 帧，又在下文 `out/v171-1080-row` 真渲 252 帧，均无漏无重、无亮度台阶。
- 检查：新旧同帧的分块亮度比（Studio `out/v171/ratio.py`）对这种坏帧最灵敏，坏处单步 0.046，正常只有 0.0005 左右；其余五镜无台阶。
- 明显闪点（缩到 960 宽，V17.0→V17.1）：第 4 镜 31485→32196，第 5 镜 157896→140701，第 11 镜 1585668→1287965（少约 19%）；第 7、8、9 镜 3298228→3791720、3490436→4101111、496317→563962（多约 15%、17%、14%），水没有动，应是雾薄后白水与暗背景反差变大。第 8 镜整幅也比 V17.0 暗约两成。

**V17.1 整片**：Studio `out/v171-film-2/v171-1080p.mp4`，SHA-256 `07dace2c003391d17dce3c2ed2e8c80df50d2fb85f63ff3b4abaa6e8f0090157`，1920×804、24 fps、3150 帧、131.25 秒，-23.1 LUFS、峰值 -2.1 dBFS，混音沿用 V16.0。合成脚本 `out/v171/film2.sh`；`out/v171-film-1` 发现坏帧后中途停掉，不完整，不用。`out/v171/chk.sh` 核验：解码通过，21 处硬切位置正确，只有片头片尾黑场有相同帧，音轨偏移 0 毫秒；与 V17.0 比只有第 4、5、7、8、9、11、13 镜和叠化带到的第 3 镜变化。抽 10 处新旧并排目视通过，动态未连续观看，声音未听。此版已由下文 `out/v171-film-3` 取代。

**看片后再改（同日）**：用户看 film-2 后指出 1:36 船要划进荷花、两处行船快过划桨的力气（1:53 已切到第 23 镜，按第 22 镜处理）；又授权合并 PR #11，并把其中第 16、17 镜换进整片、第 17 镜调成金色。

- 船速：船夫约 2.76 秒一桨，原速 0.85、0.95 米/秒，每桨要走 2.35、2.62 米，推桨的大半时间里桨叶反被船拖着走。`v140_previs.py` 把船速提成 `PACE`（缺省值等于旧版），`v171_fix.py` 改为第 19 镜 0.34、第 22 镜 0.36，每桨约 1 米。桨的节奏没变，桨声不用重混。船速是按桨幅反推的，没有史料依据，属艺术处理。
- 荷丛：第 19 镜航线到镜头一侧的 137 株荷花隐去，丛边留参差，船全程走清水。
- PR #11：已合并到 `main`（`87980ea`），两镜源码与素材来源见 `tools/film16_17/`。换片用的是 PR 自带 MP4 解出的 1920×804 帧（120、168 帧），不是原始 PNG，也没有从源码重渲。`v140_full_film.py` 遇到 804 高的成品帧不再缩放和套本片调色；第 17 镜只在亮处加暖成金色，“落日”改为贴字衬暗，免得把水面光带压灰。
- 队列 `out/v171-1080-row`（18:55–19:56，252 帧，约 1 小时），已 `collected`，勿重启。首次启动时两台 Mac mini 缺 `boat.blend`，停掉补料后重开；`mac_farm.py` 已把它列入第 19、22 镜素材。每帧：M4 Max 第 19 镜约 25 秒，Mac mini 第 22 镜约 190 秒。
- 源帧检查：两镜无缺帧、无重复、无亮度台阶；多机分渲处颜色连续。

**V17.1 整片（现用）**：Studio `out/v171-film-3/v171-1080p.mp4`，SHA-256 `c95b2e89bcf659973b476dfca8f7150fa18832e1b500791bdb1528d70eda939b`，1920×804、24 fps、3150 帧、131.25 秒，-23.1 LUFS、峰值 -2.1 dBFS，混音沿用 V16.0。合成脚本 `out/v171/film3.sh`。核验：解码通过，21 处硬切正确，只有片头片尾黑场有相同帧，音轨偏移 0 毫秒；与 V17.0 比变化的是第 3（叠化带到）、4、5、7、8、9、11、13、16、17、19、22 镜。抽 18 帧目视通过；动态未连续观看，声音未听。用户 2026-12-27 授权提交、推送、发布 V17.1 并合并到 `main`；4K 未授权。

## V17.2：海晏堂的水、几处行船和案头《兰亭序》（2026-12-27，四台 Mac）

用户意见：大水法的喷水逼真，海晏堂（第 10–12 镜）的水要跟上；1:48 的船像横着走；诗卷换掉自拟诗；第一艘船要有尾流和桨花，近景里船没动。入口 `tools/v172_fix.py`（套在 `v171_fix.py` 外，`V172_OFF=water,boat` 可逐项关闭），诗卷在 `tools/film16_17/lanting.py`。

- 第 10–12 镜：沿原来十二道抛物线，换成大水法的做法——主流加散丝、随机断开、水珠拖影、落点溅珠（材质与水束算式取自 `tools/film9/hydraulic.py`，来自合作者的 PR #2）。第 11 镜原来像玻璃软管，是 V17.1 为压闪把水抹匀、拖影加倍造成的。水量、散开程度为艺术处理。
- 第 22 镜：航向本来与船轴一致，但镜头升高使画面下移 10.7 像素，抵消了沿船轴的 7.1 像素，又没有船痕，看着就像横漂。改船头朝向（`HEAD`）和运镜（`RISE`），加人字尾流和桨圈；`v152_motion.py` 里每桨起伏的方向原来写死，改为随船头。
- 第 4 镜：加尾流、桨圈、桨入水出水的水花。浪高试过三档：全高像机动船，0.36 几乎看不见，用 0.66。
- 第 5 镜：原来船和镜头都钉着，只有桨在划。现在船以 0.30 米/秒前进，随每桨一冲一缓，镜头以七成速度跟拍；船根补进运动模糊；水花、滴水、浮沫从桨与水面相交处起，不是水下的叶心上方。
- 尾流网格边缘下沉过陡会在水面露出一条细直线，近看的镜头改为 1.2 米内缓降 3 毫米。
- 第 16 镜：原诗“春雲初散曉光微……”是项目自拟，网上无出处，且写春景。改为《兰亭序》神龙本，按实长贴图，卷首入画；去掉“园”字印；蘸墨的笔压在墨迹上不合情理，笔和笔山撤掉，换青玉镇尺。不再用方正舒体。
  - 著录据[故宫博物院](https://www.dpm.org.cn/collection/handwriting/228279.html)：手卷，纸本，纵 24.5、横 69.9 厘米，“兰亭八柱”第三；旧题冯承素摹，故宫认为“不可信”。八柱刻于乾隆四十四年，“原贮北京西郊圆明园坐石临流亭”。因此按手卷展开，不做成册页。
  - 图像取自 Wikimedia Commons（`File:LantingXu.jpg`、`File:神龍蘭亭序全.JPG`，标公有领域），文件不入库。故宫网站的版权声明只管其网站内容。原卷是否曾摆在此类书案上、怎样摆，没有依据，画面属示意。
- 队列：`out/v172-1080`（第 10、11、12、22 镜，468 帧）、`out/v172-1080-boat`（第 4、5 镜，264 帧，只用 Studio）、`out/v172/ink/out/film16_17/full`（第 16 镜，120 帧，Studio）。第 12 镜在 Studio 上一帧要 388–423 秒，M4 Max 快得多，以后不派给 Studio。
- 22:37–22:46 另一会话把新装好的 Mac mini（macmini-cnn，M1、16 GB）作为 `mini3` 加进机器表：先放暂停标记，等各机渲完手上一帧，再重启 `out/v172-1080` 的调度，未丢帧。五台代码一致；它渲第 22 镜首帧（第 90 帧）256 秒，画面和亮度与邻帧相接。规格与另两台 mini 相同，只派轻镜头。
- 2026-12-28 01:50 M4 Pro 的 Mac mini（mac-mini-2，20 核显卡、64 GB）作为 `m4pro` 加入，分担最慢的第 12 镜。先试渲第 5 帧与 M4 Max 比对：没有一个像素差超过 20 灰阶，平均亮度相同，无黑角。同样先暂停、等手上一帧渲完再重启调度，未丢帧。试渲时发现 `mac_farm.py` 的送料清单漏了 `out/v141/tex`（旧机器早有，所以一直没暴露），已补。
- 三批共 852 帧于 02:32 收齐，0 报错。第 12 镜由 Studio（0–1）、M4 Max（2–73）、M4 Pro（74–95）分渲，M4 Pro 稳定后每帧约 105 秒，M4 Max 约 68 秒；交界处均色与别处邻帧差同量级。
- 源帧核验（对照 V17.1）：缺帧、重复帧、亮度台阶均无。闪点倍数：第 4 镜 1.06、第 5 镜 1.96、第 10 镜 2.7、第 11 镜 2.7、第 12 镜 1.2、第 16 镜 4.0、第 22 镜 7.9（总数 3923，仍很少）。各镜抽 12 帧画分布，落在水花、波纹、桨、船柱、墨迹和印章的边缘，墙面、天空、纸面没有成片噪点，判为画面内容本身在动，不重渲。

**V17.2 整片（现用）**：Studio `out/v172-film-1/v172-1080p.mp4`，SHA-256 `730370f044ee01a1ac5acbdea60b2916e4b3158a82e34214a0b33a14985bfe83`，1920×804、24 fps、3150 帧、131.25 秒，-23.1 LUFS、峰值 -2.1 dBFS，混音沿用 V16.0。合成脚本 `out/v172/film.sh`，核验 `out/v172/chk.sh`：解码通过，21 处硬切正确，只有片头片尾黑场有相同帧，音轨偏移 0 毫秒；与 V17.1 比只有第 4、5、10、11、12、16、22 镜变化。抽 18 帧目视通过；动态未连续观看，声音未听。用户 2026-12-28 授权提交、推送、发布 V17.2 并合并到 `main`；4K 未授权。

## V17.3：书屋案头也换成《兰亭序》，第 19 镜补尾流（2026-12-28）

用户看 V17.2 后指出：1:12（第 15 镜）案上的字明显不是《兰亭序》，也没有印；第 19 镜的船没有尾流。前一条是漏改：V17.2 只换了第 16 镜特写，前一镜全景里仍是旧的自拟诗。入口 `tools/v173_fix.py`（套在 `v172_fix.py` 外，`V173_OFF=scroll,eye,boat` 可逐项关闭）。

- 第 15 镜：旧诗纸、黄绢垫、两头卷轴撤掉，按第 16 镜手卷的毫米尺寸重建画心、绫边、卷轴和青玉镇尺，用同两张图像备料，正文 28 行全部展开。
  - 大小试过实长和 1.5 倍：屋里的书、砚、笔筒都比实物大五成左右，实长的手卷显得太小，用 1.5 倍。
  - 字起初几乎看不见。一是机位贴着桌面平视，抬高 0.24 米并略靠近；二是斜射日光在纸面反光发白，压低反光和纸色；三是细笔画远看与纸混成一片，墨和朱印按底色比值提浓（指数 2.2）。提浓、放大均为画面处理，不是原卷面貌。
- 第 19 镜：沿用第 4、22 镜的尾流做法。初版浪高 0.8，逆光下像一排平行直线；改为 0.5，浪峰做弯、做断，远处消得更快。
- 队列 `out/v173-1080`（第 15、19 镜各 144 帧）：07:52 开渲，08:44 收齐，0 报错。第 15 镜每帧 M4 Max 约 15 秒、M4 Pro 28 秒、Studio 36 秒；第 19 镜 M4 Max 25 秒。
- 源帧核验（对照 V17.2）：缺帧、重复帧、亮度台阶均无，闪点第 15 镜 18707 对 22146、第 19 镜 46475 对 46380，分渲交界无跳变。低清小样里第 19 镜闪点多十余倍，是 32 采样的柳枝噪点，1080p 已消失。

**V17.3 整片**：Studio `out/v173-film-1/v173-1080p.mp4`，SHA-256 `875f399823833b55385f3740b017dbdd147b6b87b73abd032555268f2a5ccd51`，1920×804、24 fps、3150 帧、131.25 秒，-23.1 LUFS、峰值 -2.1 dBFS，混音沿用 V16.0。合成脚本 `out/v173/film.sh`，核验 `out/v173/chk.sh`：解码通过，21 处硬切正确，只有片头片尾黑场有相同帧，音轨偏移 0 毫秒；与 V17.2 比只有第 15、19 镜变化。抽 8 帧目视通过；动态由用户审看，我未连续观看，声音未听。用户当日授权提交、推送、发布 1080p 并合并到 main；4K 未授权。

**V17.3 成片审看（2026-12-28）**　[审片记录](V173_REVIEW.md)及[逐镜对照页](v173-review/index.html)收录 11 处意见和 22 张对照图。核对了开场源帧裁幅和第 5 镜桨尖高度，未改动成片或启动渲染。

### V17.4（2026-12-28，按 docs/V173_REVIEW.md 的审片意见修改）

- 剪辑（不重渲）：第 1 镜取景窗上移，镜尾石顶不出框；第 3→4 镜完整大水法先停 18 帧（0.75 秒）再叠化；第 17 镜章名加贴笔画的暗边。混音 `out/v174/mix/mix4.wav` 只改喷泉尾声和第 5 镜桨声的时刻；旧脚本复现旧混音逐字节一致，新旧只在 15–18、23–28 秒有差别。
- 画面入口 `tools/v174_fix.py`（`V174_OFF` 可逐项关闭）：第 5 镜桨真正提出水面、水从叶尖滴落；第 6、19 镜荷叶分四类、柳冠加密；第 11 镜换机位避开水弧；第 12 镜水圈走样、时断时续（圈纹在 `v150_real.clear_water` 的水面材质里，不在 `V14 rings` 网格）；第 15 镜书架补层板、侧板；第 19 镜小岛和坡脚长草，平顶树换柳。
- 更正：V17.2 记的“桨入水、出水带起水花”不实。桨叶当时一直在水下 33–46 厘米，水滴是悬空的。第 4 镜仍是旧做法，水珠很小，未改。
- 渲染：`out/v174-1080` 六镜 744 帧，六台机器 17:53 启动、20:58 `collected`。第 5 镜约第 6–16 帧水线处有一道短白线，是旧场景的 `Fuhai hull` 平面泡沫圈在波谷露出；隐去后在 `out/v174-1080-05` 由三台 M1 mini 整镜重渲，成片用这一版，两队均勿重启。
- `tools/mac_farm.py` 加了 N 卡条目（`card`、`port`，每 20 秒查别人的计算进程）。sulab 19:01 四卡空闲，19:04 被 vLLM 服务占满，让卡，未出正片帧；`check` 在 Mac 和 N 卡上都跑通，派帧和让卡没有实跑。
- 成片 `out/v174-film-1/v174-1080p.mp4`，SHA-256 `0231c8f6d535f122d90045fb3f67a90f2228f5dd3f48072e41535ebadbd58426`。用户看过整片认可，同日授权提交并发布 V17.4（标签 `cycles-v174`）。

### V17.5（2026-12-28 至 29，行人衣摆与船夫裤子）

- 起因：用户说两人走路“几处衣服的摆动感觉有点故意，不自然”；看片时又问 25 秒处的裤子是不是当时船工的服饰。
- **衣摆的原因不在布料**。先试了六组布料参数（摩擦、质量、阻尼、抗弯、放宽下摆），摆动几乎不变。查驱动才发现：矮个那段动作捕捉骨盆左右侧倾 ±11 度（高个 ±5.7 度），袍子系在腰上，裙摆跟着像钟摆一样甩；矮个重心偏前，脚前伸 27、后伸 49 厘米，后腿每步把后摆顶出去再弹回。
- 改法（`tools/v152_walk.py` 的 `MILD`）：侧倾收到 .5／.36，高个骨盆扭转收到 .6，矮个骨盆后移 6 厘米，步幅再乘 .92；落脚时刻不变，脚步声不用重做。布料（`tools/v152_robe.py`）加重、加空气阻力、减摩擦。另试过减小抬脚、给下摆加余量，都没有用，未采用。
- 腰下动作再前后各平滑 2 帧，回弹才明显变慢；平滑会让小腿戳出袍子（最深 .9 厘米），所以把陷进腿里的布面推回腿外 9 毫米。新增 `poke` 穿模检查，两人整段为 0。
- 量度（旧→新，整段 172 帧）：裙摆左右甩动 高个 ±6.3→±4.6、矮个 ±9.9→±5.5 厘米；后摆回弹 97→58、111→53 厘米/秒。身体起伏的竖直速度峰 13→约 10、15→约 11 厘米/秒，没有变大。
- **裤子**：原来按腿形直接套出直筒，没有依据。文字资料没有找到园中驾船人的衣着，William Alexander 1814 年图册的正文也没有描述船工穿着，但图版 46、8、35、3 画出宽松多褶、膝下或脚踝收束的裤子。`tools/v175_fix.py` 改为本白宽裤、布带扎脚、灰蓝裹腿。先照图版 35 扎在膝下，第 5 镜成片只取到膝盖以下，仍像两根直筒，才改扎在小腿下部。
- 渲染：`out/v175-1080-13`（M4 Max，168 帧，每帧约 34 秒）、`out/v175-1080-21`（Studio，120 帧，约 48 秒）、`out/v175-1080-boat`（第 4 镜 M4 Max 约 18–20 秒、第 5 镜 Studio 约 31 秒，共 264 帧，55 分钟），0 报错。第 13 镜单帧亮点用 `v171_speck.py` 修了 35 帧，修后在 `out/v175/13`。
- 源帧核验：无缺帧、重复帧、亮度台阶。闪点（旧→新）第 4 镜 34020→34073，第 5 镜 315762→370522（推测是白裤与深色桨、船舱的反差），第 13 镜 29862→28010，第 21 镜 2283→1459。第 21 镜整幅均值低 13%–17%，是开了 `V140_CROP=1`、窗口外不渲；窗内比值 .994–1.000。
- 坑：第 4 镜要用 `tools/film9/`（水花材质），开新代码目录时只拷 `tools/*.py` 会缺它。远端是 zsh，变量里存的整条命令不会拆成多个词，检查脚本要用 bash 跑。
- 成片 `out/v175-film-2/v175-1080p.mp4`，SHA-256 `bf3c430407eb59c4781fba5ffc5d60372cc6c4521a8cd257605485161de3de32`，1920×804、24 fps、3150 帧、131.25 秒，-23.1 LUFS、峰值 -2.1 dBFS；解码通过，21 处硬切正确，音轨偏移 0；与 V17.4 比只有第 4、5、13、21 镜变化。第一版 `out/v175-film-1` 只换第 13、21 镜，保留。动态未连续观看，声音未听。用户 2026-12-29 授权提交、发布并合并到 main；4K 未授权。

### V17.6（2026-12-29，划桨、亭灯与廊下两人）

- 范围取自 V17.5 发布说明的已知不足：第 4 镜桨没有提出水面、第 19、22 镜旧裤子、第 20 镜第一盏灯不显眼、第 21 镜两人背影相似。入口 `tools/v176_fix.py`，套在 `v175_fix` 外。
- **划桨**：第 5 镜手在画外，柄端压得很低；这几镜看得见手，照搬会让手臂伸到臂长的 1.28 倍，改为提得小些，加屈膝俯身、下手握位上移，伸展回到 1 以内。
- **第一版动作突兀**：用户看低清小样指出第 22 镜“往下突然一下，不连贯”。提桨接在原来的急起曲线上，七帧里压下二十多厘米，桨柄加速度峰 16.2、头颈 15.5 m/s²。改成每桨一条 sin² 平缓曲线（`swell`），降到 2.4 和 2.9（V17.5 为 5.1 和 2.9）；叶尖最高出水约 8.7 厘米，出水占比 23%。三镜褂子缓存重算，用户认可。
- 第 22 镜桨在船的远侧，被船身挡住，把船夫和桨左右镜像到近侧，尾流的桨位同步翻转。
- **亭灯**（第 20 镜）：试过给灯加灯罩，亭柱反而不亮，未采用。改为加大点光、压低天光；灯一亮，天花绿漆最抢眼，只收掉绿比红多出的部分。调色同时改 `tools/v140_full_film.py` 的第 20 镜一项。
- **两人**（第 21 镜）：矮个前移到 3.4 米，高个背手（`v152_robe.py` 另解一份袖形，穿模检查 0 点）、灯亮时侧头抬头。均为艺术处理。
- 第 17 镜匾额查过：成片里只有十几像素宽，字认不出，不改画面；`tools/film16_17/README.md` 建议以后改用开源字体。
- 渲染：`out/v176-1080` 五镜 660 帧，14:42 开渲、18:09 `collected`，0 报错。每帧约：第 4 镜 M4 Max 20 秒；第 19 镜 M4 Max 28 秒；第 20 镜 Studio 130–230 秒、M4 Max 43 秒；第 21 镜 M4 Max 19 秒；第 22 镜三台 M1 mini 约 200 秒。
- 调度：`m4pro` 漏列进 `plan.json`，16:55 才发现；它没有第 20 镜的场景（2.5 GB），当时从 Studio 过去约 0.9 MB/s，要传 45 分钟，没有加。下一轮先送场景。`mini3` 在后台队列里 rsync 一直报 255，手工收帧正常，原因未查明，由另一条会话定时代收，没有丢帧。
- 源帧核验：无缺帧、重复帧、亮度台阶，第 20 镜两机交界（第 82、83 帧）无色差。闪点（旧→新）第 4 镜 34073→40791、第 19 镜 46489→47533、第 20 镜 1641→9712、第 21 镜 1459→1289、第 22 镜 3923→4800。第 20 镜的集中在亭子栏杆后，灯越亮越多，旧版同一处也有。（当时记作树叶在风里动，**有误**：这一镜草木是静止的，闪的是亭后石栏的采样噪点，原因和修法见 V17.7。）
- 成片 `out/v176-film-1/v176-1080p.mp4`，SHA-256 `966ff0ef424acb47bcfcd8e0d27f0ce0c9a1709bb842f1361500eefbfaac5423`，1920×804、24 fps、3150 帧、131.25 秒，-23.1 LUFS、峰值 -2.1 dBFS；解码通过，21 处硬切正确，音轨偏移 0；与 V17.5 比只有第 4、19、20、21、22 镜变化。动态未连续观看，声音未听。用户当日授权提交、推送、发布 1080p 并合并到 main；4K 未授权。

### V17.7（2026-12-29，傍晚到入夜三镜的灯光）

- 范围：V17.6 的两条已知不足（第 20 镜闪动、第 21 镜两人偏暗），加上 PR #19 二维精修里的暖黄灯笼和船夫侧脸，改在三维场景里做。PR 本身未合并。入口 `tools/v177_fix.py`，套在 `v176_fix` 外。
- **第 20 镜闪动的原因**：V17.6 误记成树叶被风吹动，实际这一镜草木静止，闪的是亭后石栏，单个像素逐帧在 50 到 170 之间跳。场景里 401 个材质都有发光节点（远处的空气色），开着光源树时它们全被当成光源抽样，两盏真灯很少抽中。把这些材质的 `cycles.emission_sampling` 设为 `NONE`，显色不变。整镜闪点 9712→86，Studio 每帧由 130–230 秒降到约 50 秒。真灯抽准后偏亮，灯的功率减半。
- **第 21 镜**：近处两对灯为了不让近柱发红，原来只亮灯罩、不投光，人背因此全黑。用灯光链接（`light_linking`）补一组只照人的点光，随各自那对灯点亮；第一次试得偏强，衣服像蒙了灰白，减弱并偏向一侧。灯罩发光改成正中亮、边缘暗；灯下点光原来正好在穗子里，还把灯罩底部照粉，改为不照灯罩、灯口和穗子，穗子另给小灯。
- **第 19 镜**：一盏只照头、颈、手和领口的面光，从脸的前方来，随船走；挡光的只算人和桨，不算船篷。
- 调度：`out/v177-1080` 三镜 384 帧，19:49 开渲、21:22 `collected`，0 报错。每帧约：第 19 镜 M4 Max 34 秒（搭场景先要四分钟），第 20 镜 Studio 50 秒，第 21 镜 M4 Pro 37 秒。
- M4 Pro 首次渲第 20 镜报错，缺脊兽素材 `out/v141/beast`，`tools/mac_farm.py` 的送料清单已补。它走中继线路，从 Studio 偶尔连接超时，过一两分钟自行恢复。
- 源帧核验：无缺帧、重复帧、亮度台阶，分渲交界无色差。闪点（旧→新）第 19 镜 47533→47700、第 20 镜 9712→86、第 21 镜 1289→936。
- 成片 `out/v177-film-1/v177-1080p.mp4`，SHA-256 `5a62977976f1c61a61f24c5b69c769144388135235891024c168a36cc79f76f2`，1920×804、24 fps、3150 帧、131.25 秒，-23.1 LUFS、峰值 -2.1 dBFS；解码通过，21 处硬切正确，音轨偏移 0；与 V17.6 比只有第 19、20、21 镜变化。动态未连续观看，声音未听。用户当日授权提交、推送、发布 1080p 并合并到 main；4K 未授权。

### V17.8（2026-12-30，建筑做旧与月夜岸坡）

- 起因：用户觉得园中建筑太新、不自然，看过第 10、11、18 镜静帧后同意推广；又指出 1:53 的岸坡太平整、没有花草。入口 `tools/v178_fix.py`，套在 `v177_fix` 外；岸坡在 `tools/v178_bank.py`。
- **做旧的尺度**：按“用了几十年、有人打理”，不是破败。挑檐遮住的地方积灰挂痕，雨淋得到的石面反而干净；琉璃逐片深浅，少数像补换过；铜件发暗，棱上露亮。没有史料依据，均为艺术处理。
- **远处要放粗减淡**：瓦缝、细点不足一个像素就会逐帧闪，按每镜建筑处一像素合多少米（`PX`）放宽。第 20 镜木作不动，褪色的亭柱在灯下会发橙。第 5、19、22 镜没有屋顶或只有逆光薄雾，第 13、14 镜原有旧色，都没改；第 17 镜是现成视频，也没有做旧。
- **第 23 镜岸坡改了三版**：
  - 第一版（`out/v178-film-1`）满坡随机撒草撒花，用户说“乱乱的，没有人行道”。
  - 第二版（`-film-2`）先测绘岸坡俯视图，再按离水约五米、绕开树干和岸灯选线，铺一条 225 米的石板主路和三条岔路，路边沿阶草收边，花和灌木成段靠着路内侧。但草坪仍是一丛丛隔着缝，用户说“像是麻麻点”。
  - 第三版（`-film-3`，发布）改成七万多片圆形短草互相搭着铺满，深浅只随大片地势变。
- 坑：
  - `scene.ray_cast` 每条射线逐个检查全场物体，几万条要十几分钟；把硬质构件并成一棵 `BVHTree` 再问，只要几秒。
  - 细草叶铺满后互相遮挡，月光被吃光，整片发黑：草叶关掉投影，另加透光（月亮在叶子背面）。
  - 路边花丛的碎白点不是花瓣，是宽叶面迎着月光的反光，改哑光才消失。
  - 灯脚下的橙花在暖灯下像着火，种高了又挡灯，投出一大团黑影，换成一小撮矮白花。
- 渲染：`out/v178-1080` 八镜 1106 帧，00:57 出首帧、07:29 `collected`；第 23 镜重渲两次，`out/v178-1080-23`、`-23b` 各 218 帧，各约一小时。三台（Studio、M4 Max、M4 Pro），0 报错。第 23 镜每帧约 M4 Max 31 秒、M4 Pro 49 秒、Studio 100 秒。
- 源帧核验：无缺帧、重复帧、亮度台阶。闪点（旧→新）第 4 镜 40791→41216、第 6 镜 429416→429743、第 10 镜 1162283→1147763、第 11 镜 1202334→1186947、第 12 镜 2084569→2091929、第 18 镜 54066→54376、第 20 镜 86→100、第 23 镜 4016→6543（原来是光坡，长了花草会多些细碎变化，集中在灯下）。
- 成片 `out/v178-film-3/v178-1080p.mp4`，SHA-256 `2e33a10f7b0fdc5af22a79e1f660f31d612e677df9af2d12a56c85b27d06e075`，1920×804、24 fps、3150 帧、131.25 秒，-23.1 LUFS、峰值 -2.1 dBFS；解码通过，21 处硬切正确，音轨偏移 0；与 V17.7 比只有上述八镜和第 24 镜开头的叠化变化。动态未连续观看，声音未听。用户当日授权提交、推送、发布 1080p 并合并到 main；4K 未授权。

### V17.9（2026-12-31，逐镜挑毛病）

- 起因：用户要求“继续挑片中毛病做下一版”。逐镜审 V17.8 成片，挑出仍像模型的地方，先出静帧和低清动态，用户同意后渲 1080p。入口 `tools/v179_fix.py`，套在 `v178_fix` 外。
- **石面竖条**（第 1、3、24 镜）：石料贴图按物体自己的朝向选投影面，坐标却取世界坐标，横放、斜放的石件选错了面，纹理被拉成竖条，像木板。先把朝向并进网格，两边对上；竖着拉长七倍的水痕噪声也像木纹，条石和池壁改成斑驳，雕件只收短。第 2 镜试过，新旧几乎无差别，沿用旧帧。
- **水面**：
  - 第 12 镜漂着的“碎纸”是镜头外补光板的倒影，改成只照水花、不映在水里。
  - 第 15 镜窗外的湖原是一块自发光的薄荷绿平板，换成按菲涅耳反射的深色湖水，对岸错落补柳。
  - 第 19 镜几块方方的死白光斑是落日穿过亭柱投到水面的反光，水面单独用一盏同方向、放大减弱的太阳，再加一层横着的细浪。
  - 第 22 镜尾流打弯打断，远岸空处补柳和矮丛。
- **灯光**：第 20、21 镜灯下朱漆收饱和、收暗；第 21 镜灯亮前补一点只照人的暮色，灯照在背上的减到六成。
- **远景**：第 23 镜远处三万多棵阔叶树用的是简化件，叶子只剩六分之一，看着满是枯枝，换回同一棵树的中景件；殿后墙的黄瓦压顶映天光像灯管，压暗。
- 坑：
  - 第 22 镜尾流打弯后，船尾一道细浪正好把月光直射进镜头，成了一粒跟着船走的白点；月光不照水面后消失，水面明暗本来就来自天光倒影。
  - 裁切渲染（`V140_CROP=1`）的静帧窗外是黑的，拿整幅亮度去比旧版会得出“变暗”的假象，要只比窗内。
  - 第 19 镜闪点增到 2.4 倍，但多出的全在水面，水面以上几乎不变，相邻帧相关性 0.73–0.75 与旧版相同，是连贯的波纹，不是噪点。
- 渲染：`out/v179-1080` 十镜 1478 帧，07:12 开渲、14:02 `collected`（Studio 时间），三台（Studio、M4 Max、M4 Pro），0 报错。`tools/mac_farm.py` 的 plan 新增 `envs`，可按镜头追加环境变量，遗址三镜用它关裁切。每帧约：第 12 镜 M4 Max 115 秒，第 19 镜 M4 Max 44 秒，第 20、15 镜 Studio 53、37 秒，第 3 镜 Studio 100 秒，第 21、23、24 镜 M4 Pro 38、50、45 秒，第 1、22 镜 M4 Max 25、22 秒。
- 源帧核验：无缺帧、重复帧、亮度台阶，分渲交界无色差。闪点（旧→新）第 1 镜 27330→27377、第 3 镜 4268→4283、第 12 镜 209 万→215 万、第 15 镜 19108→19019、第 19 镜 47700→114905、第 20 镜 100→92、第 21 镜 936→1239、第 22 镜 4800→4674、第 23 镜 6543→6469、第 24 镜 622→598。整幅亮度第 12、22 镜约低 6%，第 19 镜约高 8%，其余在 6% 以内。
- 成片 `out/v179-film-1/v179-1080p.mp4`，SHA-256 `ac38ce00f5e72de29b5639f3c6a02713bbe368f804c75b22f7026249089cf4af`，1920×804、24 fps、3150 帧、131.25 秒，-23.1 LUFS、峰值 -2.1 dBFS；解码通过，21 处硬切正确，音轨偏移 0；与 V17.8 比只有上述十镜变化，其余 14 镜逐字节相同。动态未连续观看，声音未听。用户当日授权提交、推送、发布 1080p 并合并到 main；4K 未授权。

### V18.0（2026-12-31，五镜精修）

- 起因：V17.9 发布后继续挑毛病，用户选定第 4、5、8、14、19 镜，先出静帧和低清动态，自查通过后渲 1080p。入口 `tools/v180_fix.py`，套在 `v179_fix` 外。
- **第 4 镜檐口**：一排白齿是琉璃滴水的立面整排把太阳反进镜头。朝下和竖直的釉面加糙、去掉清漆层。第 18 镜试过不用，那里去掉反光反而发闷。
- **第 5 镜裤子**：原来的褶是按公式起伏的，像硬壳。改成两条直筒布做布料解算，上口跟腿、下口攒进扎带。网格太细会揉成碎褶，像皱纸，所以用 44×48 的粗网格、加大抗弯，再插成密网格。背景虚得认不出，试过收光圈：f/7.1 水面闪点翻倍，f/4 没清楚多少、闪点仍多四成半，照旧用 2.2。
- **第 8 镜水珠**：原来一样白、一样实，像撒米；按颗随机定透明度。第 7–9 镜不经 `v140_previs.setup`，要挂在 `v141_dashuifa.install` 后面才生效。
- **第 14 镜**：柱旁像枯枝的白线是雀替描边，用了石头的灰白，改旧金。**第 19 镜**：亭子宝顶也是石色，逆光发蓝，改黄琉璃色；水面细浪的起伏从 .030/.006 收到 .019/.004。两处颜色均为推定，待核。
- 坑：低清（960 宽、48 采样）的闪点数不能直接和 1080p、128 采样的旧帧比，第 14、19 镜低清多出数倍，渲成 1080p 后与旧版持平或更少；第 19 镜细纹低清看着弱约两成，1080p 实测只弱约 8%。
- 渲染：`out/v180-1080` 五镜 546 帧，17:15 开渲、21:28 `collected`（Studio 时间），Studio 和 M4 Pro 两台，0 报错；M4 Max 上有用户的本地模型，全程 `pause-max`。每帧约：第 5、4、14 镜 Studio 33、51、61 秒，第 8、19、4 镜 M4 Pro 46、58、31 秒。
- 源帧核验：无缺帧、重复帧、亮度台阶，第 4 镜两台分渲的交界无色差。闪点（旧→新）第 4 镜 41216→37548、第 5 镜 370522→388747（多在裤子一带）、第 8 镜 410 万→369 万、第 14 镜 666→653、第 19 镜 114905→96750。整幅亮度都在 2% 以内。
- 成片 `out/v180-film-1/v180-1080p.mp4`，SHA-256 `445a01063c204bd31bff5c8f82d07f0e6c1cf96ea87d78d9c46b3f07bc7eb85a`，1920×804、24 fps、3150 帧、131.25 秒，-23.1 LUFS、峰值 -2.1 dBFS；解码通过，21 处硬切正确，音轨偏移 0；与 V17.9 比只有上述五镜变化。动态未连续观看，声音未听。用户当日授权提交、推送、发布 1080p 并合并到 main；4K 未授权。

### V18.1（2027-01-01 至 01-02，海晏堂三镜，并入 V18.2）

- 第 10 镜改用 PR #29 第一版（提交 `e09fca4`）的正面远景、石色、树木和水弧落点，第 11、12 镜跟上同一套石色和池水。入口 `tools/v181_west.py`，第一版模块放在 `tools/v181_shot10/`。
- 与第一版不同的三处：瓦面由孔雀蓝改回绿釉；没有依据的团花、卷草、高瓶不加；阳光由西北翻到西南，海晏堂西面不会在 36 度高处受西北来的日光。
- 坑：PR 合并后 `tools/` 下同名模块已是改过的版本，各脚本导入时又都把自己的目录插到 `sys.path` 最前，靠目录顺序会取错版本，入口里改成按模块名指定文件。
- 渲染 `out/v181-1080-west` 三镜 360 帧，M4 Max 和 M4 Pro，23:38 开渲、次日 03:22 `collected`。成片 `out/v181-film-1/v181-1080p.mp4`，SHA-256 `c9ad64931ad364be7e8c328e46deb48d0ec33a41d55517eafb11c04a9374b0bf`，只有第 10–12 镜与 V18.0 不同。未提交、未发布。

### V18.2（2027-01-02，按审片意见改九镜）

- 起因：用户要求用 Claude API 看 V18.1 的静帧审片，逐条核对后留下 9 处，用户要求全部改。入口 `tools/v182_fix.py`，套在 `v171_fix`（第 7 镜）、`v181_west`（第 10–12 镜）、`v180_fix`（其余）外；调色和字幕在 `tools/v140_full_film.py`。
- **第 7 镜水**：原来是管子沿正弦线扭，合焦后像弯钩。改成每小段水各按初速飞，出口抖动带到下游成为起伏，粗细不匀沿程放大、断开，再甩出水珠。第一版散丝太多，连成玻璃带，减丝、降抖动频率、加大水珠后才像水。
- **第 11 镜羊首石像**：右手直伸、左袖空着又露一只手。借虎首石像的拢手袍子左右翻转，补内衬。
- **第 15 镜书**：换线装册与函套。书皮起先被书芯顶穿，改为贴着书芯顶面；旧书的订线是曲线对象，隐藏时要把 `CURVE` 一并算上。
- **第 20 镜**：台基转角两面没接上，移到斜接交点。**第 21 镜**：加廊外暮色和近灯照背，曝光加 .55 档。**第 23 镜**：细杆白球换成木架六角绢灯。
- **剪辑**：第 10–12 镜调暖，接第 9 镜石色；第 18 镜只染冷灰的亮处，屋瓦照旧；第 10 镜“正午”字下加深。
- 未照改：第 22 镜“空撑船”是误判；蛇首、兔首形制无可靠来源，列待核；第 9、10 镜机位保留。
- 渲染 `out/v182-1080` 六镜 806 帧，09:11 开渲、12:45 `collected`（Studio 时间），Studio、M4 Max、M4 Pro 三台，0 报错。每帧约：第 7 镜 M4 Max 28 秒，第 21 镜 M4 Max 19 秒，第 20 镜 M4 Max 22 秒，第 15 镜 Studio 37 秒，第 11 镜 M4 Pro 107 秒，第 23 镜 Studio 91 秒。
- **坏帧**：第 21 镜第 44–52 帧第二对灯笼整个不亮，第 53 帧自己恢复。同一进程第 40 帧起渲，日志无报错，低清小样和重渲都正常，属偶发。整幅亮度台阶只有 0.88，逐块与低清小样比则差 160–178 灰阶，其余帧不超过 15。补渲 `out/v182-1080-21b`（第 43–53 帧），首尾两帧与原帧最大差 4、8 灰阶。以后收齐后要做逐块比对，不能只看整幅亮度。
- 源帧核验：无缺帧、重复帧，尺寸一致。每帧闪点均值（旧→新）第 7 镜 37221→31234、第 10 镜 9844→393（换成远景）、第 11 镜 7757→7729、第 12 镜 9288→9771、第 15 镜 105→107、第 20 镜 0→0、第 21 镜 9→27、第 23 镜 13→12；第 21 镜变多是画面提亮所致，数量仍很少。
- 成片 `out/v182-film-2/v182-1080p.mp4`，SHA-256 `83a345381b8366aff226d5de6cd4a6c0df186c7abfe541109cfb2b945ac761f6`，1920×804、24 fps、3150 帧、131.25 秒，-23.1 LUFS、峰值 -2.1 dBFS；解码通过，21 处硬切正确，音轨偏移 0；与 V18.1 比只有第 7、10、11、12、15、18、20、21、23 镜和第 24 镜开头的叠化有变化。第一版 `out/v182-film-1` 含坏帧，不用。动态未连续观看，声音未听。用户当日授权提交、推送、发布 1080p 并合并到 main；4K 未授权。
