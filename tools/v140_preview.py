"""试机位：直接打开已转存场景出低清图。python tools/v140_preview.py <镜头> <宽> <采样> <标签> <帧号...>"""
import sys
from pathlib import Path
import bpy
sys.path.insert(0, str(Path(__file__).parent))
from v140_cine import direct

shot, width, spp = map(int, sys.argv[1:4])
tag = sys.argv[4]
bpy.ops.wm.open_mainfile(filepath=str(Path(f'out/v140/scenes/{shot}.blend').absolute()))
prefs = bpy.context.preferences.addons['cycles'].preferences
prefs.compute_device_type = 'OPTIX'
prefs.refresh_devices()
for d in prefs.devices:
    d.use = d.type == 'OPTIX'
scene = bpy.context.scene
scene.cycles.device = 'GPU'
scene.cycles.samples = spp
scene.render.use_persistent_data = True
scene.render.resolution_x, scene.render.resolution_y = width, width * 9 // 16
for f in map(int, sys.argv[5:]):
    direct(scene, scene.camera, bpy.data.objects['Sun'], shot, f)
    scene.render.filepath = str(Path(f'out/v140/preview/{tag}/{shot}-{f}.png').absolute())
    bpy.ops.render.render(write_still=True)
