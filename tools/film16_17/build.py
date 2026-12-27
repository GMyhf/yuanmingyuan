"""Pack one candidate camera into a standalone, editable Cycles scene."""

import argparse
import json
from pathlib import Path
import sys

import bpy

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.dont_write_bytecode = True
from common import HERE, SHOTS, TAKE, MID, inputs, require, verify_sources  # noqa: E402

MARKERS = {
    16: [(0, '宿墨'), (9, '移焦'), (35, '入纸'), (71, '庭前花影'), (119, '朱印')],
    17: [(0, '福海'), (17, '章名参考'), (42, '西亭'), (84, '湖上碎光'), (126, '横移'), (167, '接宝顶近景')],
}


def settings(s, n, opt):
    c = s.cycles
    c.samples = opt.samples
    c.adaptive_min_samples = (
        min(64, max(2, opt.samples // 3)) if n == 16 else min(20, max(2, opt.samples // 4))
    )
    s.render.resolution_x = opt.width
    s.render.resolution_y = opt.width * 804 // 1920
    s.render.resolution_percentage = 100
    s.render.threads_mode = 'FIXED'
    s.render.threads = 2
    fmt = s.render.image_settings
    fmt.file_format, fmt.color_mode, fmt.color_depth, fmt.compression = 'PNG', 'RGB', '8', 11
    if opt.device == 'CPU':
        c.device = 'CPU'
        return
    prefs = bpy.context.preferences.addons['cycles'].preferences
    prefs.compute_device_type = opt.device
    prefs.refresh_devices()
    devices = [d for d in prefs.devices if d.type == opt.device]
    require(0 <= opt.device_index < len(devices), 'Cycles device not found')
    for d in prefs.devices:
        d.use = d.id == devices[opt.device_index].id
    c.device = 'GPU'


def build(n, out, exact):
    require(out.suffix.lower() == '.blend', 'Use a .blend target')
    if out.exists():
        raise FileExistsError(out)
    require(
        bpy.app.background and bpy.app.factory_startup and not bpy.data.filepath,
        'Run in background factory mode without an open file',
    )
    images = verify_sources(n, inputs(n), exact)
    sys.path.insert(0, str(HERE / SHOTS[n]))
    from shot import scene
    from validate import check

    s = scene(TAKE[n])
    settings(s, n, argparse.Namespace(width=3840, samples=112, device='CPU'))
    s['sequence'] = str(n)
    s['take'] = TAKE[n]
    s['image_sha256'] = json.dumps(images, sort_keys=True)
    s['cut'] = ('V16.0 / [1806,1926)' if n == 16 else 'V16.0 / [1926,2094)') + ' / 24 fps'
    s['source'] = 'Independent V15.2 camera study for GMyhf/yuanmingyuan'
    if n == 16:
        s['reading'] = '坐看庭前花影動　一庭香雪落人衣'
    s.unit_settings.system = 'METRIC'
    s.unit_settings.length_unit = 'MILLIMETERS' if n == 16 else 'METERS'
    s.render.filepath = f'//frames/manual/{n}/'
    s.render.use_overwrite = False
    s.render.use_border = False
    s.render.use_stamp = False
    for key in dir(s.render):
        if key.startswith('use_stamp_') and isinstance(getattr(s.render, key), bool):
            setattr(s.render, key, False)
    for frame, title in MARKERS[n]:
        s.timeline_markers.new(title, frame=frame)
    s.frame_set(MID[n])
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type == 'VIEW_3D':
                space = area.spaces.active
                space.clip_start, space.clip_end = (0.002, 60) if n == 16 else (0.09, 3500)
                space.shading.type = 'SOLID'
                space.shading.color_type = 'MATERIAL'
                space.region_3d.view_perspective = 'CAMERA'
                space.region_3d.view_camera_zoom = 16
                space.overlay.show_overlays = False
    s.camera.data.passepartout_alpha = 1
    bpy.data.orphans_purge(do_recursive=True)
    for image in bpy.data.images:
        if image.source != 'FILE':
            continue
        rel = '//inputs/' + Path(image.filepath).name
        if not image.packed_file:
            image.pack()
        require(len(image.packed_files) == 1, 'Pack ' + rel)
        # Replace the full path buffer, including any old absolute suffix.
        image.packed_files[0].filepath = image.filepath_raw = '//' + '_' * 384
        image.packed_files[0].filepath = image.filepath_raw = rel
    print('SCENE', json.dumps(check(s), ensure_ascii=False), flush=True)
    out.parent.mkdir(parents=True, exist_ok=True)
    require(not out.exists(), 'Refusing to replace ' + str(out))
    result = bpy.ops.wm.save_as_mainfile(filepath=str(out), compress=True, relative_remap=False, copy=True)
    require('FINISHED' in result and out.stat().st_size > 10000000, 'Save failed')
    print('PACK OK', out.name, out.stat().st_size, flush=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('shot', type=int, choices=SHOTS)
    parser.add_argument('--out', type=Path, required=True)
    parser.add_argument('--exact', action='store_true')
    opt = parser.parse_args(sys.argv[sys.argv.index('--') + 1 :])
    build(opt.shot, opt.out.resolve(), opt.exact)
