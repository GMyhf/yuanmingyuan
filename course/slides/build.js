// 通识课《万园之园》课件生成脚本：node build.js → 01–06 共 6 个 .pptx
// 版式（主题、版式、占位符）在前半部分，各讲内容（数据）在 LECTURES 里，改字后重新运行即可。
const fs = require("fs");
const path = require("path");
const pptxgen = require("pptxgenjs");
const JSZip = require(require.resolve("jszip", { paths: [require.resolve("pptxgenjs")] }));

const IMG = path.join(__dirname, "..", "img");
const DIMS = JSON.parse(fs.readFileSync(path.join(IMG, "dims.json"), "utf8"));
const W = 13.333, H = 7.5;

// 配色：墨、朱红、琉璃金、石绿、石青
const THEME = {
  name: "万园之园",
  headFontFace: "Microsoft YaHei",
  bodyFontFace: "Microsoft YaHei",
  colors: {
    dk1: "1E2326", lt1: "FFFFFF", dk2: "24423C", lt2: "EEF2EF",
    accent1: "A63A2B", accent2: "C9962E", accent3: "3E7C6B", accent4: "2F5D8A",
    accent5: "6E6257", accent6: "9AA5A0", hlink: "2F5D8A", folHlink: "6E6257",
  },
};

// 把主题色写进 ppt/theme/theme1.xml（pptxgenjs 只写字体，配色默认是 Office 的）
async function patchTheme(file) {
  const zip = await JSZip.loadAsync(fs.readFileSync(file));
  const name = Object.keys(zip.files).find((n) => /^ppt\/theme\/theme\d+\.xml$/.test(n));
  let xml = await zip.file(name).async("string");
  const c = THEME.colors;
  const slot = (k) => `<a:${k}><a:srgbClr val="${c[k]}"/></a:${k}>`;
  const keys = ["dk1", "lt1", "dk2", "lt2", "accent1", "accent2", "accent3", "accent4", "accent5", "accent6", "hlink", "folHlink"];
  xml = xml.replace(/<a:clrScheme name="[^"]*">[\s\S]*?<\/a:clrScheme>/,
    `<a:clrScheme name="${THEME.name}">${keys.map(slot).join("")}</a:clrScheme>`);
  zip.file(name, xml);
  // 重新打包时只放文件、不放目录条目（目录条目会让部分云端服务打不开）
  const out = new JSZip();
  for (const [p, f] of Object.entries(zip.files)) if (!f.dir) out.file(p, await f.async("nodebuffer"));
  fs.writeFileSync(file, await out.generateAsync({ type: "nodebuffer", compression: "DEFLATE" }));
}

// 图片按"铺满"方式放进框里（裁掉多余部分）
function coverImage(slide, file, x, y, w, h, extra = {}) {
  const d = DIMS[file];
  if (!d) throw new Error("缺图片尺寸：" + file);
  const ar = d[0] / d[1], box = w / h;
  let iw, ih;
  if (ar > box) { ih = h; iw = h * ar; } else { iw = w; ih = w / ar; }
  slide.addImage({
    path: path.join(IMG, file), x, y, w: iw, h: ih,
    sizing: { type: "cover", w, h }, altText: extra.alt || file, ...extra.opts,
  });
}
// 图片按"完整显示"方式放进框里（居中，不裁切）
function containImage(slide, file, x, y, w, h, alt) {
  const d = DIMS[file];
  const ar = d[0] / d[1], box = w / h;
  let iw, ih;
  if (ar > box) { iw = w; ih = w / ar; } else { ih = h; iw = h * ar; }
  slide.addImage({ path: path.join(IMG, file), x: x + (w - iw) / 2, y: y + (h - ih) / 2, w: iw, h: ih, altText: alt || file });
  return { x: x + (w - iw) / 2, y: y + (h - ih) / 2, w: iw, h: ih };
}

function defineLayouts(pres, n) {
  const C = pres.SchemeColor;
  const foot = `万园之园 · 第 ${n} 讲`;
  // 内容页：白底，标题在左上，右上角一枚朱红"印章"作为全套课件的记号
  pres.defineSlideMaster({
    title: "CONTENT",
    background: { color: "FFFFFF" },
    margin: [0.5, 0.6, 0.6, 0.6],
    objects: [
      { rect: { x: W - 1.15, y: 0.42, w: 0.55, h: 0.55, fill: { color: C.accent1 }, rectRadius: 0.06 } },
      { text: { text: "圆明", options: { x: W - 1.15, y: 0.42, w: 0.55, h: 0.55, fontSize: 11, bold: true, color: C.background1, align: "center", valign: "middle", margin: 0 } } },
      { text: { text: foot, options: { x: 0.6, y: H - 0.5, w: 5, h: 0.3, fontSize: 10, color: C.accent6, margin: 0 } } },
      { placeholder: { options: { name: "title", type: "title", x: 0.6, y: 0.35, w: W - 2.0, h: 0.75, fontSize: 30, bold: true, color: C.text2, valign: "middle", align: "left", margin: 0 }, text: "" } },
    ],
    slideNumber: { x: W - 1.1, y: H - 0.5, w: 0.5, h: 0.3, fontSize: 10, color: C.accent6, align: "right" },
  });
  // 深色页：封面、引语、讨论题
  pres.defineSlideMaster({
    title: "DARK",
    background: { color: THEME.colors.dk1 },
    objects: [
      { text: { text: foot, options: { x: 0.6, y: H - 0.5, w: 5, h: 0.3, fontSize: 10, color: C.accent6, margin: 0 } } },
    ],
  });
}

// ———————————— 各类页面 ————————————
function sCover(pres, d, n) {
  const C = pres.SchemeColor;
  const s = pres.addSlide({ masterName: "DARK", sectionTitle: "封面" });
  coverImage(s, d.img, 0, 0, W, H, { alt: d.imgAlt });
  s.addShape(pres.shapes.RECTANGLE, { x: 0, y: 0, w: 6.4, h: H, fill: { color: THEME.colors.dk1, transparency: 18 }, line: { type: "none" } });
  s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: 0.7, y: 0.8, w: 0.8, h: 0.8, fill: { color: C.accent1 }, rectRadius: 0.08, line: { type: "none" } });
  s.addText(String(n), { x: 0.7, y: 0.8, w: 0.8, h: 0.8, fontSize: 28, bold: true, color: C.background1, align: "center", valign: "middle", margin: 0, isTextBox: true });
  s.addText(`通识课 · 万园之园 · 第 ${n} 讲`, { x: 0.7, y: 1.85, w: 5.4, h: 0.4, fontSize: 14, color: C.accent2, margin: 0, isTextBox: true });
  s.addText(d.title, { x: 0.7, y: 2.4, w: 5.4, h: 1.7, fontSize: 38, bold: true, color: C.background1, valign: "top", margin: 0, isTextBox: true, fontFace: THEME.headFontFace });
  s.addText(d.sub, { x: 0.7, y: 4.25, w: 5.2, h: 1.4, fontSize: 16, color: "D8DEDA", valign: "top", margin: 0, isTextBox: true });
  s.addText(d.caption || "画面：程序化三维重建（艺术重建，非考古复原）", { x: 0.7, y: H - 0.95, w: 5.4, h: 0.3, fontSize: 10, color: C.accent6, margin: 0, isTextBox: true });
  if (d.notes) s.addNotes(d.notes);
}

function sAgenda(pres, d) {
  const C = pres.SchemeColor;
  const s = pres.addSlide({ masterName: "CONTENT", sectionTitle: d.section || "导入" });
  s.addText(d.title, { placeholder: "title" });
  const n = d.items.length, gap = 0.3, w = (W - 1.2 - gap * (n - 1)) / n, y = 1.7, h = 4.6;
  d.items.forEach((it, i) => {
    const x = 0.6 + i * (w + gap);
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y, w, h, fill: { color: C.background2 }, line: { type: "none" }, rectRadius: 0.08, objectName: `议程卡${i + 1}` });
    s.addText(String(i + 1).padStart(2, "0"), { x: x + 0.3, y: y + 0.3, w: w - 0.6, h: 0.8, fontSize: 36, bold: true, color: C.accent1, margin: 0, isTextBox: true });
    s.addText(it[0], { x: x + 0.3, y: y + 1.25, w: w - 0.6, h: 0.9, fontSize: 18, bold: true, color: C.text2, valign: "top", margin: 0, isTextBox: true });
    s.addText(it[1], { x: x + 0.3, y: y + 2.2, w: w - 0.6, h: h - 2.5, fontSize: 14, color: C.text1, valign: "top", margin: 0, isTextBox: true });
  });
  if (d.notes) s.addNotes(d.notes);
}

function bulletRuns(items, size = 16) {
  return items.map((t, i) => {
    const last = i === items.length - 1;
    if (Array.isArray(t)) {
      return [
        { text: t[0], options: { bold: true, color: THEME.colors.dk2, breakLine: false, fontSize: size } },
        { text: "　" + t[1], options: { breakLine: !last, fontSize: size } },
      ];
    }
    return [{ text: t, options: { breakLine: !last, fontSize: size } }];
  }).flat();
}

function sBulletsImage(pres, d) {
  const C = pres.SchemeColor;
  const s = pres.addSlide({ masterName: "CONTENT", sectionTitle: d.section });
  s.addText(d.title, { placeholder: "title" });
  const left = d.imgLeft;
  const tx = left ? 7.1 : 0.6, ix = left ? 0.6 : 6.2;
  const iw = 6.5, ih = d.imgH || 4.6, iy = 1.45;
  if (d.lead) s.addText(d.lead, { x: tx, y: 1.45, w: 5.6, h: 0.9, fontSize: 17, bold: true, color: C.accent1, valign: "top", margin: 0, isTextBox: true });
  s.addText(bulletRuns(d.bullets, d.size || 16), {
    x: tx, y: d.lead ? 2.4 : 1.55, w: 5.3, h: d.lead ? 4.2 : 5.0, color: C.text1, valign: "top",
    paraSpaceAfter: 8, margin: 0, isTextBox: true,
  });
  if (d.fit === "contain") containImage(s, d.img, ix, iy, iw, ih, d.cap);
  else coverImage(s, d.img, ix, iy, iw, ih, { alt: d.cap });
  if (d.cap) s.addText(d.cap, { x: ix, y: iy + ih + 0.1, w: iw, h: 0.4, fontSize: 11, color: C.accent5, margin: 0, isTextBox: true, italic: true });
  if (d.notes) s.addNotes(d.notes);
}

function sFullImage(pres, d) {
  const C = pres.SchemeColor;
  const s = pres.addSlide({ masterName: "DARK", sectionTitle: d.section });
  coverImage(s, d.img, 0, 0, W, H, { alt: d.cap || d.title });
  const bw = d.boxW || 5.6;
  s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: 0.5, y: H - 2.35, w: bw, h: 1.85, fill: { color: THEME.colors.dk1, transparency: 22 }, line: { type: "none" }, rectRadius: 0.08 });
  s.addText(d.title, { x: 0.8, y: H - 2.2, w: bw - 0.6, h: 0.6, fontSize: 24, bold: true, color: C.background1, margin: 0, isTextBox: true });
  s.addText(d.cap, { x: 0.8, y: H - 1.55, w: bw - 0.6, h: 0.95, fontSize: 14, color: "E3E7E4", valign: "top", margin: 0, isTextBox: true });
  if (d.notes) s.addNotes(d.notes);
}

function sTimeline(pres, d) {
  const C = pres.SchemeColor;
  const s = pres.addSlide({ masterName: "CONTENT", sectionTitle: d.section });
  s.addText(d.title, { placeholder: "title" });
  const n = d.items.length, cw = Math.min(2.6, (W - 1.2) / n * 1.8 - 0.2);
  const x0 = 0.6 + cw / 2, x1 = W - 0.6 - cw / 2, y = 3.55, step = (x1 - x0) / (n - 1);
  s.addShape(pres.shapes.LINE, { x: x0, y, w: x1 - x0, h: 0, line: { color: C.accent6, width: 2 } });
  d.items.forEach((it, i) => {
    const cx = x0 + i * step;
    s.addShape(pres.shapes.OVAL, { x: cx - 0.13, y: y - 0.13, w: 0.26, h: 0.26, fill: { color: it[2] ? C.accent1 : C.accent3 }, line: { color: C.background1, width: 2 } });
    const up = i % 2 === 0;
    s.addText(it[0], { x: cx - cw / 2, y: up ? y - 1.55 : y + 0.3, w: cw, h: 0.45, fontSize: 18, bold: true, color: it[2] ? C.accent1 : C.text2, align: "center", margin: 0, isTextBox: true });
    s.addText(it[1], { x: cx - cw / 2, y: up ? y - 1.1 : y + 0.75, w: cw, h: 0.95, fontSize: 13, color: C.text1, align: "center", valign: "top", margin: 0, isTextBox: true });
  });
  if (d.foot) s.addText(d.foot, { x: 0.6, y: 6.15, w: W - 1.2, h: 0.5, fontSize: 14, color: C.accent5, margin: 0, isTextBox: true });
  if (d.notes) s.addNotes(d.notes);
}

function sCards(pres, d) {
  const C = pres.SchemeColor;
  const s = pres.addSlide({ masterName: "CONTENT", sectionTitle: d.section });
  s.addText(d.title, { placeholder: "title" });
  const n = d.cards.length;
  const cols = d.cols || (d.img ? (n <= 3 ? 1 : 2) : (n === 4 ? 2 : n));
  const rows = Math.ceil(n / cols);
  const areaX = d.img ? 6.3 : 0.6, areaW = d.img ? W - 6.3 - 0.6 : W - 1.2;
  const gap = 0.3, cw = (areaW - gap * (cols - 1)) / cols;
  const top = d.lead ? 2.2 : 1.5;
  let ch = (6.55 - top - gap * (rows - 1)) / rows;
  // 卡片高度按文字量收紧，避免大片留白；省下的空间可以放一条图片
  const fsz = d.size || 14, lineH = fsz / 72 * 1.45, charW = fsz / 72 * 1.02;
  const need = Math.max(...d.cards.map((c) => Math.ceil(c.t.length * charW / (cw - 0.5)))) * lineH + 1.35;
  ch = Math.min(ch, need);
  const bottom = top + rows * ch + (rows - 1) * gap;
  if (d.strip && !d.img && 6.55 - bottom > 1.2) {
    coverImage(s, d.strip, 0.6, bottom + 0.35, W - 1.2, 6.55 - bottom - 0.35, { alt: d.stripCap || "" });
  }
  if (d.lead) s.addText(d.lead, { x: 0.6, y: 1.4, w: W - 1.2, h: 0.6, fontSize: 16, color: C.accent5, margin: 0, isTextBox: true });
  if (d.img) {
    coverImage(s, d.img, 0.6, top, 5.4, 6.55 - top - 0.45, { alt: d.cap });
    if (d.cap) s.addText(d.cap, { x: 0.6, y: 6.55 - 0.35, w: 5.4, h: 0.35, fontSize: 11, italic: true, color: C.accent5, margin: 0, isTextBox: true });
  }
  d.cards.forEach((c, i) => {
    const x = areaX + (i % cols) * (cw + gap), y = top + Math.floor(i / cols) * (ch + gap);
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y, w: cw, h: ch, fill: { color: C.background2 }, line: { type: "none" }, rectRadius: 0.08, objectName: `卡片${i + 1}` });
    s.addShape(pres.shapes.OVAL, { x: x + 0.25, y: y + 0.25, w: 0.5, h: 0.5, fill: { color: [C.accent1, C.accent3, C.accent4, C.accent2][i % 4] }, line: { type: "none" } });
    s.addText(c.k || String(i + 1), { x: x + 0.25, y: y + 0.25, w: 0.5, h: 0.5, fontSize: 14, bold: true, color: C.background1, align: "center", valign: "middle", margin: 0, isTextBox: true });
    s.addText(c.h, { x: x + 0.9, y: y + 0.22, w: cw - 1.1, h: 0.56, fontSize: 18, bold: true, color: C.text2, valign: "middle", margin: 0, isTextBox: true });
    s.addText(c.t, { x: x + 0.25, y: y + 0.95, w: cw - 0.5, h: ch - 1.1, fontSize: d.size || 14, color: C.text1, valign: "top", margin: 0, isTextBox: true });
  });
  if (d.notes) s.addNotes(d.notes);
}

function sTable(pres, d) {
  const C = pres.SchemeColor;
  const s = pres.addSlide({ masterName: "CONTENT", sectionTitle: d.section });
  s.addText(d.title, { placeholder: "title" });
  const fs_ = d.size || 14;
  const rows = d.rows.map((r, i) => r.map((cell, j) => ({
    text: cell,
    options: i === 0
      ? { bold: true, color: C.background1, fill: { color: C.text2 }, fontSize: fs_ }
      : { color: C.text1, fill: { color: i % 2 ? C.background1 : C.background2 }, fontSize: fs_, bold: j === 0 },
  })));
  const tw = d.img ? 7.4 : W - 1.2;
  const sum = d.colW.reduce((a, b) => a + b, 0);
  s.addTable(rows, { x: 0.6, y: 1.5, w: tw, colW: d.colW.map((c) => c * tw / sum), border: { type: "solid", pt: 0.5, color: "D5DBD7" }, valign: "middle", margin: [4, 8, 4, 8], rowH: d.rowH || 0.5 });
  if (d.img) {
    coverImage(s, d.img, 8.3, 1.5, W - 8.3 - 0.6, d.imgH || 4.3, { alt: d.cap });
    if (d.cap) s.addText(d.cap, { x: 8.3, y: 1.5 + (d.imgH || 4.3) + 0.1, w: W - 8.9, h: 0.5, fontSize: 11, italic: true, color: C.accent5, margin: 0, isTextBox: true });
  }
  if (d.foot) s.addText(d.foot, { x: 0.6, y: 6.25, w: W - 1.2, h: 0.45, fontSize: 13, color: C.accent5, margin: 0, isTextBox: true });
  if (d.notes) s.addNotes(d.notes);
}

function sCompare(pres, d) {
  const C = pres.SchemeColor;
  const s = pres.addSlide({ masterName: "CONTENT", sectionTitle: d.section });
  s.addText(d.title, { placeholder: "title" });
  const w = (W - 1.2 - 0.3) / 2, h = w * 9 / 16, y = 1.55;
  [d.left, d.right].forEach((p, i) => {
    const x = 0.6 + i * (w + 0.3);
    coverImage(s, p.img, x, y, w, h, { alt: p.cap });
    s.addText(p.cap, { x, y: y + h + 0.12, w, h: 0.55, fontSize: 12, valign: "top", bold: true, color: C.text2, margin: 0, isTextBox: true });
  });
  if (d.foot) s.addText(d.foot, { x: 0.6, y: y + h + 0.8, w: W - 1.2, h: 1.0, fontSize: 15, color: C.text1, valign: "top", margin: 0, isTextBox: true });
  if (d.notes) s.addNotes(d.notes);
}

function sQuote(pres, d) {
  const C = pres.SchemeColor;
  const s = pres.addSlide({ masterName: "DARK", sectionTitle: d.section });
  if (d.img) {
    coverImage(s, d.img, W - 5.2, 0, 5.2, H, { alt: d.cap || "" });
    s.addShape(pres.shapes.RECTANGLE, { x: W - 5.2, y: 0, w: 5.2, h: H, fill: { color: THEME.colors.dk1, transparency: 45 }, line: { type: "none" } });
  }
  const tw = d.img ? W - 6.4 : W - 2;
  s.addText("“", { x: 0.8, y: 0.7, w: 1.2, h: 1.2, fontSize: 96, color: C.accent1, margin: 0, isTextBox: true, fontFace: "Times New Roman" });
  s.addText(d.text, { x: 1.0, y: 1.9, w: tw, h: 3.2, fontSize: d.size || 26, color: C.background1, valign: "top", margin: 0, isTextBox: true, lineSpacingMultiple: 1.25 });
  s.addText("—— " + d.by, { x: 1.0, y: 5.3, w: tw, h: 0.6, fontSize: 16, color: C.accent2, margin: 0, isTextBox: true });
  if (d.notes) s.addNotes(d.notes);
}

function sStats(pres, d) {
  const C = pres.SchemeColor;
  const s = pres.addSlide({ masterName: "CONTENT", sectionTitle: d.section });
  s.addText(d.title, { placeholder: "title" });
  const n = d.stats.length, gap = 0.3, w = (W - 1.2 - gap * (n - 1)) / n;
  d.stats.forEach((st, i) => {
    const x = 0.6 + i * (w + gap);
    s.addText(st[0], { x, y: 1.7, w, h: 1.2, fontSize: 44, bold: true, color: [C.accent1, C.accent3, C.accent4, C.accent2][i % 4], margin: 0, isTextBox: true });
    s.addText(st[1], { x, y: 2.95, w, h: 0.5, fontSize: 16, bold: true, color: C.text2, margin: 0, isTextBox: true });
    s.addText(st[2] || "", { x, y: 3.45, w: w - 0.2, h: 0.9, fontSize: 13, color: C.accent5, valign: "top", margin: 0, isTextBox: true });
  });
  if (d.img) {
    coverImage(s, d.img, 0.6, 4.55, W - 1.2, 1.95, { alt: d.cap });
  }
  if (d.notes) s.addNotes(d.notes);
}

function sChart(pres, d) {
  const C = pres.SchemeColor;
  const s = pres.addSlide({ masterName: "CONTENT", sectionTitle: d.section });
  s.addText(d.title, { placeholder: "title" });
  s.addChart(pres.charts.BAR, [{ name: d.series, labels: d.labels, values: d.values }], {
    x: 0.6, y: 1.45, w: 7.6, h: 5.2, barDir: "bar", chartColors: [THEME.colors.accent3],
    showValue: true, dataLabelPosition: "outEnd", dataLabelFontSize: 11, dataLabelColor: THEME.colors.dk1,
    dataLabelFormatCode: "#,##0", catAxisLabelFontSize: 12, valAxisHidden: true, catAxisOrientation: "maxMin",
    valGridLine: { style: "none" }, catGridLine: { style: "none" }, showLegend: false,
    catAxisLabelFontFace: "+mn-lt", dataLabelFontFace: "+mn-lt", catAxisLabelColor: THEME.colors.dk1,
    showTitle: true, title: d.chartTitle, titleFontSize: 13, titleColor: THEME.colors.dk2, titleFontFace: "+mn-lt",
  });
  s.addText(bulletRuns(d.bullets, 15), { x: 8.6, y: 1.6, w: W - 9.2, h: 4.9, color: C.text1, valign: "top", paraSpaceAfter: 8, margin: 0, isTextBox: true });
  if (d.notes) s.addNotes(d.notes);
}

function sQuestions(pres, d) {
  const C = pres.SchemeColor;
  const s = pres.addSlide({ masterName: "DARK", sectionTitle: "讨论与阅读" });
  s.addText(d.title || "课后讨论", { x: 0.6, y: 0.45, w: 8, h: 0.8, fontSize: 30, bold: true, color: C.background1, margin: 0, isTextBox: true });
  d.items.forEach((q, i) => {
    const y = 1.55 + i * 1.12;
    s.addShape(pres.shapes.OVAL, { x: 0.6, y, w: 0.55, h: 0.55, fill: { color: C.accent1 }, line: { type: "none" } });
    s.addText(String(i + 1), { x: 0.6, y, w: 0.55, h: 0.55, fontSize: 16, bold: true, color: C.background1, align: "center", valign: "middle", margin: 0, isTextBox: true });
    s.addText(q, { x: 1.4, y: y - 0.08, w: 7.2, h: 1.0, fontSize: 16, color: C.background1, valign: "top", margin: 0, isTextBox: true });
  });
  s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: 9.0, y: 1.55, w: W - 9.6, h: 4.9, fill: { color: "2C3337" }, line: { type: "none" }, rectRadius: 0.08 });
  s.addText("延伸阅读", { x: 9.3, y: 1.75, w: W - 10.2, h: 0.5, fontSize: 18, bold: true, color: C.accent2, margin: 0, isTextBox: true });
  s.addText(d.reading.map((r, i) => ({ text: r, options: { bullet: true, breakLine: i < d.reading.length - 1 } })), {
    x: 9.3, y: 2.35, w: W - 10.2, h: 3.9, fontSize: 14, color: "E3E7E4", valign: "top", paraSpaceAfter: 8, margin: 0, isTextBox: true,
  });
  if (d.notes) s.addNotes(d.notes);
}

const RENDER = {
  cover: sCover, agenda: sAgenda, bi: sBulletsImage, full: sFullImage, timeline: sTimeline,
  cards: sCards, table: sTable, compare: sCompare, quote: sQuote, stats: sStats, chart: sChart, questions: sQuestions,
};

// ———————————— 各讲内容 ————————————
const CC = "（Wikimedia Commons，CC BY-SA 3.0）";
const LECTURES = require("./content.js")(CC);

async function build() {
  for (const [i, L] of LECTURES.entries()) {
    const n = i + 1;
    const pres = new pptxgen();
    pres.layout = "LAYOUT_WIDE";
    pres.title = `第 ${n} 讲 ${L.short}`;
    pres.author = "万园之园 通识课";
    pres.theme = { headFontFace: THEME.headFontFace, bodyFontFace: THEME.bodyFontFace };
    defineLayouts(pres, n);
    let section = null;
    for (const d of L.slides) {
      const sec = d.type === "cover" ? "封面" : d.type === "questions" ? "讨论与阅读" : (d.section || "正文");
      d.section = sec;
      if (sec !== section) { pres.addSection({ title: sec }); section = sec; }
      RENDER[d.type](pres, d, n);
    }
    const file = path.join(__dirname, `${String(n).padStart(2, "0")}-${L.short}.pptx`);
    await pres.writeFile({ fileName: file });
    await patchTheme(file);
    console.log("写出", path.basename(file), L.slides.length, "页");
  }
}
build().catch((e) => { console.error(e); process.exit(1); });
