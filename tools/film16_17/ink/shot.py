"""Open with Blender in background factory mode. Never submit to the farm."""

import bpy
import brush
import desk
import optics


def scene(code):
    if bpy.data.filepath or not bpy.app.background or not bpy.app.factory_startup:
        raise RuntimeError('Please start in background factory mode with no files open.')
    bpy.context.preferences.use_preferences_save = False
    bpy.context.preferences.filepaths.save_version = 0
    bpy.context.preferences.filepaths.file_preview_type = 'NONE'
    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj, do_unlink=True)
    bpy.data.orphans_purge(do_recursive=True)
    s = bpy.context.scene
    s.name = '纸上春秋 · 16 ' + code
    s.frame_start = 0
    s.frame_end = 119
    s.render.fps = 24
    s.render.fps_base = 1
    s.render.engine = 'CYCLES'
    s.render.use_motion_blur = True
    s.render.motion_blur_shutter = 0.5
    s.render.use_persistent_data = True
    s.render.dither_intensity = 1.0
    s.render.use_compositing = False
    s.render.use_sequencer = False
    s.cycles.max_bounces = 5
    s.cycles.diffuse_bounces = 3
    s.cycles.glossy_bounces = 3
    s.cycles.transmission_bounces = 4
    s.cycles.transparent_max_bounces = 8
    s.cycles.sample_clamp_indirect = 3.7
    s.cycles.use_animated_seed = False
    s.cycles.seed = 16182
    s.cycles.filter_width = 1.48
    s.cycles.use_adaptive_sampling = True
    s.cycles.adaptive_threshold = 0.012
    s.cycles.denoiser = 'OPENIMAGEDENOISE'
    s.cycles.denoising_use_gpu = False
    s.cycles.denoising_prefilter = 'ACCURATE'
    s.cycles.denoising_input_passes = 'RGB_ALBEDO_NORMAL'
    s.cycles.use_denoising = True
    desk.scroll()
    brush.build()
    desk.desk()
    optics.light(s)
    optics.setup_cam(code)
    bpy.context.view_layer.update()
    s.frame_set(68)
    return s
