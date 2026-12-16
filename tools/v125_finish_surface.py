"""Local adjustments: retain the V12.4 exposure, sun and camera path."""
import bpy
import numpy as np

def surfaces():
    bpy.data.lights['Spray rim'].energy=590
    bpy.data.lights['Court bounce'].energy=670
    for name in ('Sunlit spray','Shutter spray','Fine haze','Aerated water'):
        tree=bpy.data.materials[name].node_tree
        bs=tree.nodes['Principled BSDF']
        bs.inputs['Transmission Weight'].default_value=.955
        bs.inputs['Roughness'].default_value=.055
        for node in tree.nodes:
            if node.type!='MIX_SHADER':continue
            src=node.inputs[1].links[0].from_node
            node.inputs[0].default_value=(.16 if name=='Shutter spray' else .019) if src.type=='BSDF_TRANSPARENT' else .18
    for m in bpy.data.materials:
        if not m.name.startswith('Bronze patinated'):continue
        nt=m.node_tree
        bs=nt.nodes['Principled BSDF']
        new=nt.nodes.new
        link=nt.links.new
        coord=new('ShaderNodeNewGeometry').outputs['Position']
        def grain(scale):
            n=new('ShaderNodeTexNoise')
            n.inputs['Scale'].default_value=scale
            n.inputs['Detail'].default_value=4
            link(coord,n.inputs['Vector'])
            return n.outputs['Fac']
        tarnish=grain(7.8)
        ramp=new('ShaderNodeValToRGB')
        a,b=ramp.color_ramp.elements
        a.position=.30
        a.color=(.018,.063,.051,1)
        b.position=.62
        b.color=(.24,.119,.045,1)
        link(tarnish,ramp.inputs[0])
        mix=new('ShaderNodeMixRGB')
        mix.inputs[0].default_value=.37
        base=bs.inputs['Base Color']
        link(base.links[0].from_socket,mix.inputs[1])
        link(ramp.outputs[0],mix.inputs[2])
        link(mix.outputs[0],base)
        rough=new('ShaderNodeMapRange')
        for j,val in enumerate((.29,.68,.51,.265),1):rough.inputs[j].default_value=val
        link(tarnish,rough.inputs[0])
        link(rough.outputs[0],bs.inputs['Roughness'])
        bump=new('ShaderNodeBump')
        bump.inputs['Distance'].default_value=.0009
        bump.inputs['Strength'].default_value=.26
        link(grain(158),bump.inputs['Height'])
        if bs.inputs['Normal'].links:link(bs.inputs['Normal'].links[0].from_socket,bump.inputs['Normal'])
        link(bump.outputs[0],bs.inputs['Normal'])
        bs.inputs['Coat Roughness'].default_value=.18

def turbulence(p,r,w,wave,i,sec,plume):
    # Coherent pressure variation, advected from emission time; no random resets.
    phase=i*2.39996
    pressure=np.sin(5.1*wave+phase)+.43*np.sin(9.7*wave-2*phase)
    r*=np.clip(.9+.11*pressure,.66,1.09)
    wind=.055*np.sin(sec*1.65+.5)+.024*np.sin(3*sec)
    p[:,0]+=w*(wind+.032*np.sin(11.3*wave+phase))
    p[:,1]+=w*.027*np.cos(8.7*wave+phase)
    p[:,2]+=w*(.084 if plume else .038)*pressure
