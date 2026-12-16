"""Optical correction for the cached FLIP sheet over the stag pedestal."""
import bpy
import numpy as np

def finish(scene):
    scene.cycles.transparent_max_bounces=18
    for name in ('Stag FLIP','Stag spray'):
        tree=bpy.data.materials[name].node_tree
        bs=tree.nodes['Principled BSDF']
        bs.inputs['Transmission Weight'].default_value=1
        bs.inputs['Base Color'].default_value=(.983,.996,1,1)
        bs.inputs['Roughness'].default_value=.045
        bs.inputs['IOR'].default_value=1.333
        new,link=tree.nodes.new,tree.links.new
        mix=new('ShaderNodeMixShader')
        link(new('ShaderNodeBsdfTransparent').outputs[0],mix.inputs[1])
        link(bs.outputs[0],mix.inputs[2])
        link(mix.outputs[0],tree.nodes['Material Output'].inputs['Surface'])
        if name=='Stag spray':
            mix.inputs[0].default_value=.48
            continue
        # Reduce refraction through stacked faces near the stone, retain edge glints.
        z=new('ShaderNodeSeparateXYZ')
        link(new('ShaderNodeNewGeometry').outputs['Position'],z.inputs[0])
        weight=new('ShaderNodeMapRange')
        for i,x in enumerate((-7.68,-6.68,.085,.37),1):weight.inputs[i].default_value=x
        link(z.outputs['Z'],weight.inputs[0])
        fr=new('ShaderNodeFresnel')
        fr.inputs['IOR'].default_value=1.333
        add=new('ShaderNodeMath')
        add.operation='MULTIPLY_ADD'
        add.inputs[1].default_value=.21
        link(fr.outputs[0],add.inputs[0])
        link(weight.outputs[0],add.inputs[2])
        link(add.outputs[0],mix.inputs[0])
    rock=bpy.data.materials['Relief wet rock'].node_tree.nodes['Principled BSDF']
    rock.inputs['Coat Roughness'].default_value=.19
    print('Contact film and spray installed',flush=True)

def droplets(p):
    # Stable size distribution in world space, with slight vertical elongation.
    s=.0018+.0034*(.5+.5*np.sin(p@[11.,19.,7.]))**2
    return s[:,None,None]*np.array([.82,.82,1.54])
