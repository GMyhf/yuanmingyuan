"""Local skylight bounce and mineral grain, fixed in court coordinates."""
import bpy
from mathutils import Vector

def finish():
    lamp=bpy.data.lights.new('Niche return','AREA')
    lamp.shape='DISK'
    lamp.size=2.35
    lamp.energy=135
    lamp.color=(1,.90,.77)
    obj=bpy.data.objects.new(lamp.name,lamp)
    bpy.context.collection.objects.link(obj)
    obj.location=(1.85,53.75,.85)
    obj.rotation_euler=(Vector((-.35,56.55,-.5))-obj.location).to_track_quat('-Z','Y').to_euler()
    for name in ('Relief pale','Relief ivory','Relief shadow'):
        tree=bpy.data.materials[name].node_tree
        bs=tree.nodes['Principled BSDF']
        new,link=tree.nodes.new,tree.links.new
        pos=new('ShaderNodeNewGeometry').outputs['Position']
        def grain(scale):
            noise=new('ShaderNodeTexNoise')
            noise.inputs['Scale'].default_value=scale
            noise.inputs['Detail'].default_value=3
            link(pos,noise.inputs['Vector'])
            return noise.outputs['Fac']
        tone=new('ShaderNodeValToRGB')
        a,b=tone.color_ramp.elements
        a.position=.28
        a.color=(.62,.56,.48,1)
        b.position=.71
        b.color=(1.13,1.14,1.16,1)
        link(grain(2.65),tone.inputs[0])
        mix=new('ShaderNodeMixRGB')
        mix.blend_type='MULTIPLY'
        mix.inputs[0].default_value=.43
        base=bs.inputs['Base Color']
        link(base.links[0].from_socket,mix.inputs[1])
        link(tone.outputs[0],mix.inputs[2])
        link(mix.outputs[0],base)
        bump=new('ShaderNodeBump')
        bump.inputs['Distance'].default_value=.0014
        bump.inputs['Strength'].default_value=.27
        normal=bs.inputs['Normal']
        link(normal.links[0].from_socket,bump.inputs['Normal'])
        link(grain(104),bump.inputs['Height'])
        link(bump.outputs[0],normal)
    print('V127 niche return and mineral grain',flush=True)
