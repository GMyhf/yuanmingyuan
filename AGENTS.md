# GPU 协同计算

**长期规则（用户再次确认）：有任务时，sulab 每 20 秒、M4 Max 与 Mac Studio 每 60 秒检查，空闲 N 卡优先，直到帧汇集完成。** 准备或视觉复核间隙也保留监测，尚无可派发帧时记录原因。核对实际 GPU 负载、计算进程、已完成帧、待算帧及同步状态；机器提前完工或有空闲卡时，主动按最近速度、启动和传输成本评估能否缩短总工期。能提速就分担已授权任务，无需等用户再次提醒。先确认原队列释放待分配帧，再派发并核验首帧与回传；不可抢占别人的任务、重复计算或把连接失败当空闲。没有可分工作或调度开销超过收益时记录原因。新版本须更新检查器的任务清单并启动，不能沿用旧版完成标记。

本项目的批量渲染和可拆分的 GPU 计算由下列机器并行承担。各台 Mac 主动分担任务，无需等 sulab 满载才加入。

- **sulab**：5 × RTX 4090 D（每卡 48 GB；2026-12-28 只认出 4 张），优先使用空闲卡。共享机器，V4 已获授权使用全部空闲卡；新任务按用户约定先确认授权。每 20 秒复查，镜头中途也可加入。检查计算进程、显存和利用率，不能只看瞬时 0%。若其他任务进入，完成当前帧后让卡，不停止他人进程。
- **flightmacbook-pro**：M4 Max，128 GB，承担长时间 Metal 渲染、帧同步、合成和解码检查。可通过 `ssh sulab` 直连。
- **hongfeimac-studio**：M1 Ultra，64 GB，以低优先级（`nice -n 12`）参与渲染，兼顾日常使用，接收成片。
- **mac-mini-2**：M4 Pro、20 核显卡、64 GB，2026-12-28 加入渲染组，机器表里叫 `m4pro`。能渲重镜头（第 12 镜同一帧与 M4 Max 比对，无一像素差超过 20 灰阶）。用户日常在用，以低优先级渲染；与 Studio 不在同一局域网，送料约 8 MB/s，首帧另有约两分半的显卡程序编译。
- **macmini-m1-2020**、**macmini-with-disks**：各为 M1 八核显卡、16 GB，2026-12-26 起可用。比 Studio 慢约五倍，只派轻镜头。
- **macmini-cnn**（CNN的Mac mini）：M1 八核显卡、16 GB，2026-12-27 加入，机器表里叫 `mini3`，同样只派轻镜头。没接 Tailscale 时只能从 Studio 经局域网登录（Studio 别名 `macmini-cnn`）。

sulab、M4 Max、Studio 的独立 Blender 统一用各自项目目录下的 `toolchain/blender/blender`（5.2.5 LTS，与 `bpy` 同版）。sulab 的 `out/v1219`、`out/v1220` 里的 4.5.x 只为复现当时的流体缓存保留，新任务不用。

按镜头或帧段分工，避免重复派发。保留已完成帧，断点续渲。分别核对各机实际出帧和回传情况；汇报进度按唯一镜头和帧号计数，不重复计算副本。

## 四台 Mac 渲染（用户 2026-12-26 要求固定下来）

用户说“四台 Mac 渲染”，指 M4 Max、Mac Studio 和两台 Mac mini 一起渲（机器表后来又加了 `mini3` 和 M4 Pro 的 `m4pro`，plan 不写 `machines` 时它们也参加，共六台）。统一用 `tools/mac_farm.py`，在 **Studio 的仓库根目录**运行，由它单一调度；不要再手工分帧、手工收帧。机器表在 Studio `out/farm.json`（含登录名和地址，不入库，格式见脚本开头）。

1. **建目录**：新目录 `out/<版本>-1080/`，把代码冻结到 `code/`，写 `plan.json`。`light` 列出可给 Mac mini 的镜头；第 10、11 镜写进 `ban` 的 `studio`（墙面会渲出黑角）。
2. **体检**：`python3 tools/mac_farm.py check <目录>`。显卡占用会读到旧数，还要看是谁的进程。M4 Max 上若有用户的本地模型在跑，先建 `pause-max` 并告诉用户，不停它；连不上的机器告诉用户，其余照常开渲。
3. **送料**：`python3 tools/mac_farm.py deploy <目录>`，看到“各台代码一致”才往下走。
4. **试一帧**：新改过的镜头先出首、尾帧，看过再整镜渲；第一次派给 Mac mini 的镜头，先在它上面单渲一帧，看用时和内存。
5. **开渲**：`nohup nice python3 -u tools/mac_farm.py run <目录> > <目录>/queue.log 2>&1 &`。核对四台都出了首帧，再报预计完工时间。它每 60 秒收帧，收齐生成 `collected`；报“未齐”时查 `log/`，修好后重新 `run` 会接着补。
6. **让出**：某台要用显卡，就在目录里建 `pause-studio`、`pause-max`、`pause-m4pro`、`pause-mini1`、`pause-mini2` 或 `pause-mini3`，那台渲完手上一帧即停；删掉恢复。
7. **收齐后**：逐镜核验缺帧、重复帧、尺寸、闪点，并查整幅亮度有没有持续跳变（Studio `out/v170-1080-day2/chk/step.py`；连渲五十帧以上的进程两次出过坏帧：日光或水珠变黑、日志不报错；脚本已改为每 40 帧换新进程，仍会出：V18.2 第 21 镜有 9 帧灭了一对灯笼，整幅亮度只差 0.9，要与低清小样逐块比对才看得出来），多台分渲的镜头另查交界处颜色；然后在 Studio 合成并检查。成片不传回 A5。

- **速度参考**（1080p、128 采样，每帧）：M4 Max 第 3 镜约 23 秒、第 5 镜 13 秒；Studio 第 5 镜约 32 秒、第 13 镜 79 秒；大水法第 7–9 镜 M4 Max 21–30 秒、Studio 90–160 秒；Mac mini 第 5 镜约 130 秒、第 16 和 22 镜约 190 秒；V17.4 各镜用时见 [HARDWARE.md](docs/HARDWARE.md)。两台 Mac mini 合起来大约只缩短一成工期，不必为等它们推迟开渲。
- **Mac mini 能渲哪些**：第 5、16、22 镜已实测；第 15 镜场景相近，未测。大水法第 7–9 镜试过，太慢，不派；其余场景大，16 GB 不够稳妥，不派。
- **大水法第 7–9 镜**：由 M4 Max 主渲，帧号用 film9 时间线（108–191、192–263、240–335），plan 里写成 `[起, 止]`。
- **`V140_CROP=1`**（只渲成片窗口，省约两成）不能用于取景窗会移动的第 3、9 镜；遗址第 1、24 镜随第 3 镜一起不开。与别的镜头同一轮渲时，在 plan 的 `envs` 里按镜头关掉，如 `{"3": "V140_CROP=0"}`。
- **加 N 卡**：经用户同意后，另存一份机器表，每张空闲卡写一项（带 `card`、`port`），plan 里用 `farm` 指过去；脚本每 20 秒查一次别人的计算进程，有就让卡。`check` 已跑通，派帧和让卡还没有实跑，首次使用要盯着。
- 这套规则只管怎么渲。渲哪些镜头、整片合成、提交、发布，仍按下面的“授权”逐次确认。

## 跨版本约束（摘自制作流水）

- **不重复启动**：已有 `collected`、`finish.done` 或 `watch/done` 的队列均已结束，不重启、不沿用旧完成标记。恢复前先核对三机旧 worker 已退出，并同步已有帧；SSH 失败不等于进程退出。
- **不覆盖**：`out/<版本>/code` 冻结快照、流体缓存、资产和已出帧都保留。新试验用新目录、新任务清单、新巡检和新完成标记。
- **调度**：只用 Mac 时见上节；含 sulab 时入口为 `tools/v83_queue.py --review <目录>/plan.json`，由 Studio 单一调度，每个 worker 一次只领一帧。先给不同的空闲物理卡派首个进程；按 `MemAvailable`、进程 RSS 和加载预留限制并发，默认 sulab 最多 2 个 worker、每个预留 27 GiB、主机留 24 GiB，放宽须写进该轮 plan。尾段冷启动不划算时不派。
- **计数**：只按唯一镜头和帧号统计，复用帧、回传副本、局部裁切、低分辨率试样不计入正片。
- **验收**：技术校验（解码、帧数、时间戳、音轨、SHA）不等于视觉通过。局部裁切不能替换正片源帧；先看静帧，再做短动态，视觉通过后才整片补渲。
- **授权**：整片渲染、发布、推送、发邮件分别需要用户明确授权，前一版的授权不延续到下一版。
- **考证**：来源不足的分期、形制登记为待核，不直接改模型；推演内容须标明。
- 密钥不得入库。

## 当前状态

V18.2 已于 2027-01-02 发布 1080p 版（标签 `cycles-v182`），见 [发布说明](docs/V182_RELEASE.md)、[分镜](docs/V140_STORYBOARD.md) 和 [音效来源](docs/V140_SOUND.md)。上一版 V18.0（`cycles-v180`）见 [发布说明](docs/V180_RELEASE.md)；V17.9（`cycles-v179`）见 [发布说明](docs/V179_RELEASE.md)；V17.8（`cycles-v178`）见 [发布说明](docs/V178_RELEASE.md)；V17.7（`cycles-v177`）见 [发布说明](docs/V177_RELEASE.md)；V17.6（`cycles-v176`）见 [发布说明](docs/V176_RELEASE.md)；V17.5（`cycles-v175`）见 [发布说明](docs/V175_RELEASE.md)；V17.4（`cycles-v174`）见 [发布说明](docs/V174_RELEASE.md)；V17.3（`cycles-v173`）见 [发布说明](docs/V173_RELEASE.md)；V17.2（`cycles-v172`）见 [发布说明](docs/V172_RELEASE.md)；V17.1（`cycles-v171`）见 [发布说明](docs/V171_RELEASE.md)；V17.0（`cycles-v170`）见 [发布说明](docs/V170_RELEASE.md)；V16.0（`cycles-v160`）见 [发布说明](docs/V160_RELEASE.md)；V15.2（`cycles-v152`）见 [发布说明](docs/V152_RELEASE.md)；V15.0（`cycles-v150`）见 [发布说明](docs/V150_RELEASE.md)；V14.2（`cycles-v142`）见 [发布说明](docs/V142_RELEASE.md)；V14.1（`cycles-v141`）见 [发布说明](docs/V141_RELEASE.md)；V13.62（`cycles-v1362`）含 4K 与解说。

V14.2 只改第 13、19、21、22 镜，成片 `out/v142-1080-film/v142-1080p.mp4`，发布件在 Studio `out/v142-release`；`out/v142-1080`、`out/v142-previs` 已 `collected`，勿重启。没有待渲染任务。sulab 于 2026-12-24 凌晨显卡驱动卡死（CUDA 初始化失败、4 号卡利用率读不出），再用前先测 CUDA。V14.1 发布的是第四版整片 `out/v141-1080-film-4/v141-1080p.mp4`，发布件在 Studio `out/v141-release`；前三版 `out/v141-1080-film`、`-film-2`、`-film-3` 保留。`out/v141-1080`、`out/v141-fix3`、`out/v141-fix4` 均已 `collected`，勿重启。本轮用户限定 sulab 只用 1 张空闲卡，任务已结束；下一轮用卡重新确认。`out/v140-1080`、`out/v140-fix-short` 均已 `collected`，勿重启。4K 只测过速度，见 RENDER_LOG 末尾；4K 静帧、整片渲染与发布均未授权。

V15.0 只改海晏堂第 10–12 镜，成片 `out/v150-1080-film/v150-1080p.mp4`，发布件在 Studio `out/v150-release`；`out/v150-10`（旧版水柱）、`out/v150-seq`、`out/v150-1080` 均已 `collected`，勿重启。海晏堂墙面有重合面，Studio 会渲出黑角，第 10、11 镜只用 M4 Max，见 RENDER_LOG 末尾。

V15.1 只改第 13 镜，定稿 `out/v151-1080-film-2/v151-1080p.mp4`，未单独发布，并入 V15.2；`out/v151-seq`、`out/v151-1080` 均已 `collected`，勿重启。

V15.2 只改人物动作（第 13、21 镜行人，第 4、5、19、22 镜船夫），成片 `out/v152-1080-film/v152-1080p.mp4`，发布件在 Studio `out/v152-release`；`out/v152-seq`、`out/v152-people`、`out/v152-1080` 均已 `collected`，勿重启。

V15.3 改镜头衔接、字卡、片尾，第 5、22 镜调色（B 档），第 13、21 镜换新步态重渲，全片 135 秒。成片 `out/v153-film-3/v153-1080p.mp4`，未单独发布，并入 V16.0；前两版 `out/v153-film`、`-film-2` 保留。`out/v153-walk`、`out/v153-1080` 均已 `collected`，勿重启。

V16.0 按 V15.3 挑出的毛病改剪辑、混音和第 4、5、6、11、16–20、22、23 镜的模型，并把园中一日统一为盛夏晴天，见 RENDER_LOG 末尾。成片 `out/v160-film-3/v160-1080p.mp4`（131.25 秒、3150 帧），发布件在 Studio `out/v160-release`；前两版 `out/v160-film-1`、`-film-2` 保留。`out/v160-1080` 已 `collected`，`out/v160-1080-05`、`out/v160-1080-11` 已完成，勿重启。没有待渲染任务。

V17.0 把大水法的写实做法用到第 4、5、6、11、14、15 镜，第 1、3、24 镜石件落座，第 13、14 镜改晴天，第 16 镜桌面压深，入口 `tools/v170_look.py`。成片 `out/v170-film-2/v170-1080p.mp4`，发布件在 Studio `out/v170-release`；第一版 `out/v170-film-1` 保留。`out/v170-1080`、`out/v170-1080-05`、`out/v170-1080-ruin`、`out/v170-1080-day2` 均已 `collected`，`out/v170-1080-day` 作废，勿重启。

V17.1 修 V17.0 列出的已知不足（第 4、5、7、8、9、11、13 镜），放慢第 19、22 镜行船并让开荷丛，第 16、17 镜换成 PR #11 的画面，入口 `tools/v171_fix.py`。成片 `out/v171-film-3/v171-1080p.mp4`，发布件在 Studio `out/v171-release`；`out/v171-film-1` 不完整、`out/v171-film-2` 已被取代，都不用。`out/v171-1080`、`out/v171-1080-row` 均已 `collected`，`out/v171-1080-08` 已完成，勿重启。没有待渲染任务。

V17.2 重做海晏堂第 10–12 镜的水，给第 4、5、22 镜行船加尾流和桨花，第 16 镜诗卷换成《兰亭序》神龙本，入口 `tools/v172_fix.py`、`tools/film16_17/lanting.py`。成片 `out/v172-film-1/v172-1080p.mp4`，发布件在 Studio `out/v172-release`。`out/v172-1080`、`out/v172-1080-boat` 均已 `collected`，`out/v172/ink` 已完成，勿重启。第 12 镜重，Studio 一帧要六七分钟，只派 M4 Max 和 M4 Pro。

V17.3 把第 15 镜案头也换成《兰亭序》手卷，第 19 镜行船补尾流，入口 `tools/v173_fix.py`。成片 `out/v173-film-1/v173-1080p.mp4`，发布件在 Studio `out/v173-release`。`out/v173-1080` 已 `collected`，勿重启。

V17.4 按 `docs/V173_REVIEW.md` 改第 1、3→4、17 镜的剪辑和第 5、6、11、12、15、19 镜的画面，入口 `tools/v174_fix.py`，混音 `out/v174/mix/mix4.wav`，剪辑代码 `out/v174/cut`。成片 `out/v174-film-1/v174-1080p.mp4`，发布件在 Studio `out/v174-release`。`out/v174-1080`（其中第 5 镜已作废）、`out/v174-1080-05` 均已 `collected`，勿重启。审片意见里第 13、20、21 镜留待下一版。没有待渲染任务。

V17.5 改第 13、21 镜两人的骨盆侧倾、步幅和袍子（`tools/v152_walk.py`、`v152_robe.py`，`V175_OFF=1` 退回 V17.4），第 4、5 镜船夫的裤子（`tools/v175_fix.py`，`V175_FIX_OFF=trousers` 可关）；袍子缓存 `out/v175/robe-final`，剪辑和混音沿用 V17.4。成片 `out/v175-film-2/v175-1080p.mp4`，发布件在 Studio `out/v175-release`；第一版 `out/v175-film-1`（旧裤子）保留。`out/v175-seq13`、`out/v175-seq21`、`out/v175-1080-13`、`out/v175-1080-21`、`out/v175-1080-boat` 均已 `collected`，勿重启。

V17.6 改第 4、19、22 镜划桨（桨平缓提出水面、船夫全换宽裤，第 22 镜人和桨换到近侧）、第 20 镜亭灯、第 21 镜两人（矮个在前、高个背手看灯），入口 `tools/v176_fix.py`（`V176_OFF=oar,lamp,pair` 可逐项关）。缓存 `out/v176/robe`、`out/v176/coat2/rower.npz`（同目录旧的 `out/v176/rower.npz` 动作突兀，作废），混音沿用 V17.4。成片 `out/v176-film-1/v176-1080p.mp4`，发布件在 Studio `out/v176-release`。`out/v176-1080` 及低清 `out/v176-seq`、`-seq2`、`-seq19`、`-seq219` 均已 `collected`，勿重启。

V17.7 改第 19 镜船夫侧脸受光、第 20 镜石栏闪动、第 21 镜灯笼颜色和两人背光，入口 `tools/v177_fix.py`（`V177_OFF=silk,back,face,quiet` 可逐项关），剪辑、混音和缓存沿用 V17.6。成片 `out/v177-film-1/v177-1080p.mp4`，发布件在 Studio `out/v177-release`。`out/v177-1080`、`out/v177-seq` 均已 `collected`，勿重启。方壶胜境场景（第 17、18、20 镜）的材质都带发光节点，不关掉它们的光源抽样，灯下会闪、每帧慢约四倍，见 RENDER_LOG。

V17.8 给第 4、6、10、11、12、18、20 镜的建筑做旧（`tools/v178_fix.py`，`V178_OFF=tile,wood,gold,stone,cornice,window,bronze,bank` 可逐项关），重做第 23 镜岸坡：草坪、石板路、花丛（`tools/v178_bank.py`），剪辑、混音和缓存沿用 V17.6。成片 `out/v178-film-3/v178-1080p.mp4`，发布件在 Studio `out/v178-release`；前两版 `out/v178-film-1`（岸上随机撒草、无路）、`-film-2`（草坪有麻点）保留。第 23 镜用 `out/v178-1080-23b`，`out/v178-1080`、`out/v178-1080-23` 里的第 23 镜作废。以上目录及低清 `out/v178-seq`、`-seq23`、`-seq23b` 均已 `collected`，勿重启。

V17.9 改第 1、3、12、15、19–24 镜的石纹、水面、窗外湖景、灯光和远景树木，入口 `tools/v179_fix.py`（`V179_OFF=lake,brush,lamp,dusk,glare,glitter,horizon,glint,grove,streak` 可逐项关），剪辑、混音和缓存沿用 V17.6。成片 `out/v179-film-1/v179-1080p.mp4`，发布件在 Studio `out/v179-release`。`out/v179-1080` 已 `collected`，勿重启。

V18.0 改第 4 镜檐口滴水、第 5 镜船夫裤子（布料解算，缓存 `out/v180/legs.npz`，用 `V180_LEGS` 指过去）、第 8 镜水珠、第 14 镜雀替描边、第 19 镜波光和宝顶，入口 `tools/v180_fix.py`（`V180_OFF=drip,cloth,bead,bracket,calm,finial` 可逐项关），剪辑、混音和缓存沿用 V17.6。成片 `out/v180-film-1/v180-1080p.mp4`，发布件在 Studio `out/v180-release`。`out/v180-1080` 及低清 `out/v180-seq`、`-seq-s`、`-seq2` 均已 `collected`，勿重启。

V18.1 换海晏堂第 10–12 镜的石色、瓦色和池水，第 10 镜用 PR #29 第一版的正面远景，入口 `tools/v181_west.py`（`V181_OFF=sun,green,match` 可逐项关），第一版模块单独放在 `tools/v181_shot10/`，不要和 `tools/` 下同名的现行版混用。成片 `out/v181-film-1/v181-1080p.mp4` 未单独发布，并入 V18.2；`out/v181-1080-west` 已 `collected`，勿重启。

V18.2 改第 7 镜近景水、第 11 镜羊首石像、第 15 镜书、第 20 镜台基转角、第 21 镜暮色和背光、第 23 镜岸灯，第 10–12、18 镜另在剪辑里调色，入口 `tools/v182_fix.py`（`V182_OFF=water,goat,books,corner,rim,lamp` 可逐项关），混音和缓存沿用 V17.6，第 5 镜裤子缓存沿用 V18.0。成片 `out/v182-film-2/v182-1080p.mp4`，发布件在 Studio `out/v182-release`；第一版 `out/v182-film-1` 第 21 镜有 9 帧坏帧，不用。第 21 镜第 44–52 帧取自 `out/v182-1080-21b`，其余取自 `out/v182-1080`；两目录及低清 `out/v182-seq` 均已 `collected`，勿重启。没有待渲染任务。

## 历史记录

各版本的入口、分工、日志路径和结论在 [docs/RENDER_LOG.md](docs/RENDER_LOG.md)，**按版本号检索，不必通读**，例如 `grep -n '^V12.18' docs/RENDER_LOG.md`。新一轮的过程记录追加到该文件末尾；本文件只更新通用规则和当前状态。
