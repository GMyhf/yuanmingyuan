"""Interpretive modelling for the afternoon court, in the existing cast poses."""
import numpy as np
import bpy
from dashuifa_v6 import mesh, block

def musculature(p,deer,pose):
    x,y,z=p.T
    if deer:
        h,u=y-.86,z
    else:
        a=(0,-.05,-.4)[pose]
        dy=y-.48-(0,.06,0)[pose]
        h=dy*np.cos(a)+(z+.24)*np.sin(a)
        u=-.24-dy*np.sin(a)+(z+.24)*np.cos(a)
    def fold(c,d,w,l,k):
        return np.exp(-((u-c+k*(h-d))/w)**2-((h-d)/l)**2)
    # Model both margins of the scapula and the separation of the hamstrings.
    hip=-.38 if deer else -.24
    blade=.28 if deer else .245
    delta=(.105*fold(blade,.018,.048,.15,.49)
           -.069*fold(blade-.075,.013,.026,.133,.49)
           +.086*fold(hip,-.045,.069,.166,-.32)
           -.075*fold(hip+.092,-.07,.029,.128,-.32))
    if deer:
        delta+=.107*fold(.432,.285,.042,.17,-.47)-.064*fold(.49,.285,.023,.15,-.47)
    x*=1+delta
    return p

def court():
    ivory=bpy.data.materials['Relief ivory']
    pale=bpy.data.materials['Relief pale']
    # Recessed shell: a continuous fluted bed beneath the original 13 ribs.
    t,a=np.meshgrid(np.linspace(.018,1,65),np.linspace(-1.2675,1.2675,261),indexing='ij')
    rib=.5+.5*np.cos(2*np.pi*a/.195)
    r=t*(1.025+.052*rib)
    x=1.21*r*np.sin(a)
    z=-1.1+1.92*r*np.cos(a)
    y=56.535-.22*np.sin(np.pi*r)+.108*r*(1-rib)-.086*t**14
    n=a.shape[1]
    faces=[(k,k+1,k+n+1,k+n) for k in range(t.size-n) if k%n!=n-1]
    shell=mesh('Fluted conch',np.stack([x,y,z],2).reshape(-1,3).tolist(),faces,pale,True)
    shell.modifiers.new('Shell return','SOLIDIFY').thickness=.068
    for j in range(5):
        cuts=[-2.36,-1.55,0,1.55,2.36] if j%2 else [-2.36,-.79,.79,2.36]
        for l,r in zip(cuts,cuts[1:]):
            block((l+r)/2,56.86,-.94+j*.56,r-l-.012,.20,.548,ivory)
    # Recessed dentils under the square abaci; continue around both returns.
    for side in (-1,1):
        cx=side*5.66
        for j in range(-6,7):
            block(cx+j*.162,52.669,1.565,.113,.152,.165,pale)
            for sign in (-1,1):
                block(cx+sign*1.13,53.8+j*.162,1.565,.152,.113,.165,pale)
    for m in bpy.data.materials:
        if not m.name.startswith('Bronze patinated'):continue
        nt=m.node_tree
        bs=nt.nodes['Principled BSDF']
        # Existing patina also drives the interruption of the polished wax film.
        rough=bs.inputs['Roughness'].links[0].from_node
        rough.inputs[3].default_value=.58
        rough.inputs[4].default_value=.325
        bs.inputs['Coat Roughness'].default_value=.255
        metal=nt.nodes.new('ShaderNodeMapRange')
        for i,v in enumerate((.32,.58,.89,.48),1):metal.inputs[i].default_value=v
        nt.links.new(rough.outputs[0],metal.inputs[0])
        nt.links.new(metal.outputs[0],bs.inputs['Metallic'])
    print('V126 conch, ashlar, dentils and bronze installed',flush=True)
