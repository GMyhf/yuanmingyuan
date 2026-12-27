"""Independent, native Cycles camera tests for Fanghu. Run in factory background mode."""

import bpy
import dusk
import palace
import garden
import water
import optics


def scene(code):
    if bpy.data.filepath or not bpy.app.background or not bpy.app.factory_startup:
        raise RuntimeError('Start Blender in background factory mode with no open file.')
    bpy.context.preferences.use_preferences_save = False
    bpy.context.preferences.filepaths.save_version = 0
    bpy.context.preferences.filepaths.file_preview_type = 'NONE'
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    bpy.data.orphans_purge(do_recursive=True)
    s = bpy.context.scene
    s.name = '方壶胜境落日 · 17'
    s.frame_start = 0
    s.frame_end = 167
    s.render.fps = 24
    s.render.fps_base = 1
    s.render.engine = 'CYCLES'
    s.render.use_motion_blur = True
    s.render.motion_blur_shutter = 0.5
    s.render.use_persistent_data = True
    s.render.dither_intensity = 1.0
    s.render.use_compositing = False
    s.render.use_sequencer = False
    c = s.cycles
    c.max_bounces = 4
    c.diffuse_bounces = 2
    c.glossy_bounces = 3
    c.transmission_bounces = 3
    c.transparent_max_bounces = 56
    c.sample_clamp_indirect = 9.0
    c.sample_clamp_direct = 50.0
    c.use_animated_seed = False
    c.seed = 17211
    c.filter_width = 1.5
    c.use_adaptive_sampling = True
    c.adaptive_threshold = 0.014
    c.denoiser = 'OPENIMAGEDENOISE'
    c.denoising_use_gpu = False
    c.denoising_prefilter = 'ACCURATE'
    c.denoising_input_passes = 'RGB_ALBEDO_NORMAL'
    c.use_denoising = True
    print('ASSEMBLE Fanghu', flush=True)
    slots, mats = palace.build()
    garden.build(slots, mats)
    water.build()
    dusk.sky(s)
    s.camera = optics.cam(code)
    s.frame_set(84)
    bpy.context.view_layer.update()
    print('SCENE OK', len(s.objects), flush=True)
    return s
