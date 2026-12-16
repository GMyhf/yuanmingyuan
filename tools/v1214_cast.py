"""Static cast poses. Preserve facial fittings, outlets and all bearing points."""
import bpy
import numpy as np
from mathutils import Vector

def shape(p,deer,pose,station):
    x,y,z=p.T.copy()
    side=np.tanh(x/.045)
    def ease(t):
        t=np.clip(t,0,1)
        return t*t*(3-2*t)
    if deer:
        h,u=y-.86,z
        mask=ease((y-.105)/.12)*ease((1.27-y)/.16)
    else:
        a=(0,-.05,-.4)[pose]
        dy=y-.48-(0,.06,0)[pose]
        h=dy*np.cos(a)+(z+.24)*np.sin(a)
        u=-.24-dy*np.sin(a)+(z+.24)*np.cos(a)
        mask=ease((y-y.min()-.052)/.11)*ease((.212-h)/.09)
    def band(c,d,w,l,k=0):
        return np.exp(-((u-c+k*(h-d))/w)**2-((h-d)/l)**2)
    # Model the outer shoulder, hollow behind the elbow and oblique flank.
    r=1. if deer else .72
    blade=.30 if deer else .25
    hip=-.34 if deer else -.22
    relief=(.017*band(blade,-.07,.084*r,.14*r,-.23)
            -.012*band(blade-.105,-.048,.04*r,.145*r,.34)
            +.014*band(hip,-.115,.09*r,.16*r,-.49)
            -.011*band(hip-.083,-.10,.04*r,.13*r,-.49)
            -.016*band(-.105,-.064,.13,.092*r,.6))
    dx=side*r*relief
    dy=.029*r*band(-.105,-.136*r,.148,.08*r,.45)-.018*r*band(.185,-.13*r,.10,.09*r)
    if deer:
        # Carry one knee forward, fold the pastern, brace the opposite shoulder.
        lifted=ease((x-.015)/.062)*ease((u-.12)/.15)
        knee=lifted*band(.445,-.346,.15,.16)
        hoof=lifted*band(.38,-.604,.13,.12)
        dz=.061*knee-.024*hoof+.023*side*band(.27,.01,.17,.19)
        dy+=.034*knee+.049*hoof+.017*side*band(.29,.012,.16,.145)
        dx+=.021*knee+.019*band(.17,.018,.32,.18)
        dx+=side*.013*band(.445,.218,.034,.152,-.54)
    else:
        lean=np.sin(2.13*station+.7)
        fore=band((.42,.15,.49)[pose],(-.24,-.145,-.085)[pose],.255,.17)
        reach=(.041,.024,.059)[pose]
        dz=side*reach*fore+.019*band(.21,0,.17,.12)
        dy+=side*fore*(.026,.014,.045)[pose]+(.026 if pose==2 else -.018)*band(.21,0,.19,.135)
        dx+=lean*.036*band(.05,0,.36,.19)+side*.021*fore
    delta=np.column_stack([dx,dy,dz])*mask[:,None]
    assert np.isfinite(delta).all() and not delta[y<y.min()+.045].any()
    return p+delta

def portrait(cam):
    cam.location=(-7.1,34.1,-5.62)
    cam.rotation_euler=(Vector((.24,41.58,-5.18))-cam.location).to_track_quat('-Z','Y').to_euler()
    cam.data.lens=32

def bronze():
    for m in bpy.data.materials:
        if not m.name.startswith('Bronze patinated'):continue
        nt=m.node_tree
        new,link=nt.nodes.new,nt.links.new
        bs=nt.nodes['Principled BSDF']
        geom=new('ShaderNodeNewGeometry')
        def noise(scale):
            t=new('ShaderNodeTexNoise')
            t.inputs['Scale'].default_value=scale
            t.inputs['Detail'].default_value=4
            link(geom.outputs['Position'],t.inputs['Vector'])
            return t.outputs['Fac']
        # Subtle cool deposits in occluded seams; leave the exposed metal warm.
        ao=new('ShaderNodeAmbientOcclusion')
        ao.samples=4
        ao.inputs['Distance'].default_value=.085
        mask=new('ShaderNodeMapRange')
        for i,v in enumerate((.24,.98,.64,.035),1):mask.inputs[i].default_value=v
        link(ao.outputs['AO'],mask.inputs[0])
        tint=new('ShaderNodeMixRGB')
        base=bs.inputs['Base Color']
        link(base.links[0].from_socket,tint.inputs[1])
        tint.inputs[2].default_value=(.025,.074,.059,1)
        link(mask.outputs[0],tint.inputs[0])
        link(tint.outputs[0],base)
        bump=new('ShaderNodeBump')
        bump.inputs['Distance'].default_value=.00065
        bump.inputs['Strength'].default_value=.32
        link(noise(235),bump.inputs['Height'])
        link(bs.inputs['Normal'].links[0].from_socket,bump.inputs['Normal'])
        link(bump.outputs[0],bs.inputs['Normal'])
        coat=new('ShaderNodeMapRange')
        for i,v in enumerate((.28,.71,.08,.32),1):coat.inputs[i].default_value=v
        link(noise(8),coat.inputs[0])
        link(coat.outputs[0],bs.inputs['Coat Weight'])
        bs.inputs['Coat Roughness'].default_value=.255
        print('V1214 bronze',m.name,flush=True)
