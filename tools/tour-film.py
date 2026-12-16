import json
import math
import subprocess
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

route = [11, 1, 15, 13, 2, 12, 14, 20, 3, 4, 16, 5, 6, 7, 19, 8, 17, 9, 18, 10]
data = json.loads(subprocess.check_output(["node", "--input-type=module", "-e", """
import {ALL_SHOTS} from './src/world/shots.js';
import {notes} from './src/tour.js';
console.log(JSON.stringify(Object.fromEntries(ALL_SHOTS.map(shot=>[shot.id,[shot.name,...notes[shot.id]]]))));
"""]))
out = Path("out/film")
out.mkdir(exist_ok=True)
cv2.setNumThreads(10)


def encode(part, card):
    font = ImageFont.truetype("/usr/share/fonts/truetype/arphic/uming.ttc", 92)
    latin = ImageFont.truetype("/usr/share/fonts/truetype/noto/NotoSerif-Regular.ttf", 48)
    command = ["ffmpeg", "-y", "-v", "error", "-f", "rawvideo", "-pix_fmt", "bgr24",
               "-s", "3840x2160", "-r", "30", "-i", "-", "-filter_threads", "6",
               "-vf", "scale=out_color_matrix=bt709,format=yuv420p", "-colorspace", "bt709",
               "-color_trc", "bt709", "-color_primaries", "bt709", "-c:v", "h264_nvenc",
               "-gpu", card, "-preset", "p5", "-cq", "18", "-b:v", "35M", "-g", "60",
               "-force_key_frames", "expr:gte(t,n_forced*6)", str(out / f"part{part}.mp4")]
    with subprocess.Popen(command, stdin=subprocess.PIPE) as process:
        for index in range(part * 10, part * 10 + 10):
            shot = route[index]
            title, english, *_ = data[str(shot)]
            source = cv2.imread(f"out/4k/shot{shot}.png")
            assert source.shape == (2160, 3840, 3)
            plaque = Image.new("RGB", (1460, 270), "#102921")
            draw = ImageDraw.Draw(plaque)
            draw.rectangle((0, 0, 12, 270), fill="#c79b57")
            draw.text((58, 32), f"{index+1:02}  {title}", font=font, fill="#fff5de")
            draw.text((62, 155), english, font=latin, fill="#e8c78b")
            panel = cv2.cvtColor(np.asarray(plaque), cv2.COLOR_RGB2BGR)
            print(index + 1, title, flush=True)
            for frame in range(180):
                progress = (1 - math.cos(math.pi * frame / 179)) / 2
                scale = 1 + 0.072 * (progress if index % 2 == 0 else 1 - progress)
                matrix = cv2.getRotationMatrix2D((1920, 1080), 0, scale)
                image = cv2.warpAffine(source, matrix, (3840, 2160))
                opacity = 0.88 * max(0, min(1, (frame-6)/12, (132-frame)/15))
                if opacity:
                    area = image[128:398, 144:1604]
                    cv2.addWeighted(area, 1-opacity, panel, opacity, 0, dst=area)
                fade = min(1, frame/8, (179-frame)/8)
                if fade < 1:
                    cv2.convertScaleAbs(image, dst=image, alpha=fade)
                process.stdin.write(memoryview(image))
    if process.returncode:
        raise SystemExit(process.returncode)


def timestamp(seconds):
    return f"00:{seconds//60:02}:{seconds%60:02},000"


def assemble(card):
    chapters = [";FFMETADATA1", "title=圆明园二十景 · Twenty Views of Yuanmingyuan"]
    for index, shot in enumerate(route):
        title, english, *_ = data[str(shot)]
        chapters.extend(["[CHAPTER]", "TIMEBASE=1/1000", f"START={index*6000}",
                         f"END={(index+1)*6000}", f"title={title} · {english}"])
    (out / "chapters.txt").write_text("\n".join(chapters) + "\n")
    for language, column in [("zh", 2), ("en", 3)]:
        with (out / f"{language}.srt").open("w") as subtitles:
            for index, shot in enumerate(route):
                line = data[str(shot)][column]
                print(index+1, file=subtitles)
                print(timestamp(index*6), "-->", timestamp(index*6+6), file=subtitles)
                print(line, file=subtitles)
                print(file=subtitles)
    (out / "parts.txt").write_text("file part0.mp4\nfile part1.mp4\n")
    base = ["ffmpeg", "-v", "error", "-y"]
    master = "yuanmingyuan-tour-4k.mp4"
    subprocess.run(base + ["-f", "concat", "-i", "parts.txt", "-i", "../tour.wav",
                   "-i", "zh.srt", "-i", "en.srt", "-i", "chapters.txt", "-map", "0:v",
                   "-map", "1:a", "-map", "2:s", "-map", "3:s", "-map_metadata", "4",
                   "-map_chapters", "4", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k",
                   "-af", "afade=t=out:st=116:d=4", "-c:s", "mov_text",
                   "-metadata:s:s:0", "language=zho", "-metadata:s:s:1", "language=eng",
                   "-movflags", "+faststart", master], cwd=out, check=True)
    subprocess.run(base + ["-hwaccel", "cuda", "-hwaccel_device", card,
                   "-hwaccel_output_format", "cuda", "-i", master, "-map", "0:v",
                   "-map", "0:a", "-map", "0:s", "-map_chapters", "0", "-c", "copy",
                   "-vf", "scale_cuda=1920:1080", "-c:v", "h264_nvenc", "-gpu", card,
                   "-preset", "p5", "-b:v", "9M", "-movflags", "+faststart",
                   "yuanmingyuan-tour-1080p.mp4"], cwd=out, check=True)


if __name__ == "__main__":
    if sys.argv[1] == "assemble":
        assemble(sys.argv[2])
    else:
        encode(int(sys.argv[1]), sys.argv[2])
