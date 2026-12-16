"""Wet dielectric layers and local shutter integration for ballistic spray."""
import bpy
import numpy as np
from v107_water import drops

def coat(mat,stone):
    tree=mat.node_tree
    node=tree.nodes.new
    link=tree.links.new
    bs=tree.nodes['Principled BSDF']
    pos=node('ShaderNodeNewGeometry').outputs['Position']
    scale=node('ShaderNodeVectorMath')
    scale.operation='MULTIPLY'
    scale.inputs[1].default_value=(3,3,2) if stone else (19,19,1.6)
    link(pos,scale.inputs[0])
    noise=node('ShaderNodeTexNoise')
    noise.inputs['Scale'].default_value=1.65
    noise.inputs['Detail'].default_value=4
    link(scale.outputs[0],noise.inputs[0])
    mask=node('ShaderNodeMapRange')
    for j,val in enumerate((.31,.66,.19 if stone else .33,1),1):
        mask.inputs[j].default_value=val
    link(noise.outputs['Fac'],mask.inputs[0])
    link(mask.outputs[0],bs.inputs['Coat Weight'])
    bs.inputs['Coat IOR'].default_value=1.333
    bs.inputs['Coat Roughness'].default_value=.105 if stone else .065
    bump=node('ShaderNodeBump')
    bump.inputs['Distance'].default_value=.009 if stone else .0025
    bump.inputs['Strength'].default_value=.32
    link(noise.outputs['Fac'],bump.inputs['Height'])
    link(bump.outputs[0],bs.inputs['Coat Normal'])

def setup(mist):
    coat(bpy.data.materials['Relief wet rock'],True)
    stag=bpy.data.objects['Stag']
    stag.active_material=stag.active_material.copy()
    coat(stag.active_material,False)
    mats=[]
    for name,opacity in [('Shutter spray',.21),('Fine haze',.028)]:
        mat=mist.copy()
        mat.name=name
        tree=mat.node_tree
        output=tree.nodes['Material Output'].inputs[0]
        mix=tree.nodes.new('ShaderNodeMixShader')
        mix.inputs[0].default_value=opacity
        tree.links.new(tree.nodes.new('ShaderNodeBsdfTransparent').outputs[0],mix.inputs[1])
        tree.links.new(output.links[0].from_socket,mix.inputs[2])
        tree.links.new(mix.outputs[0],output)
        mats.append(mat)
    return mats

def exposure(frame):
    # Five sub-exposures span 1/80 s. Leave the architecture and FLIP cache sharp.
    samples=[drops(frame+dt) for dt in np.linspace(-.15,.15,5)]
    p=np.concatenate([s[0] for s in samples])
    r=np.concatenate([s[1] for s in samples])
    r[:,:2]*=.82
    r[:,2]*=.89
    center,size,_=samples[2]
    fine=size[:,0]<.006
    haze=np.repeat(size[fine,:1]*6,3,axis=1)
    return [(p,r),(center[fine],haze)]

if __name__=='__main__':
    rows=[]
    for frame in range(53,101):
        samples,haze=exposure(frame)
        for p,r in (samples,haze):
            assert p.shape==r.shape and np.isfinite(p).all() and (r>0).all()
        rows.append([frame,len(samples[0]),len(haze[0])])
    np.savetxt('out/v108/metrics.csv',rows,delimiter=',',header='frame,shutter_samples,haze_particles',fmt='%d')
