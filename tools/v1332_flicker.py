"""Import repair first; optional sampling increase kept as a separate mode."""
from pathlib import Path
import os,json
import bpy

def setup(scene,shot):
    mode=os.environ['YMY_FLICKER_MODE'];assert mode in ('imports','imports-sampling')
    for mat in bpy.data.materials:
        family=mat.get('family','')
        if not family.startswith('flicker-') or family=='flicker-plaque' or not mat.use_nodes:continue
        tr=mat.node_tree;bs=tr.nodes.get('Principled BSDF');base=bs.inputs['Base Color'];old=base.links[0].from_socket
        if family=='flicker-gold':dark=(.22,.13,.04,1);rough=.40;metal=1.0
        elif family=='flicker-bronze':dark=(.045,.03,.02,1);rough=.40;metal=.86
        elif family=='flicker-granite':dark=(.16,.18,.18,1);rough=.70;metal=0
        else:continue
        n=tr.nodes.new('ShaderNodeTexNoise');n.inputs['Scale'].default_value=2.6;n.inputs['Detail'].default_value=2
        tr.links.new(tr.nodes.new('ShaderNodeNewGeometry').outputs['Position'],n.inputs['Vector'])
        mix=tr.nodes.new('ShaderNodeMixRGB');tr.links.new(n.outputs['Fac'],mix.inputs[0]);mix.inputs[1].default_value=dark;tr.links.new(old,mix.inputs[2]);tr.links.new(mix.outputs[0],base)
        bs.inputs['Roughness'].default_value=rough;bs.inputs['Metallic'].default_value=metal
    if mode=='imports-sampling':
        scene.cycles.adaptive_min_samples=48;scene.cycles.adaptive_threshold=.004
    report={'shot':shot,'mode':mode,'max_samples':scene.cycles.samples,'adaptive_threshold':scene.cycles.adaptive_threshold,'adaptive_min_samples':scene.cycles.adaptive_min_samples,'filter_width':scene.cycles.filter_width,'clamp_indirect':scene.cycles.sample_clamp_indirect,'seed':scene.cycles.seed,'animated_seed':scene.cycles.use_animated_seed,'exposure':scene.view_settings.exposure,'geometry_or_camera_blur_added':False}
    root=Path(os.environ['YMY_V83']);(root/f'render-settings-{shot}.json').write_text(json.dumps(report,indent=2));print('V1332_SETTINGS',json.dumps(report),flush=True)
