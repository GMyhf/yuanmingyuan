"""合成教材：各章 Markdown → 单页 HTML → PDF。需要 pandoc 和 Chrome。
python3 course/textbook/build.py   在仓库任意位置运行"""
import re, shutil, subprocess as sp, tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
NAME = '把圆明园拍成电影'
REPO = 'https://github.com/GMyhf/yuanmingyuan'
CSS = '''
@page { size: A4; margin: 22mm 20mm 20mm; @bottom-center { content: counter(page); font: 9pt "Noto Serif CJK SC", serif; color: #777 } }
@page :first { margin: 0; @bottom-center { content: none } }
:root { --ink: #2b2a28; --red: #9d3c28 }
* { box-sizing: border-box }
html body { margin: 0; padding: 0; max-width: none; background: #fff; hyphens: manual; color: var(--ink); font: 10.8pt/1.85 "Noto Serif CJK SC", "Songti SC", SimSun, serif; text-align: left; line-break: strict }
h1, h2, h3, th, nav, .cover { font-family: "Noto Sans CJK SC", "PingFang SC", "Microsoft YaHei", sans-serif }
h1 { font-size: 21pt; line-height: 1.4; margin: 0 0 18pt; padding-bottom: 8pt; border-bottom: 2px solid var(--red); break-before: page }
h2 { font-size: 14pt; margin: 20pt 0 6pt; color: var(--red); break-after: avoid }
p { margin: 0 0 7pt; orphans: 2; widows: 2 }
ul, ol { margin: 0 0 8pt; padding-left: 20pt } li { margin: 2pt 0 }
a { color: inherit; text-decoration: underline; text-decoration-color: #c9a59c; text-underline-offset: 2px }
figure { margin: 10pt 0 12pt; break-inside: avoid; text-align: center }
figure img { max-width: 100%; max-height: 128mm }
figcaption { font: 9pt/1.6 "Noto Sans CJK SC", sans-serif; color: #5f5a52; margin-top: 4pt }
table { width: 100%; break-inside: avoid; border-collapse: collapse; margin: 8pt 0 12pt; font-size: 9.4pt; line-height: 1.6 }
table { display: table } col { width: auto !important } th { white-space: nowrap }
th, td { padding: 4pt 6pt; border-bottom: .5pt solid #cfc8bb; text-align: left; vertical-align: top } th { background: #f4efe6 }
tr { break-inside: avoid } thead { display: table-header-group; break-after: avoid }
blockquote { margin: 8pt 0; padding: 4pt 12pt; border-left: 3px solid #c9a59c; background: #faf7f1 } blockquote p { margin: 0 }
pre { background: #f6f4ef; padding: 8pt 10pt; font-size: 8.6pt; line-height: 1.6; white-space: pre-wrap; overflow-wrap: anywhere; break-inside: avoid }
code { font-family: "Noto Sans Mono CJK SC", Menlo, Consolas, monospace; font-size: .92em; overflow-wrap: anywhere }
.cover { height: 297mm; background: #14130f; color: #ece4d6; break-after: page; position: relative }
.cover img { width: 100%; display: block; padding-top: 46mm }
.cover div { padding: 16mm 22mm }
.cover b { display: block; font-size: 33pt; line-height: 1.35; font-weight: 600 }
.cover span { display: block; font-size: 13pt; margin-top: 5mm; color: #c9bda7 }
.cover small { position: absolute; left: 22mm; bottom: 20mm; font-size: 10pt; line-height: 1.8; color: #a89d8a }
nav { font-size: 10.5pt } nav h2 { font-size: 18pt; color: var(--ink) } nav ul { list-style: none; padding: 0 } nav ul ul { padding-left: 14pt; font-size: 9pt; color: #5f5a52; columns: 2 }
nav > ul > li { margin-top: 6pt; break-inside: avoid } nav a { text-decoration: none }
'''
COVER = ('<section class="cover"><img src="img/cover.jpg" alt=""><div><b>把圆明园拍成电影</b><span>用代码、Blender 与 AI 制作一部数字重建短片</span></div>'
         '<small>通识课《万园之园》配套教材<br>依据 V14.0–V17.5 制作记录编写　2026 年 12 月<br>建筑与园景为数字推演复原，不是实测复原</small></section>')


def link(m):
    """仓库内的相对链接改为网址，PDF 里才能点开；图片不动。"""
    path = (HERE / m[2]).resolve()
    assert path.exists(), m[2]
    return f'{m[1]}({REPO}/{"tree" if path.is_dir() else "blob"}/main/{path.relative_to(ROOT)})'


def main():
    text = '\n\n'.join(p.read_text(encoding='utf-8') for p in sorted(HERE.glob('[0-9][0-9]-*.md')))
    for p in re.findall(r'!\[[^\]]*\]\(([^)]+)\)', text):
        assert (HERE / p).exists(), p
    text = re.sub(r'(?<!!)(\[[^\]]+\])\((?!https?:)([^)#]+)\)', link, text)
    with tempfile.TemporaryDirectory() as tmp:
        tmp = Path(tmp)
        (tmp / 'book.md').write_text(text, encoding='utf-8')
        (tmp / 'style.html').write_text(f'<style>{CSS}</style>', encoding='utf-8')
        (tmp / 'cover.html').write_text(COVER, encoding='utf-8')
        sp.run(['pandoc', str(tmp / 'book.md'), '-f', 'markdown-smart+pipe_tables+implicit_figures+east_asian_line_breaks', '-t', 'html5', '-s', '--embed-resources', '--toc', '--toc-depth=2', '--no-highlight',
                '--resource-path', str(HERE), '-M', f'title={NAME}', '-M', 'lang=zh-CN', '-V', 'toc-title=目录', '-H', str(tmp / 'style.html'), '-B', str(tmp / 'cover.html'), '-o', str(tmp / 'book.html')], check=True)
        page = (tmp / 'book.html').read_text(encoding='utf-8')
        page = re.sub(r'<header id="title-block-header">.*?</header>', '', page, flags=re.S)
        page = re.sub(r'<li><a[^>]*>(学习目标|小结|练习)</a></li>\n?', '', page)      # 每章都有的小节不进目录
        (tmp / 'book.html').write_text(page, encoding='utf-8')
        chrome = next(c for c in ('google-chrome', 'chromium', 'chromium-browser', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome') if shutil.which(c))
        out = HERE / f'{NAME}.pdf'
        sp.run([chrome, '--headless', '--disable-gpu', f'--user-data-dir={tmp / "profile"}', '--no-pdf-header-footer', '--generate-pdf-document-outline', f'--print-to-pdf={out}', (tmp / 'book.html').as_uri()], check=True, capture_output=True, timeout=100)
    print(out, round(out.stat().st_size / 1e6, 1), 'MB')


if __name__ == '__main__':
    main()
