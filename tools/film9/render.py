"""从第 9 镜候选工程输出连续编号的 RGB PNG，默认只试渲一帧。"""

import argparse
import hashlib
import json
import struct
import sys
import time
from pathlib import Path


RANGES = {"wide": (108, 335), "detail": (192, 287)}


def frames(value, view):
    lo, hi = RANGES[view]
    if value == "all":
        return list(range(lo, hi + 1))
    result = []
    try:
        for token in value.split(","):
            if "-" in token:
                a, b = (int(n) for n in token.split("-"))
                if a > b or not lo <= a <= b <= hi:
                    raise ValueError
                result.extend(range(a, b + 1))
            else:
                result.append(int(token))
    except ValueError as error:
        raise ValueError(f"帧号用英文逗号或连字符隔开，范围为 {lo}–{hi}") from error
    if not all(lo <= f <= hi for f in result) or len(set(result)) != len(result):
        raise ValueError(f"帧号须在 {lo}–{hi} 内且不能重复")
    return result


def cli(args):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--view", choices=RANGES, default="wide")
    parser.add_argument("--frames", help="例如 167 或 108-112,167 或 all")
    parser.add_argument("--width", type=int, choices=[960, 1280, 1920, 3840], default=1280)
    parser.add_argument("--samples", type=int, help="每像素采样上限，4K 默认 112，其余默认 24")
    parser.add_argument("--device", choices=["CPU", "METAL", "CUDA", "OPTIX"], default="CPU")
    parser.add_argument("--linear", action="store_true", help="同时保留半精度场景线性 OpenEXR")
    parser.add_argument("--check-only", action="store_true", help="仅核验帧号、配置与内容，不渲染")
    args = parser.parse_args(args)
    if args.samples is None:
        args.samples = 112 if args.width == 3840 else 24
    if not 1 <= args.samples <= 4096:
        parser.error("采样须在 1–4096 内")
    try:
        args.frames = frames(args.frames or ("167" if args.view == "wide" else "240"), args.view)
    except ValueError as e:
        parser.error(str(e))
    return args


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def check_frame(png, size, expected):
    with png.open("rb") as src:
        header = src.read(26)
        if len(header) != 26:
            raise ValueError(f"PNG 文件不完整 {png}")
        src.seek(-12, 2)
        if src.read(12) != b"\x00\x00\x00\x00IEND\xaeB\x60\x82":
            raise ValueError(f"PNG 文件不完整 {png}")
    if (
        header[:8] != b"\x89PNG\r\n\x1a\n"
        or header[12:16] != b"IHDR"
        or struct.unpack(">IIBB", header[16:26]) != (*size, 8, 2)
        or digest(png) != expected
    ):
        raise ValueError(f"帧规格或校验值不符 {png}")


def check_linear(path, expected):
    with path.open("rb") as fh:
        if fh.read(4) != b"v/1\x01" or path.stat().st_size < 2048:
            raise ValueError(f"EXR 文件不完整 {path}")
    if digest(path) != expected:
        raise ValueError(f"EXR 校验值不符 {path}")


def configure(bpy, scene, device):
    prefs = bpy.context.preferences
    prefs.use_preferences_save = False
    if device == "CPU":
        scene.cycles.device = "CPU"
        return
    cycles = prefs.addons["cycles"].preferences
    cycles.compute_device_type = device
    cycles.refresh_devices()
    for d in cycles.devices:
        d.use = d.type == device
    if not any(d.use for d in cycles.devices):
        raise RuntimeError(f"没有可用的 {device} 设备")
    scene.cycles.device = "GPU"


def main():
    import bpy

    opt = cli(sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else [])
    s = bpy.context.scene
    blend = Path(bpy.data.filepath).resolve()
    if (
        not bpy.app.background
        or not blend.is_file()
        or s.get("sequence") != "9"
        or (s.frame_start, s.frame_end) != (108, 335)
    ):
        raise RuntimeError("请在后台载入第 9 镜候选工程")
    size = (opt.width, opt.width * 9 // 16)
    s.camera = s.objects[s["cam_" + opt.view]]
    root = blend.parent / "frames" / opt.view / f"s{opt.samples}" / str(opt.width)
    dest = root / "9"
    linear = root / "linear" / "9"
    profile = root / "profile.json"
    log = root / "checks"
    settings = {
        "scene": digest(blend),
        "view": opt.view,
        "camera": s.camera.name,
        "linear": opt.linear,
        "blender": bpy.app.version_string,
        "backend": opt.device,
        "samples": opt.samples,
        "width": size[0],
        "height": size[1],
        "renderer": digest(Path(__file__)),
    }
    if not opt.check_only:
        configure(bpy, s, opt.device)
    if profile.exists():
        if json.loads(profile.read_text(encoding="utf8")) != settings:
            raise ValueError("同一输出中不能混用不同工程、渲染器或后端，请在新目录下运行")
    elif opt.check_only:
        raise FileNotFoundError(profile)
    else:
        dest.mkdir(parents=True, exist_ok=True)
        log.mkdir(parents=True, exist_ok=True)
        if opt.linear:
            linear.mkdir(parents=True, exist_ok=True)
        with profile.open("x", encoding="utf8") as file:
            json.dump(settings, file, indent=2)
    signature = digest(profile)
    expected = frames('all', opt.view)
    if opt.check_only and len(opt.frames) == len(expected):
        extra = {file.name for file in dest.glob("*.png")} - {f"{i:04d}.png" for i in expected}
        if extra:
            raise ValueError(f"第 9 镜存在多余的帧 {sorted(extra)}")
    s.render.resolution_x, s.render.resolution_y = size
    s.render.resolution_percentage = 100
    s.render.use_border = False
    s.render.use_persistent_data = True
    s.cycles.samples = opt.samples
    s.cycles.adaptive_min_samples = min(32, max(1, opt.samples // 3))
    fmt = s.render.image_settings
    fmt.file_format = "PNG"
    fmt.color_mode = "RGB"
    # 对应主项目的 RGB8 输入。这里不烘焙冷调、题签或显影转场。
    fmt.color_depth = "8"
    for f in opt.frames:
        png = dest / f"{f:04d}.png"
        receipt = log / f"{f:04d}.json"
        exr = linear / f"{f:04d}.exr"
        if receipt.exists() or opt.check_only:
            prev = json.loads(receipt.read_text(encoding="utf8"))
            if (prev["profile"], prev["frame"]) != (signature, f):
                raise ValueError(f"帧和渲染配置不匹配 {f}")
            check_frame(png, size, prev["sha256"])
            if opt.linear:
                check_linear(exr, prev["exr"])
            print("核验通过", png.name, flush=True)
            continue
        if png.exists() or (opt.linear and exr.exists()):
            raise FileExistsError(f"已有无校验记录的帧，请先检查 {png}")
        s.frame_set(f)
        start = time.monotonic()
        print("渲染", png.name, opt.device, flush=True)
        if "FINISHED" not in bpy.ops.render.render(write_still=False):
            raise RuntimeError(png.name)
        pending = log / f"{f:04d}.partial.png"
        bpy.data.images["Render Result"].save_render(str(pending), scene=s)
        sha = digest(pending)
        check_frame(pending, size, sha)
        linear_sha = None
        if opt.linear:
            scratch = log / f"{f:04d}.partial.exr"
            fmt.file_format = "OPEN_EXR"
            fmt.color_mode = "RGB"
            fmt.color_depth = "16"
            fmt.exr_codec = "PIZ"
            bpy.data.images["Render Result"].save_render(str(scratch), scene=s)
            fmt.file_format = "PNG"
            fmt.color_mode = "RGB"
            fmt.color_depth = "8"
            linear_sha = digest(scratch)
            check_linear(scratch, linear_sha)
            if exr.exists():
                raise FileExistsError(exr)
            scratch.replace(exr)
        if png.exists():
            raise FileExistsError(png)
        pending.replace(png)
        record = {
            "frame": f,
            "profile": signature,
            "sha256": sha,
            "exr": linear_sha,
            "seconds": round(time.monotonic() - start, 3),
        }
        with receipt.open("x", encoding="utf8") as file:
            json.dump(record, file, indent=2)
        print("已保存", png.name, record["seconds"], flush=True)


if __name__ == "__main__":
    main()
