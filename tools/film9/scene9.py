"""第 9 镜单独生成、试拍与封装。"""
from pathlib import Path
import argparse,sys,time,os
import bpy
import numpy as np

sys.dont_write_bytecode=True
HERE=Path(__file__).resolve().parent
sys.path.insert(0,str(HERE))
import finish9,geometry9,garden9,light9,hydraulic,front9,casting9

OUT=HERE.parents[1]/'out/film9'


def device(s,backend):
    if backend=='CPU':
        s.cycles.device='CPU'
        return
    cfg=bpy.context.preferences.addons['cycles'].preferences
    cfg.compute_device_type=backend
    cfg.refresh_devices()
    for d in cfg.devices:
        d.use=d.type==backend
    if not any(d.use for d in cfg.devices):
        raise RuntimeError('未找到 '+backend)
    s.cycles.device='GPU'


def photo(s,width,samples,dev):
    r=s.render
    r.engine='CYCLES'
    r.resolution_percentage=100
    r.resolution_x=width
    r.resolution_y=width*9//16
    r.image_settings.file_format='PNG'
    r.image_settings.color_mode='RGB'
    r.image_settings.color_depth='8'
    r.image_settings.compression=17
    r.film_transparent=False
    r.fps=24;r.fps_base=1
    r.dither_intensity=1
    r.use_border=False
    r.use_motion_blur=True
    r.motion_blur_shutter=.5
    r.use_persistent_data=True
    r.use_compositing=False
    r.use_sequencer=False
    c=s.cycles
    c.samples=samples
    c.use_adaptive_sampling=True
    c.adaptive_min_samples=min(32,max(2,samples//3))
    c.adaptive_threshold=.012
    c.use_denoising=True
    c.denoiser='OPENIMAGEDENOISE'
    c.denoising_use_gpu=False
    c.denoising_prefilter="ACCURATE"
    c.denoising_input_passes="RGB_ALBEDO_NORMAL"
    c.max_bounces=7
    c.glossy_bounces=4
    c.diffuse_bounces=4
    c.transmission_bounces=6
    c.transparent_max_bounces=12
    c.volume_bounces=0
    c.sample_clamp_indirect=4.
    c.use_animated_seed=False
    c.seed=9101
    c.filter_width=1.42
    device(s,dev)


def build(s,opt):
    s.frame_start=108;s.frame_end=335
    tick=time.monotonic()
    def message(line):print(line,round(time.monotonic()-tick,2),flush=True)
    finish9.existing()
    message('Materials')
    casting9.spread(s)
    casting9.bear(s)
    front9.build(s)
    message('Carved facade')
    geometry9.pavement()
    geometry9.coping()
    geometry9.boulders()
    message('Court')
    garden9.parterre();garden9.scatter()
    garden9.wood(opt.motion)
    garden9.shrubs()
    message('Grove')
    hydraulic.build(s,opt.motion,opt.frame)
    message('Water')
    light9.setup(s,opt.look)
    light9.camera(s,opt.frame)
    photo(s,opt.width,opt.samples,opt.device)
    bpy.ops.object.select_all(action='DESELECT')
    bpy.context.view_layer.objects.active=s.camera
    bpy.data.orphans_purge(do_recursive=True)
    bpy.context.view_layer.update()
    s.frame_set(opt.frame)
    message('Ready')
    print('Built',len(s.objects),sum(len(m.vertices) for m in bpy.data.meshes),flush=True)


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--frame',type=int,default=167)
    parser.add_argument('--look',default='court')
    parser.add_argument('--width',type=int,default=1280)
    parser.add_argument('--samples',type=int,default=14)
    parser.add_argument('--device',default='OPTIX')
    parser.add_argument('--name',default='first')
    parser.add_argument('--motion',action='store_true')
    opt=parser.parse_args(sys.argv[sys.argv.index('--')+1:])
    p=OUT/'stills'/(opt.name+'.png')
    if p.exists():raise FileExistsError(p)
    p.parent.mkdir(exist_ok=True,parents=True)
    if not bpy.app.background or not bpy.app.factory_startup or Path(bpy.data.filepath).resolve()!=OUT/'cast.blend':
        raise RuntimeError("请载入本地生成的 cast.blend")
    prefs=bpy.context.preferences
    prefs.use_preferences_save=False
    prefs.filepaths.file_preview_type='NONE'
    s=bpy.context.scene
    build(s,opt)
    tick=time.monotonic()
    s.render.filepath=str(p)
    if 'FINISHED' not in bpy.ops.render.render(write_still=True):raise RuntimeError('render')
    print('Saved',p.name,round(time.monotonic()-tick,2),flush=True)

if __name__=='__main__':
    main()
