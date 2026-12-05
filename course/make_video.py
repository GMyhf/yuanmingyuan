#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""把课件 + 旁白讲稿合成为带解说的 mp4（每页一段旁白，画面为该页课件）。

用法：
    python3 course/make_video.py 01              # 合成第 1 讲
    python3 course/make_video.py all             # 合成全部 6 讲
    python3 course/make_video.py 01 --audio-only # 只跑 TTS，看总时长

输入：
    course/slides/NN-*.pptx              课件（由 slides/build.js 生成）
    course/narration/NN-*.md             逐页旁白讲稿：每页一节「## P<页>｜<标题>」
产物：
    course/video/NN-*.mp4                成品（720p、单声道，便于传阅，入库）
    course/video/NN.srt                  字幕（每页一条，显示页码与标题）
    course/video/NN.timeline.json        时间轴 + 课件与讲稿的摘要

依赖：edge-tts（朗读）、LibreOffice（导出画面）、pdftoppm、ffmpeg、python-pptx。
环境变量：TTS_VOICE（默认 zh-CN-YunyangNeural）、TTS_RATE（默认 +0%）、
          VIDEO_WORK（中间产物目录，默认 course/.videowork）。

语音按「讲稿文本 + 嗓音 + 语速」的哈希缓存：改了一页，只重新合成那一页。
"""
import argparse
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
SLIDES = HERE / 'slides'
NARR = HERE / 'narration'
VIDEO = HERE / 'video'
WORK = Path(os.environ.get('VIDEO_WORK', HERE / '.videowork'))
VOICE = os.environ.get('TTS_VOICE', 'zh-CN-YunyangNeural')
RATE = os.environ.get('TTS_RATE', '+0%')

HEAD = 0.5       # 每页开始前的静默
TAIL = 1.2       # 每页读完后的留白
BG = '0x1E2326'  # 补边色，取课件主题的墨色
SECTION = re.compile(r'^## P(\d+)｜(.+?)\s*$', re.M)


def run(cmd, **kw):
    r = subprocess.run([str(c) for c in cmd], capture_output=True, **kw)
    if r.returncode != 0:
        sys.exit('失败：%s\n%s' % (' '.join(map(str, cmd)), r.stderr.decode('utf-8', 'replace')[-2000:]))
    return r.stdout.decode('utf-8', 'replace')


def duration(path):
    return float(run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration',
                      '-of', 'default=nw=1:nk=1', path]).strip())


def fmt(sec):
    s = int(round(sec))
    return '%02d:%02d' % (s // 60, s % 60)


def srt_ts(sec):
    ms = int(round(sec * 1000))
    return '%02d:%02d:%02d,%03d' % (ms // 3600000, ms // 60000 % 60, ms // 1000 % 60, ms % 1000)


def lectures():
    """{'01': '01-导论', ...}，以课件文件名为准。"""
    out = {}
    for p in sorted(SLIDES.glob('[0-9][0-9]-*.pptx')):
        out[p.stem[:2]] = p.stem
    return out


def pptx_digest(path):
    """课件画面内容的摘要（形状位置、文字、图片内容），不受 zip 时间戳影响。"""
    from pptx import Presentation
    h = hashlib.sha256()
    for slide in Presentation(str(path)).slides:
        h.update(b'\x00slide')
        for sh in slide.shapes:
            h.update(('|%s,%s,%s,%s,%s' % (sh.shape_type, sh.left, sh.top, sh.width, sh.height)).encode())
            if sh.shape_type == 13:
                h.update(sh.image.blob)
            frames = []
            if sh.has_text_frame:
                frames.append(sh.text_frame)
            elif getattr(sh, 'has_table', False) and sh.has_table:
                frames += [c.text_frame for r in sh.table.rows for c in r.cells]
            for tf in frames:
                for para in tf.paragraphs:
                    for r in para.runs:
                        h.update(('|%s;%s;%s' % (r.text, r.font.size, r.font.bold)).encode())
    return h.hexdigest()


# ———————————————— 讲稿 ————————————————
def parse_narration(path, pages):
    md = path.read_text(encoding='utf-8')
    parts = SECTION.split(md)
    secs = []
    for i in range(1, len(parts), 3):
        page, title, body = int(parts[i]), parts[i + 1].strip(), parts[i + 2]
        lines = []
        for ln in body.split('\n'):
            ln = ln.strip()
            # 标题、引用、表格、列表、分隔线是给读者看的，不朗读
            if not ln or ln.startswith(('#', '>', '|', '-', '*', '<!--')):
                continue
            ln = ln.replace('**', '')
            ln = re.sub(r'[ \t　]+', ' ', ln).strip()
            if ln:
                lines.append(ln)
        text = ''.join(lines)
        if not text:
            sys.exit(f'{path.name} P{page}「{title}」没有可朗读的正文')
        secs.append(dict(page=page, title=title, text=text))
    got = [s['page'] for s in secs]
    if got != list(range(1, len(got) + 1)):
        sys.exit(f'{path.name} 的页号不是从 1 连续编号：{got}')
    if len(secs) != pages:
        sys.exit(f'{path.name} 有 {len(secs)} 节，课件 {pages} 页：一页一节，对不上')
    return secs


# 朗读兜底替换：讲稿里数字已尽量写成中文读法，这里只处理符号
TTS_REPLACE = [('——', '，'), ('—', '，'), ('…', '。'), ('「', ''), ('」', ''), ('“', ''), ('”', ''),
               ('《', ''), ('》', ''), ('·', ' '), ('≠', '不等于'), ('（', '，'), ('）', '，')]


def spoken(text):
    for a, b in TTS_REPLACE:
        text = text.replace(a, b)
    return re.sub(r'，+', '，', text)


def synth(secs, adir):
    adir.mkdir(parents=True, exist_ok=True)
    meta = []
    for s in secs:
        pid = '%02d' % s['page']
        txt = spoken(s['text'])
        key = hashlib.sha256(('%s|%s|%s' % (VOICE, RATE, txt)).encode()).hexdigest()[:16]
        mp3 = adir / f'n-{pid}-{key}.mp3'
        mark = ''
        if not (mp3.exists() and mp3.stat().st_size > 0):
            for old in [*adir.glob(f'n-{pid}-*.mp3'), *adir.glob(f'n-{pid}-*.part')]:
                old.unlink()
            part = mp3.with_name(mp3.name + '.part')
            for attempt in range(3):          # 在线服务偶尔失败，重试两次
                r = subprocess.run(['edge-tts', '--voice', VOICE, '--rate', RATE,
                                    '--text', txt, '--write-media', str(part)], capture_output=True)
                if r.returncode == 0 and part.exists() and part.stat().st_size > 0:
                    break
            else:
                part.unlink(missing_ok=True)
                sys.exit(f'P{pid} 的 TTS 没有产出音频')
            duration(part)                    # 读不出时长就退出，不写入缓存
            part.replace(mp3)
            mark = ' 新'
        d = duration(mp3)
        meta.append(dict(page=s['page'], title=s['title'], chars=len(s['text']),
                         speech=d, clip=HEAD + d + TAIL, audio=str(mp3)))
        print('P%s %-24s %4d 字  语音 %6.1fs%s' % (pid, s['title'][:24], len(s['text']), d, mark))
    return meta


# ———————————————— 画面 ————————————————
def export_frames(pptx, outdir):
    outdir.mkdir(parents=True, exist_ok=True)
    stamp = outdir / 'source.sha256'
    digest = pptx_digest(pptx)
    pngs = sorted(outdir.glob('slide-*.png'))
    if stamp.exists() and stamp.read_text().strip() == digest and pngs:
        print('画面：复用已导出的 %d 页（课件未变）' % len(pngs))
        return digest, len(pngs)
    shutil.rmtree(outdir, ignore_errors=True)
    outdir.mkdir(parents=True)
    print('画面：从课件导出中 …')
    profile = (WORK / 'lo-profile').resolve()
    run(['soffice', f'-env:UserInstallation=file://{profile}', '--headless',
         '--convert-to', 'pdf', '--outdir', outdir, pptx], timeout=600)
    pdfs = list(outdir.glob('*.pdf'))
    if not pdfs:
        sys.exit('LibreOffice 转换失败')
    run(['pdftoppm', '-r', '144', '-png', pdfs[0], outdir / 'slide'])
    # pdftoppm 按页数补零位数；统一改成两位
    for p in outdir.glob('slide-*.png'):
        n = int(p.stem.split('-')[1])
        p.rename(outdir / ('slide-%02d.png' % n))
    stamp.write_text(digest)
    return digest, len(list(outdir.glob('slide-*.png')))


# ———————————————— 合成 ————————————————
def build_clips(meta, frames, clips):
    clips.mkdir(parents=True, exist_ok=True)
    out = []
    for m in meta:
        pid = '%02d' % m['page']
        clip = clips / f'c-{pid}.mp4'
        run(['ffmpeg', '-y', '-loop', '1', '-framerate', '30', '-i', frames / f'slide-{pid}.png',
             '-i', m['audio'], '-filter_complex',
             '[0:v]scale=1280:720:force_original_aspect_ratio=decrease:flags=lanczos,'
             f'pad=1280:720:(ow-iw)/2:(oh-ih)/2:color={BG},setsar=1[v];'
             '[1:a]adelay=%d|%d,apad=whole_dur=%.3f,aresample=44100[a]'
             % (int(HEAD * 1000), int(HEAD * 1000), m['clip']),
             '-map', '[v]', '-map', '[a]', '-t', '%.3f' % m['clip'],
             '-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-tune', 'stillimage',
             '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-ar', '44100', '-ac', '1', '-b:a', '64k', clip])
        out.append(clip)
    return out


def concat(paths, out, work):
    lst = work / 'concat.txt'
    lst.write_text(''.join("file '%s'\n" % p for p in paths), encoding='utf-8')
    out.parent.mkdir(parents=True, exist_ok=True)
    # 响度归一化：TTS 原始输出偏轻，教室放映听不清
    run(['ffmpeg', '-y', '-f', 'concat', '-safe', '0', '-i', lst,
         '-c:v', 'libx264', '-profile:v', 'high', '-level:v', '4.0', '-pix_fmt', 'yuv420p',
         '-r', '30', '-fps_mode', 'cfr', '-crf', '24', '-tune', 'stillimage',
         '-af', 'loudnorm=I=-16:TP=-1.5:LRA=11',
         '-c:a', 'aac', '-ar', '44100', '-ac', '1', '-b:a', '64k', '-movflags', '+faststart', out])



def write_srt(meta, path):
    rows, t = [], 0.0
    for i, m in enumerate(meta, 1):
        rows.append('%d\n%s --> %s\nP%d｜%s\n' % (i, srt_ts(t + HEAD), srt_ts(t + HEAD + m['speech']),
                                                 m['page'], m['title']))
        t += m['clip']
    path.write_text('\n'.join(rows), encoding='utf-8')


def write_timeline(meta, path, pptx_sha, narr_sha, total):
    t, rows = 0.0, []
    for m in meta:
        rows.append(dict(page=m['page'], title=m['title'], start=fmt(t), end=fmt(t + m['clip']),
                         seconds=round(m['clip'], 1), chars=m['chars']))
        t += m['clip']
    path.write_text(json.dumps(dict(voice=VOICE, rate=RATE, total=fmt(total),
                                    source_pptx_sha256=pptx_sha, source_narration_sha256=narr_sha,
                                    sections=rows), ensure_ascii=False, indent=2) + '\n', encoding='utf-8')


def make(lec, stem, audio_only=False):
    pptx = SLIDES / f'{stem}.pptx'
    narr = NARR / f'{stem}.md'
    mp4 = VIDEO / f'{stem}.mp4'
    from pptx import Presentation
    pages = len(Presentation(str(pptx)).slides)
    secs = parse_narration(narr, pages)
    work = WORK / lec
    meta = synth(secs, work / 'audio')
    total = sum(m['clip'] for m in meta)
    print('第 %s 讲合计 %s，%d 页，%d 字' % (lec, fmt(total), len(meta), sum(m['chars'] for m in meta)))
    if audio_only:
        return
    sha, n = export_frames(pptx, work / 'frames')
    if n != pages:
        sys.exit(f'导出 {n} 张画面，课件 {pages} 页，对不上')
    concat(build_clips(meta, work / 'frames', work / 'clips'), mp4, work)
    VIDEO.mkdir(exist_ok=True)
    write_srt(meta, VIDEO / f'{lec}.srt')
    write_timeline(meta, VIDEO / f'{lec}.timeline.json', sha,
                   hashlib.sha256(narr.read_bytes()).hexdigest(), total)
    print('输出：%s　%s　%.1f MB' % (mp4.name, fmt(total), mp4.stat().st_size / 1e6))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('lecture', help='讲号，如 01；all 为全部')
    ap.add_argument('--audio-only', action='store_true')
    a = ap.parse_args()
    L = lectures()
    todo = sorted(L) if a.lecture == 'all' else [a.lecture.zfill(2)]
    for lec in todo:
        if lec not in L:
            sys.exit(f'未知讲号：{lec}')
        make(lec, L[lec], a.audio_only)


if __name__ == '__main__':
    main()
