# 圆明园审查轮取证资料（V13.0–V13.9）

2026-12-17 整理：把各审查轮散存于 `out/v13x/research/` 的抓取件集中到本目录（原样复制，未改写内容；`refs/V13x.md`、`docs/` 中的原路径已同步改为 `refs/research/v13x/…`）。各条判读、引文与“未取得”清单仍以对应 `refs/V13x.md` 为准。

| 目录 | 轮次 | 文件 | 大小 | 内容 | 判读入口 |
|---|---|---|---|---|---|
| `v130/` | V13.0 首轮审查 | 17 | 23 MB | 海淀区资源库《圆明园遗址》、圆明园官网与园方公众号网页、文殊造像论文 PDF 及文本层（`dpm-comparison.pdf/.txt`）、海岳开襟／正觉寺检索页与配图 | `docs/V130_AUDIT.md`、`out/v130/sources.json` |
| `v131/` | V13.1 分期修正 | 7 | 21 MB | 侯兆年《〈圆明园〉遗址的大墙、园门、沿墙水闸勘察设计报告》PDF（`qichun-records.pdf`，16 MB）与 OCR 文本、张孟增《圆明园正觉寺文殊造像历史演变考》PDF 与文本、海岳研究网页；`retrieval.json` 记录 URL 与 SHA-256 | `refs/V131.md` |
| `v132/` | V13.2 海岳与寺墙 | 16 | 348 KB | 海岳开襟图册缩图（`figure-*.jpg`）、`haiyue-text.txt`、公园地图页、`provenance.json` | `refs/V132.md` |
| `v133/` | V13.3 三园总图 | 14 | 16 MB | 配准用图：MIT 四十景方位图（`map.gif`）、管理处导览图（`park.jpg/.png`）、园区示意图与四至图（`east/west/south/small/region/gardens`） | `docs/V133_CHANGES.md`、`refs/V135.md` |
| `v134/` | V13.4 三区复核 | 10 | 1.4 MB | 正觉寺／绮春园墙／蓬岛／九州清晏中轴等网页与配图（`temple.html`、`wall.html`、`qichun.html`、`pengdao.html`、`axis.html`、`studies.html`、`gate.png`、`rear.png`、`f.jpg`、`p.jpg`） | `refs/V134.md` |
| `v138/` | V13.8 B 闸取证 | 35 | 6.8 MB | `findings.md`（479 行逐条引文、判读与“未取得”清单）、侯兆年报告页面渲染图 `00c-*.png`（引文以此为准）、各来源原始抓取件与提取文本（含 404 页 `01-zhengjue-yj005.html`、`10-yj005-http.html`）、提取脚本 `_html2txt.py`／`_pdf2col.py` | `refs/V138.md` |

说明：

- 只收录各轮最终版本：`out/v131-first/research`、`out/v132-first/research` 为同轮早期快照（分别比 `v131/`、`v132/` 少 `qichun-records.txt` 与 `provenance.json`），未重复收录；V13.5–V13.7、V13.9 无独立 research 目录（复核用图与网络检索记录见 `refs/V135.md`–`refs/V137.md`、`refs/V139.md`）。
- `findings.md` 中“产出只写入 `out/v138/research/`”为当轮工作记录；路径已按上表迁入本目录。
- 第三方网页、PDF、照片的著作权归原作者／出版者；留存目的为逐条引文核对与出处复核，引用请回到原链接（各 URL 与访问日期见对应 `refs/V13x.md`）。
- 配套的对照包（`V13.0-audit.zip`、`V13.1-review.zip`–`V13.9-review.zip`）在 GitHub Release `review-v13` 中发布。
