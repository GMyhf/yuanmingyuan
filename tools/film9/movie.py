"""只需 Blender 即可把已校验的第 9 镜 PNG 合成 24 fps 无声送审视频。"""
import argparse
import sys
import tempfile
from pathlib import Path
import bpy

sys.dont_write_bytecode=True
HERE=Path(__file__).resolve().parent
sys.path.insert(0,str(HERE))
from render import RANGES, frames, digest, check_frame
import json

def encode(src, dest, width, view, lo, hi):
    """用 Blender 电影序列编辑器合成 完整的序列。PNG 已含 AgX，按 sRGB 标准显示读取。"""
    if dest.exists():
        raise FileExistsError(f"保留已有视频 {dest}。请先另存后再输出新版。")
    if not bpy.app.build_options.codec_ffmpeg:
        raise RuntimeError("需要带 FFmpeg 支持的标准 Blender 版本")
    scene = bpy.context.scene
    scene.frame_start = lo
    scene.frame_end = hi
    scene.view_settings.view_transform = "Standard"
    scene.view_settings.look = "None"
    scene.view_settings.exposure = 0
    scene.view_settings.gamma = 1
    scene.sequencer_colorspace_settings.name = "sRGB"
    r = scene.render
    r.resolution_x = width
    r.resolution_y = width * 9 // 16
    r.resolution_percentage = 100
    r.fps = 24
    r.fps_base = 1
    r.use_sequencer = True
    r.use_compositing = False
    r.use_file_extension = True
    r.dither_intensity = 0
    r.image_settings.media_type = "VIDEO"
    r.image_settings.file_format = "FFMPEG"
    r.ffmpeg.format = "MPEG4"
    r.ffmpeg.codec = "H264"
    r.ffmpeg.audio_codec = "NONE"
    if hasattr(r.ffmpeg, "custom_constant_rate_factor"):
        r.ffmpeg.constant_rate_factor = "CUSTOM"
        r.ffmpeg.custom_constant_rate_factor = 14
    else:
        r.ffmpeg.constant_rate_factor = "PERC_LOSSLESS"
    r.ffmpeg.ffmpeg_preset = "GOOD"
    r.ffmpeg.gopsize = 24
    r.ffmpeg.use_max_b_frames = True
    r.ffmpeg.max_b_frames = 3
    r.ffmpeg.use_autosplit = False
    ed = scene.sequence_editor_create()
    strip = ed.strips.new_image("09 · " + view, str(src / f"{lo:04d}.png"), 1, lo)
    for i in range(lo + 1, hi + 1):
        strip.elements.append(f"{i:04d}.png")
    strip.colorspace_settings.name = "sRGB"
    if strip.content_duration != hi - lo + 1 or strip.duration != hi - lo + 1:
        raise RuntimeError("序列帧数有误")
    with tempfile.TemporaryDirectory(dir=dest.parent) as tmp:
        r.filepath = str(Path(tmp) / "take-")
        if "FINISHED" not in bpy.ops.render.render(animation=True):
            raise RuntimeError("视频合成失败")
        files = list(Path(tmp).glob("*.mp4"))
        if len(files) != 1 or files[0].stat().st_size == 0:
            raise RuntimeError("未得到单条 MP4")
        if dest.exists():
            raise FileExistsError(dest)
        files[0].replace(dest)
    print(f"输出完成 {dest}", flush=True)


def main():
    if not bpy.app.background or not bpy.app.factory_startup or bpy.data.filepath:
        raise RuntimeError("请从空场景后台运行")
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--view",choices=RANGES,required=True)
    p.add_argument("--samples",type=int,required=True)
    p.add_argument("--width",type=int,required=True)
    args=p.parse_args(sys.argv[sys.argv.index("--")+1:])
    folder=HERE.parents[1]/"out/film9"
    root=folder/"frames"/args.view/f"s{args.samples}"/str(args.width)
    label="4K" if args.width==3840 else f"{args.width*9//16}p"
    name="Dashuifa-09" if args.view=="wide" else "Stag-09"
    dest=folder/f"{name}-{label}.mp4"
    profile=root/"profile.json"
    config=json.loads(profile.read_text("utf8"))
    signature=digest(profile)
    size=args.width,args.width*9//16
    if (config['width'],config['height'],config['samples'],config['view'])!=(*size,args.samples,args.view):
        raise ValueError("输出规格不符")
    for f in frames("all",args.view):
        item=json.loads((root/"checks"/f"{f:04d}.json").read_text("utf8"))
        if (item["profile"],item["frame"])!=(signature,f):
            raise ValueError(f"渲染配置不一致 {f}")
        check_frame(root/"9"/f"{f:04d}.png",size,item["sha256"])
    encode(root/"9",dest,args.width,args.view,*RANGES[args.view])


if __name__=="__main__":main()
