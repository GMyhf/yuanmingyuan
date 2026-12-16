"""Balance the three albedos before wetting; retain the original UV detail."""
import bpy
from mathutils import Vector

def balance(key,tree,col):
    median={'rock_07':(.187,.109,.048),'rock_09':(.072,.043,.018),
            'namaqualand_boulder_05':(.379,.263,.145)}[key]
    target=(.176,.136,.098)
    gain=tree.nodes.new('ShaderNodeVectorMath')
    gain.operation='MULTIPLY'
    gain.inputs[1].default_value=tuple((t/m)**.82 for t,m in zip(target,median))
    tree.links.new(col.links[0].from_socket,gain.inputs[0])
    tree.links.new(gain.outputs[0],col)

def clear(scene):
    # Separate the rising core from the fine droplets sharing its old shader.
    plume=bpy.data.objects['High plume']
    mat=plume.active_material.copy()
    mat.name='Clear plume'
    plume.active_material=mat
    tree=mat.node_tree
    bs=tree.nodes['Principled BSDF']
    bs.inputs['Transmission Weight'].default_value=.995
    bs.inputs['Roughness'].default_value=.033
    bs.inputs['Base Color'].default_value=(.94,.985,1,1)
    for n in tree.nodes:
        if n.type=='MIX_SHADER':n.inputs[0].default_value=.048
    out=tree.nodes['Material Output'].inputs['Surface']
    mix=tree.nodes.new('ShaderNodeMixShader')
    mix.inputs[0].default_value=.36
    tree.links.new(out.links[0].from_socket,mix.inputs[1])
    tree.links.new(tree.nodes.new('ShaderNodeBsdfTransparent').outputs[0],mix.inputs[2])
    tree.links.new(mix.outputs[0],out)
    scene.cycles.transparent_max_bounces=12
    bpy.data.lights['Spray rim'].energy=490
    print('V129 balanced stone and clear plume',flush=True)

def camera(cam,f):
    u=((f-300)%72)/71
    u=u*u*(3-2*u)
    if f<372:
        cam.location=(-8.5+3*u,22+5*u,-3.5-1.4*u)
        target=(.5-u,43-1.2*u,-4.1-1.5*u)
        cam.data.lens=33
    else:
        cam.location=(-2.8-2.4*u,29+3*u,-4.25-.55*u)
        target=(0,41.6,-3.1-1.82*u)
        cam.data.lens=36-3*u
    cam.rotation_euler=(Vector(target)-cam.location).to_track_quat('-Z','Y').to_euler()
