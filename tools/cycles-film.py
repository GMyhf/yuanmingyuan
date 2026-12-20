import math
import sys
import os
import subprocess
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

route = [
    (90, "水法遗影", "残迹意象 · 非现状实测"),
    (9, "大水法", "从石龛到泉池"),
    (18, "石作与水光", "西洋楼 · 大水法"),
    (8, "海晏堂", "十二生肖与水钟"),
    (17, "十二辰", "兽首喷泉 · 造型推演"),
    (13, "穿廊", "勤政亲贤"),
    (91, "长春书屋", "九州清晏 · 室内陈设为艺术推演"),
    (92, "案上春秋", "书卷与笔墨 · 陈设示意"),
    (16, "舟行福海", "隔水望蓬岛"),
    (4, "蓬岛瑶台", "湖中三岛"),
    (5, "方壶胜境", "福海北岸"),
    (11, "万园之园", "圆明三园 · 数字重建"),
]
v83 = '--v83' in sys.argv
v7 = v83 or '--v7' in sys.argv
v61 = '--v61' in sys.argv
v6 = v7 or v61 or '--v6' in sys.argv
v5 = v6 or '--v5' in sys.argv
animated = v5 or '--v4' in sys.argv
preview = animated or '--v3-preview' in sys.argv
if preview:
    if not animated:
        from water_clock import clock
        draw_jets = clock()
    route = [(9, '大水法', '遗址与复原意象'), (8,'海晏堂','午正齐喷 · 报时演绎'), *route[4:]]
    if animated:
        route[1]=(8,'海晏堂','十二生肖 · 喷水报时演绎')
    lengths = [336]+[210]*8+[204]
else:
    lengths = [185]*len(route)
assert sum(lengths)==2220
fps = 24
font = "/System/Library/Fonts/Supplemental/Songti.ttc"
title = ImageFont.truetype(font, 102)
caption = ImageFont.truetype(font, 48)
cv2.setNumThreads(6)
chapters = [";FFMETADATA1", "title=圆明园 · 水法遗影"]
for index, (_, label, _) in enumerate(route):
    chapters.extend(["[CHAPTER]", "TIMEBASE=1/24", f"START={sum(lengths[:index])}",
                     f"END={sum(lengths[:index+1])}", f"title={label}"])
timeline = 'out/time-v83.txt' if v83 else "out/time-v7.txt" if v7 else "out/time-v61.txt" if v61 else "out/time-v6.txt" if v6 else "out/time-v5.txt" if v5 else "out/time-v4.txt" if animated else "out/time-v3.txt" if preview else "out/time.txt"
timeline = os.getenv('YMY_FILM_TIMELINE', timeline)
Path(timeline).write_text("\n".join(chapters)+"\n")
command = ["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "bgr24",
           "-s", "3840x2160", "-r", str(fps), "-i", "-", "-i", "out/score.wav",
           "-i", timeline, "-map", "0:v", "-map", "1:a", "-map_chapters", "2",
           "-map_metadata", "2", "-c:v", "h264_videotoolbox", "-b:v", "38M", "-g", "48",
           "-vf", "scale=out_color_matrix=bt709,format=yuv420p", "-colorspace", "bt709",
           "-color_primaries", "bt709", "-color_trc", "bt709", "-c:a", "aac",
           "-af", "afade=t=out:st=88.5:d=4", "-b:a", "192k", "-movflags", "+faststart",
           os.getenv('YMY_FILM_PICTURE','out/v83-picture.mp4') if v83 else "out/yuanmingyuan-v7-4k.mp4" if v7 else "out/yuanmingyuan-v6.1-4k.mp4" if v61 else "out/yuanmingyuan-v6-4k.mp4" if v6 else "out/yuanmingyuan-v5-4k.mp4" if v5 else "out/yuanmingyuan-v4-4k.mp4" if animated else "out/yuanmingyuan-v3-preview-4k.mp4" if preview else "out/yuanmingyuan-cycles-4k.mp4"]
v1352 = v83 and os.getenv('YMY_FILM_CUT') == '1352'
if v1352:
    # Copy the two approved tracks directly; no intermediate score or audio encode.
    command[command.index('out/score.wav')] = os.getenv('YMY_FILM_AUDIO_SOURCE','out/v1351-film/yuanmingyuan-v1351-4k.mp4')
    i = command.index('1:a')
    command[i:i+1] = ['1:a:0', '-map', '1:a:1']
    command[command.index('-c:a'):command.index('-movflags')] = ['-c:a', 'copy', '-movie_timescale', '1000']
# Optional review-approved assembly settings; legacy builds retain their defaults.
if os.getenv('YMY_FILM_ENCODER')=='libx264':
    at=command.index('-c:v');command[at+1]='libx264'
    at=command.index('-b:v');command[at:at+2]=['-crf',os.getenv('YMY_FILM_CRF','16'),'-preset','slow','-threads','8']
previous = None
with subprocess.Popen(command, stdin=subprocess.PIPE) as process:
    for index, (shot, label, description) in enumerate(route):
        print(shot, label, flush=True)
        frames = lengths[index]
        if animated and index==0:
            opening = (Path(os.getenv('YMY_FILM_ROOT','out/v83-film/3840')) if v83 else Path('out/v7-film/3840') if v7 else Path('out/v61/3840') if v61 else Path('out/v6-film/3840') if v6 else Path('out/v5-film/3840')) if v5 else Path(os.getenv('V4_OPENING','film14/out/repair/3840'))
            y,x=np.ogrid[:2160,:3840]
            dist=np.hypot(x/3840-.5,(y/2160-.61)*.64).astype('f')[:,:,None]
            for f in range(336):
                if f<144:
                    old=cv2.imread(str(opening/'90'/f'{f:04}.png'))
                    gray=cv2.cvtColor(old,cv2.COLOR_BGR2GRAY)[:,:,None]
                    result=(.35*old+.59*gray)*np.array([1.06,1,.96],'f')
                if f>=108:
                    new=cv2.imread(str(opening/'9'/f'{f:04}.png'))
                    if f<144:
                        delta=(f-108)/35*.91-.10-dist
                        alpha=np.clip(delta*7+.5,0,1)
                        result=result*(1-alpha)+new*alpha+np.exp(-900*delta**2)*np.array([48,80,104],'f')
                    else:
                        result=new
                if result is None or result.shape!=(2160,3840,3):
                    raise ValueError(f)
                process.stdin.write(memoryview(np.clip(result,0,255).astype('uint8')))
            continue
        if preview and index==0:
            video = cv2.VideoCapture(os.getenv('DASHUIFA_MOVIE', 'out/film/dashuifa-v3-4k.mp4'))
            for _ in range(frames):
                ok,previous=video.read()
                assert ok
                process.stdin.write(memoryview(previous))
            video.release()
            continue
        source = None if animated else cv2.imread('out/clock.png' if preview and shot==8 else f"out/cycles/{shot}-3840.png")
        assert animated or source.shape == (2160, 3840, 3)
        if shot == 90:
            gray = cv2.cvtColor(cv2.cvtColor(source, cv2.COLOR_BGR2GRAY), cv2.COLOR_GRAY2BGR)
            source = cv2.addWeighted(source, .23, gray, .77, 0)
        overlay = Image.new("RGBA", (1400, 300))
        draw = ImageDraw.Draw(overlay)
        draw.rectangle((0, 48, 12, 231), fill="#b64729")
        for position, text, face in [((54, 6), label, title), ((60, 168), description, caption)]:
            draw.text(position, text, font=face, fill="#fff2d5", stroke_width=2, stroke_fill="#34281e")
        x0,y0=182,1730
        if v1352 and shot in (16,92):
            from v1352_titles import title as reviewed_title
            overlay,x0,y0=reviewed_title(shot,True)
            if shot==92:x0,y0=935,90
            bounds=overlay.getbbox()
            assert x0+bounds[2]<=3840 and y0+bounds[3]<=2160
            overlay=overlay.crop((0,0,bounds[2],bounds[3]))
        rgba = np.array(overlay)
        mask = rgba[:, :, 3:4].astype("float32") / 255
        letters = rgba[:, :, 2::-1].astype("float32")
        for frame in range(frames):
            if animated:
                path = (Path(os.getenv('YMY_FILM_ROOT','out/v83-film/3840')) if v83 else Path('out/v7-film/3840') if v7 else Path('out/v61/3840') if v61 else Path('out/v6-film/3840') if v6 else Path('out/v5-film/3840') if v5 else Path('out/v4/3840'))/str(shot)/f'{frame:04}.png'
                image = cv2.imread(str(path))
                if image is None or image.shape != (2160,3840,3):
                    raise ValueError(path)
                if v6 and shot==4 and os.getenv('YMY_FILM_LEGACY_GRADE','1')=='1':
                    if frame==0:
                        black=30+76*np.exp(-np.linspace(0,1,2160,dtype='f')[:,None,None]*4.1)
                    image=np.clip((image-black)*235/(235-black),0,255).astype('uint8')
            else:
                progress = .5 - .5*math.cos(math.pi*frame/(frames-1))
                zoom = 1 + .09*(progress if index%2 == 0 else 1-progress)
                matrix = cv2.getRotationMatrix2D((1920, 1080), 0, zoom)
                plate = source
                if preview and shot==8:
                    plate=source.copy()
                    draw_jets(plate,frame)
                if preview and shot in (16,4,5,11):
                    matrix=cv2.getRotationMatrix2D((1920,1080),0,1.18-.16*progress if shot==11 else 1.14)
                    if shot!=11:
                        matrix[:,2] += [(progress-.5)*410,(progress-.5)*132]
                image = cv2.warpAffine(plate, matrix, (3840, 2160))
            if previous is not None and frame < 30 and not animated:
                blend = (1-math.cos(math.pi*frame/30))/2
                cv2.addWeighted(previous, 1-blend, image, blend, 0, dst=image)
            alpha = max(0, min(1, (frame-30)/15, (145-frame)/20))
            if alpha:
                region = image[y0:y0+overlay.height, x0:x0+overlay.width]
                region[:] = region*(1-mask*alpha)+letters*mask*alpha
            if index == 0 and frame < 24:
                cv2.convertScaleAbs(image, dst=image, alpha=frame/24)
            if index == len(route)-1 and frame >= frames-36:
                cv2.convertScaleAbs(image, dst=image, alpha=(frames-1-frame)/35)
            process.stdin.write(memoryview(image))
        previous = image
if process.returncode:
    raise SystemExit(process.returncode)
