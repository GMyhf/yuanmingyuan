"""V14 试镜对照页：18 镜按分镜顺序排列，2.39:1，第 3 镜可拖动叠化。在 Mac Studio 运行。
out/studio-env/bin/python out/v140-test/s1/code/v140_test_page.py <帧目录> <film9 正面 0240.png> <输出目录>"""
import hashlib, html, json, sys
from pathlib import Path
import numpy as np
from PIL import Image
sys.path.insert(0, str(Path(__file__).resolve().parent))
from v140_review import finish

# 镜号：章、画面、裁切窗、评语（A 可直接进动态，B 需再改，C 模型不足）
NOTES = json.loads((Path(__file__).resolve().parent / 'v140_test_notes.json').read_text())


def main():
    frames, front, out = map(Path, sys.argv[1:4])
    out.mkdir(parents=True, exist_ok=True)
    cards, record = [], {}
    for n, c in sorted(NOTES.items(), key=lambda x: int(x[0])):
        src = frames / f'{int(n):02}.png'
        im = Image.open(src).convert('RGB')
        assert im.size == (1920, 1080), src
        a = np.asarray(im, 'f4') / 255
        record[n] = dict(sha256=hashlib.sha256(src.read_bytes()).hexdigest(), mean=round(float(a.mean()), 3),
                         white=round(float((a.min(2) > .985).mean()), 4), black=round(float((a.max(2) < .015).mean()), 4))
        done = finish(im, int(n), c['shift'])
        done.save(out / f'{int(n):02}.jpg', quality=93)
        done.resize((960, 402), Image.Resampling.LANCZOS).save(out / f'{int(n):02}-s.jpg', quality=88)
        img = f'<a href="{int(n):02}.jpg"><img loading="lazy" src="{int(n):02}.jpg" alt="{html.escape(c["title"])}"></a>'
        if n == '3':
            b = Image.open(front).convert('RGB').resize(im.size, Image.Resampling.LANCZOS)
            b = finish(b, 3, c['shift'])
            b.save(out / '03-front.jpg', quality=93)
            Image.blend(done, b, .5).save(out / '03-mix.jpg', quality=93)
            img = ('<div class="mix"><img src="03.jpg" alt="残券"><img id="top" src="03-front.jpg" alt="完整门冠"></div>'
                   '<label>叠化 <input type="range" min="0" max="100" value="50" oninput="document.getElementById(\'top\').style.opacity=this.value/100"></label>')
        cards.append(f'<article class="{c["grade"]}">{img}<h2><b>{n}</b> {html.escape(c["title"])}<i>{c["grade"]}</i></h2><p>{html.escape(c["note"])}</p></article>')
    (out / 'index.html').write_text(f'''<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>V14 试镜静帧</title><style>body{{margin:0;background:#121212;color:#d8d4cc;font:15px/1.6 system-ui}}main{{max-width:1500px;margin:auto;padding:28px 20px;display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,620px),1fr));gap:28px 22px}}
header{{grid-column:1/-1}}h1{{margin:0;font-size:24px}}article img{{width:100%;display:block}}h2{{font-size:16px;margin:10px 0 2px}}h2 b{{color:#e0a458;margin-right:4px}}h2 i{{float:right;font-style:normal}}p{{margin:0;color:#a5a099}}
.A i{{color:#8fc98f}}.B i{{color:#e0c060}}.C i{{color:#e08070}}.mix{{position:relative}}.mix #top{{position:absolute;inset:0;opacity:.5}}label{{display:flex;gap:10px;align-items:center}}input{{flex:1}}</style>
<main><header><h1>《圆明园的一天》V14 试镜静帧 · 18 镜</h1><p>A：可直接做动态预演；B：方向可用，还要再改；C：受模型精度限制，建议先补模型或换拍法。点图看大图。薄雪、归鸟、芦苇、灯火和搁笔均为艺术处理。</p></header>{"".join(cards)}</main></html>''')
    (out / 'validation.json').write_text(json.dumps(record, indent=1))
    im = [Image.open(out / f'{int(n):02}-s.jpg') for n in sorted(NOTES, key=int)]
    sheet = Image.new('RGB', (960 * 3, 402 * 6))
    for i, a in enumerate(im):
        sheet.paste(a, (i % 3 * 960, i // 3 * 402))
    sheet.save(out / 'sheet.jpg', quality=88)
    for n, r in record.items():
        print(n, r['mean'], '过白', r['white'], '全黑', r['black'])


if __name__ == '__main__':
    main()
