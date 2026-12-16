# GPU 协同计算

**长期规则：有可拆分的 GPU 任务时，启动任务同时启用三机定时复查，每 60 秒检查 sulab、M4 Max、Mac Studio，直到帧汇集完成。** sulab 仍每 20 秒动态检查各卡。核对实际 GPU 负载、计算进程、已完成帧、待算帧及同步状态；机器提前完工或有空闲卡时，主动按最近速度、启动和传输成本评估能否缩短总工期。能提速就分担已授权任务，无需等用户再次提醒。先确认原队列释放待分配帧，再派发并核验首帧与回传；不可抢占别人的任务、重复计算或把连接失败当空闲。没有可分工作或调度开销超过收益时记录原因。新版本须更新检查器的任务清单并启动，不能沿用旧版完成标记。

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
