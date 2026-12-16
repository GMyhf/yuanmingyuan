"""Advect breakup with launch time, including each drop's delayed rebound."""
import numpy as np
from v106_water import smooth,jets as sources

def jets(frame):
    for i,(xyz,r) in enumerate(sources(frame)):
        u=np.linspace(0,1,len(r))
        phase=frame/24-u*2.4
        neck=np.sin(phase*28+i)+.48*np.sin(phase*53-i)
        r*=1-smooth((u-.23)/.24)*smooth((neck+.63)/.94)
        r*=1-smooth((u-.39)/.19)
        yield xyz,r

def drops(frame):
    # Identical launch records on all workers, including pre-roll.
    rng=np.random.default_rng(107)
    import os
    motion=os.getenv("YMY_V124")
    n=60480 if motion else 54000
    extended=os.getenv('YMY_V129')
    if extended:n=77760
    i=np.arange(n)%9
    a=i*2.4
    birth=rng.uniform(-2.75 if motion else -2,6.25 if extended else 4.25,n)
    age=frame/24-birth
    h=7.42-.17*i+.085*np.sin(birth*24*.17+a)
    vz=np.sqrt(19.62*h)+rng.normal(0,.105,n)
    flight=(vz+np.sqrt(vz*vz+19.62*.08))/9.81
    u=age/flight
    release=rng.uniform(.21,.48,n)
    spread=np.maximum(0,np.minimum(u,1)-release)
    x=.13*np.cos(a)*(1-u)+(-1.)**i*(.68+i*.104)*u+spread*rng.normal(0,.39,n)
    y=.57+(.14+.42*u)*np.sin(a)+spread*rng.normal(0,.32,n)
    z=.44+age*(vz-4.905*age)
    size=.004+.012*rng.random(n)**2
    radius=size*smooth((u-release)/.055)
    elong=1+np.abs(vz-9.81*age)*.17
    # Secondary arcs start at the actual ballistic endpoint.
    t=age-flight
    x-=np.maximum(u-1,0)*((-1.)**i*(.68+i*.104)-.13*np.cos(a))
    y-=np.maximum(u-1,0)*.42*np.sin(a)
    after=t>0
    kick=rng.uniform(.6,2.65,n)
    z[after]=.36+(t*(kick-4.905*t))[after]
    x+=np.maximum(t,0)*rng.normal(0,.96,n)
    y+=np.maximum(t,0)*rng.normal(0,.96,n)
    elong[after]=1.25
    radius[after]*=.8
    keep=(radius>.0005)&(z>.36)
    return np.stack([x,y,z],1)[keep],(radius[:,None]*np.stack([np.ones(n),np.ones(n),elong],1))[keep],after[keep]

def translucent():
    from opening_v2 import material
    mat=material('Sunlit spray',(.83,.94,.98),.13)
    nt=mat.node_tree
    bs=nt.nodes['Principled BSDF']
    bs.inputs['IOR'].default_value=1.333
    bs.inputs['Transmission Weight'].default_value=.76
    scatter=nt.nodes.new('ShaderNodeBsdfTranslucent')
    scatter.inputs[0].default_value=(.92,.97,1,1)
    mix=nt.nodes.new('ShaderNodeMixShader')
    mix.inputs[0].default_value=.32
    nt.links.new(bs.outputs[0],mix.inputs[1])
    nt.links.new(scatter.outputs[0],mix.inputs[2])
    nt.links.new(mix.outputs[0],nt.nodes['Material Output'].inputs[0])
    return mat
