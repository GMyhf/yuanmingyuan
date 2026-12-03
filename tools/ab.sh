#!/bin/bash
# 页内 A/B 对比（perf r4）：同一次页面加载里先按正常设置出图，再关掉开关出 shotN_A.png，打印剖析与 PSNR、写差异图。
#   tools/remote.sh bash tools/ab.sh <镜头列表> <名称> <开关,...> [render.mjs 额外参数]
#   例：tools/remote.sh bash tools/ab.sh 1,5 slice slice          → out/jpg/<名称>/shotN.jpg / shotN_A.jpg / diffN.jpg
#   开关见 src/test/perf.js AB_TOGGLES（unb、shcull、proxy、swap、far、slice、veglod）。默认 4K high spp1；
#   W="--w 1672 --h 941" 改分辨率。两次独立运行之间别的代理可能改了代码，所以 A/B 一定要在同一页面里做。
S=$1; N=$2; T=$3; shift 3
node tools/render.mjs --shot $S --quality high --spp 1 ${W:---w 3840 --h 2160} --profile light --nocompare --ab $T --out out/$N "$@" 2>&1 | grep -E "\[perf\] shot|\[perf\]   shadow|error|FAIL|warn|stats"
for s in ${S//,/ }; do node tools/imgdiff.mjs out/$N/shot${s}_A.png out/$N/shot$s.png out/$N/diff$s.png; done
