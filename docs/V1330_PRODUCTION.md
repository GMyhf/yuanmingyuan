# V13.30 选定方案完整4K生产

2026-12-17，用户在明确“下一步是该选片方案的完整4K生产”后要求 **begin the next step**。据此记录为选定方案的生产授权，不再重复索要同一许可；未宣称用户逐帧播放，release发布仍未授权。

## 已启动

- 23:13启动独立 `out/v1330-film`，launchd一次性服务 `org.yuanmingyuan.v1330.run`。运行于会话之外；Studio与M4仅在任务运行期间用caffeinate防空闲休眠，不更改电源偏好。
- 实际新增 **1246张**4K/64spp帧；复用8张精确对应已审快照/分辨率/采样设置的4K静帧，以及1002张完整既有源帧。1254张更新场景帧与1002张旧帧共2256张，开场重叠36帧，成片2220帧、24fps、92.5秒。
- code/13、16、4逐文件复制自V13.27-final；code/11、91自V13.28-final；code/92自V13.29。各镜头使用对应revision开关，避免重新拼接未审核的混合场景。
- 两远端的13个场景输入SHA与本地一致；1239份场景代码文件的部署SHA一致；seed-reuse.json登记8张样片。

## 三机与监控

sulab空闲N卡优先，当前遵循单卡单进程、最多2个Linux worker、每新进程至少27GiB加载预留、主机留24GiB的既有保护。两台Mac同时分担，Studio nice12。队列20秒核对N卡显存、实际计算进程和利用率；60秒检查两Mac。根据实测首帧成本、热worker速度评估冷启动收益；每帧唯一派发，空闲卡受配置/内存约束时不强行加进程。

独立 `org.yuanmingyuan.v1330.watch` 每60秒补充三机进程CPU/RSS、GPU负载、各机帧号并集与回传差额，支持新的`code/<shot>/cycles-*`嵌套路径；到帧汇集且worker退出后停止。不能把连接失败当空闲。

当前首波分工：sulab 11与4；M4 Max 13；Studio 91。后续按待算帧动态分配16/92及其余帧段，不固定总帧数归属。

## 自动收尾

`out/v1330-film/runner/v1330_run.py`一次性监督：

1. `tools/v83_queue.py --review out/v1330-film/plan.json`；只有1254张更新场景帧齐全才写collected。
2. `runner/v1330_assemble.py`同步至M4 Max，核对复用帧SHA；软件x264 slow/CRF16、BT.709，取消旧镜头4压暗，在独立timeline.ffmeta合成。
3. 从V13.26原成片直接复制两个AAC音轨，远端对原/新音轨逐字节核对，检查2220帧/92.5秒/双音轨/10章和完整解码。
4. 回传Studio，校验影片SHA、所有新PNG完整性、旧源SHA、本地解码、10个镜头源帧对齐及尾帧淡黑；还对照本地原成片保存的音轨指纹。
5. 成功后生成 `yuanmingyuan-v1330-4k.mp4`、validation.json、source-vs-delivery.jpg、index.html、finish.done。**不发布release、不推送、不发邮件。**

## 首帧核对

四个初始镜头11/4/13/91已分别输出首张3840×2160 PNG并通过完整性检查；降采样后与V13.29的720p首帧检查图RGB MAE分别约4.29/3.97/3.14/1.78（分辨率与采样不同，不是逐像素相等测试）。见 `first-frame-check.json` 与 `first-production-frames.jpg`。这只确认任务正确启动，不代表整片已完成。

## 状态与恢复

- [实时状态](../out/v1330-film/status.html)：30秒刷新，区分新增1246、已审样片8与旧帧1002；JSON每5秒更新。
- render.log/err、watch.json/log/err、assemble.log、finish.log；独立prepared.done、run.started、started、collected、assembled.done、finish.done。
- 生产worker在完成帧之前意外断流，立即停止继续派发并写recovery-required.json，不自动将原帧派给另一机。其他已运行worker收到EOF后完成当前帧退出。恢复先核对旧PID/机器连接、同步已完成帧，再续算；禁止盲目重启或覆盖渲染快照。
- supervisor不做故障盲重启，错误状态写failure.json和status.html。已经完成的帧保留；原片与旧样片不动。

本轮已于2026-12-18 01:56完成，finish.done与validation.json均已生成。

## 完成记录

2026-12-18 01:36:56全部帧汇集；01:37进入合成；01:51:53进入Studio验证；01:56:17验证通过，01:56:22监督任务正常完成。新增1246帧：sulab722、M4 Max469、Studio55。成片706,361,303字节，SHA256为`911e2c866f2d0956ea1d1d1e5e00e3f6500087dfb13c3f047c7556873376beaa`。

两条音轨与原始成片逐字节一致；远端和本地完整解码、源文件校验、10镜头抽样帧对齐、10章时间线与尾帧黑场通过。未发布release；这些技术检查不替代对最终观感的判断。

## 后续发布授权与结果

2026-12-18用户另行要求“release, commit and push”，已据此发布[圆明园 · 水法遗影 V13.30（4K / 1080p）](https://github.com/GMyhf/yuanmingyuan/releases/tag/cycles-v1330)（latest）。4K原文件未重压，新增1080p播放版、预览、校验摘要和SHA清单；两版本音轨均保留。此前本页“不发布”的记录描述生产阶段行为，现以此发布记录为准。
