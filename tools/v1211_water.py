"""Local runoff, patina and impact response for the central court."""
import numpy as np
import bpy
import v1210_water

def setup(scene):
    from v1211_rock import carve
    carve()
    v1210_water.setup(scene)
    tree=bpy.data.materials['Stag FLIP'].node_tree
    weight=next(n for n in tree.nodes if n.type=='MAP_RANGE' and n.inputs[1].default_value < -8)
    weight.inputs[3].default_value=.34
    weight.inputs[4].default_value=.145
    for m in bpy.data.materials:
        if not m.name.startswith('Bronze patinated'):continue
        nt=m.node_tree
        new,link=nt.nodes.new,nt.links.new
        bs=nt.nodes['Principled BSDF']
        pos=new('ShaderNodeNewGeometry').outputs['Position']
        def texture(scale):
            n=new('ShaderNodeTexNoise')
            n.inputs['Scale'].default_value=scale
            n.inputs['Detail'].default_value=5
            link(pos,n.inputs['Vector'])
            return n.outputs['Fac']
        patch=new('ShaderNodeMapRange')
        for i,value in enumerate((.49,.72,0,.57),1):patch.inputs[i].default_value=value
        link(texture(4.2),patch.inputs[0])
        tone=new('ShaderNodeMixRGB')
        base=bs.inputs['Base Color']
        link(base.links[0].from_socket,tone.inputs[1])
        tone.inputs[2].default_value=(.021,.078,.061,1)
        link(patch.outputs[0],tone.inputs[0])
        link(tone.outputs[0],base)
        bump=new('ShaderNodeBump')
        bump.inputs['Distance'].default_value=.0015
        bump.inputs['Strength'].default_value=.36
        link(texture(76),bump.inputs['Height'])
        link(bs.inputs['Normal'].links[0].from_socket,bump.inputs['Normal'])
        link(bump.outputs[0],bs.inputs['Normal'])
        link(texture(3.5),bs.inputs['Coat Weight'])
        bs.inputs['Coat Roughness'].default_value=.19
    print('V1211 cast bronze and runoff',flush=True)

def camera(cam,f):
    # Preserve both endpoints of each V12.10 shot, at half the travel speed.
    v1210_water.camera(cam,300+24*((f-300)//48)+(f-300)%48*23/47)

def impacts(v,frame):
    # Short secondary ripples at the feet of the runnels; fade before the FLIP seam.
    x,y,z=v.T
    mask=(z>.30)&(z<.42)
    a,b=x[mask],y[mask]
    h=np.zeros_like(a)
    for i,(cx,cy) in enumerate(((-1.19,-1.29),(.94,-1.55),(-.61,-1.78))):
        d=np.hypot(a-cx,b-cy)
        h+=.012*np.exp(-3.4*d)*np.sin(29*d-.62*frame+2*i)
    z[mask]+=h*np.sin(np.pi*(z[mask]-.30)/.12)**2
