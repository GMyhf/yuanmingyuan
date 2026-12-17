# V13.14 分期决定：嘉庆 9 处绮春园景群在 1790 视图默认隐藏

[交互对照](../out/v1314/index.html) · [局部对照](../out/v1314/details.jpg) · [全部对照](../out/v1314/compare.jpg) · [决定与回归记录](../out/v1314/resolution.json) · [依据](../refs/V1314.md)

按 V13.13「下一项」为 9 项 post-1790 指向做带三机 before/after 的分期决定：**在 `src/sites/changchun/qichun.js` 调用 `includeDated`，默认 1790 视图不再构建这 9 处**——清夏斋、蔚藻堂、含晖楼、澄心堂、湛清轩、畅和堂、招凉榭（嘉庆“绮春园三十景”题咏名单，1796 朝代分界）、展诗应律（嘉庆六年 1801）、鉴碧亭（嘉庆十六年 1811；其接坡与桥在亭 builder 内，随亭一并隐藏——V13.15 复核更正）。同 V13.1／V13.4 先例；`period=all-recorded` 仍可看全部。边界：不主张 1790 年原址为空地；5 项未取得（绿满轩、镜绿亭、延寿寺、福海沿岸与三岛、谐奇趣南湖）保留；既有 hidden 7 项与 `includeDated` 对象不变。

## 三机 before／after（`node tools/v1314_check.mjs`，断言通过）

- before 13 帧（12 审查机位＋tour11）／after 13 帧，sulab 优先模式 20/60 秒复查。
- 登记录：before 9 条 `includeDated` → after 18 条（新增 9 条全部 `included=false@1790`）；绮春已建站名 after 不再含这 9 处（before 至少 6 处已建），正觉寺两阶段都在。
- 冻结同机重渲：湛清轩（01）、绮春园中北俯瞰（11）、东部俯瞰（12）均见变化；导览镜头 1–5、11 像素差只记录（藏景改变植被散布随机流，属预期）。
- 源清单白名单：仅 `src/sites/changchun/qichun.js`。

## 台账

`docs/period-register.json`：hidden 7→16、undated 14→5、included 37 不变；`decisions` 9→18。`node tools/v1314_evidence.mjs` 10/10 断言重生成 `docs/V1311_PERIOD_REGISTER.md` 与 `out/v1314/*`。
