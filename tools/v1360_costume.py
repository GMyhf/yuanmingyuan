"""Boatman: dye, fibre and bamboo markings stay fixed in rest coordinates."""
import numpy as np
from v1331_grip import AXIS
from v1352_people import ease

def fabric(m,lo,hi):
    tr=m.node_tree
    bs=tr.nodes['Principled BSDF']
    ramp=next(n for n in tr.nodes if n.type=='VALTORGB')
    for e,c,t in zip(ramp.color_ramp.elements,[lo,hi],[.24,.76]):
        e.color=(*c,1)
        e.position=t
    bs.inputs['Sheen Weight'].default_value=.075
    bs.inputs['Specular IOR Level'].default_value=.14
    for n in tr.nodes:
        if n.type=='TEX_NOISE':
            n.inputs['Scale'].default_value=42 if n.inputs['Scale'].default_value<100 else 135
            n.inputs['Detail'].default_value=3
        if n.type=='BUMP':
            n.inputs['Strength'].default_value=.38
            n.inputs['Distance'].default_value=.0012

def bamboo(m):
    tr=m.node_tree
    def node(k):return tr.nodes.new('ShaderNode'+k)
    link=tr.links.new
    a=node('Attribute');a.attribute_name='actor_rest'
    dot=node('VectorMath');dot.operation='DOT_PRODUCT'
    dot.inputs[1].default_value=AXIS.tolist()
    link(a.outputs['Vector'],dot.inputs[0])
    phase=node('Math');phase.operation='MULTIPLY';phase.inputs[1].default_value=3.32
    link(dot.outputs['Value'],phase.inputs[0])
    fract=node('Math');fract.operation='FRACT';link(phase.outputs[0],fract.inputs[0])
    r=node('ValToRGB');link(fract.outputs[0],r.inputs[0])
    stops=r.color_ramp.elements
    stops[0].color=(.094,.046,.014,1)
    stops[1].color=stops[0].color
    for t,c in [(.012,(.43,.26,.09)),(.027,(.16,.076,.021)),(.09,(.26,.137,.038)),(.79,(.31,.16,.048)),(.976,(.22,.11,.028))]:
        stops.new(t).color=(*c,1)
    bs=tr.nodes['Principled BSDF']
    link(r.outputs[0],bs.inputs['Base Color'])
    bump=node('Bump');bump.inputs['Distance'].default_value=.004
    link(r.outputs[0],bump.inputs['Height']);link(bump.outputs[0],bs.inputs['Normal'])

def setup(root):
    mats={o.data.materials[0] for o in root.children if o.type=='MESH' and o.data.materials}
    for m in mats:
        if m.name.startswith('Actor woven cloth'):fabric(m,(.023,.054,.083),(.092,.164,.205))
        elif m.name.startswith('Actor woven edging'):fabric(m,(.013,.026,.045),(.049,.085,.107))
        elif m.name.startswith('Actor dark cloth'):fabric(m,(.012,.016,.021),(.052,.060,.066))
        elif m.name.startswith('Actor bamboo'):bamboo(m)
    straw=None
    for o in list(root.children):
        if o.name.startswith('Actor radial straw weave'):
            if straw is not None:
                o.data.materials[0]=straw
                continue
            straw=o.data.materials[0].copy()
            o.data.materials[0]=straw
            bs=o.data.materials[0].node_tree.nodes['Principled BSDF']
            tr=o.data.materials[0].node_tree
            for l in list(bs.inputs['Base Color'].links):tr.links.remove(l)
            bs.inputs['Base Color'].default_value=(.19,.104,.032,1)
        if o.name.startswith('Actor braid'):
            # Replace the straight four-ring strip with three interlaced locks.
            from v1333_people import tube
            t=np.linspace(0,1,100)
            for j in range(3):
                a=t*39+j*2*np.pi/3
                r=.013*(1-.57*t)
                pts=np.column_stack([.018*np.sin(t*4)+r*np.cos(a),
                     .104-.23*t+.051*t*t+.58*r*np.sin(a),1.56-.45*t])
                lock=tube('Queue strand',pts,.0115*(1-.68*t),o.data.materials[0],10)
                lock.parent=root
            o.hide_render=True

def fit(o,p,w):
    x,y,z=p.T.copy()
    if o.name.startswith('Actor loose trousers'):
        # Tuck the thigh beneath the skirt without moving the planted shoes.
        tuck=ease((z-.49)/.18)
        p[:,:2]*=(1-.23*tuck[:,None])
        rings=p.reshape(91,40,3)
        centre=rings.mean(1,keepdims=True)
        a=np.arange(40)[None,:]*np.pi/20
        t=np.linspace(0,1,91)[:,None]
        gather=.105*np.sin(62*t+2.3*np.cos(a))*np.exp(-((t-.43)/.14)**2)
        rings+=(rings-centre)*gather[:,:,None]
    if o.get('actor_role')=='coat':
        # Shape the upper sleeve around the shoulder-to-elbow line.
        for side in (-1,1):
            start=np.array([side*.147,.116,1.295])
            d=np.array([side*.236,.14+.16*(.265+side*.087),1.065+side*.087])-start
            u=np.clip((p-start)@d/(d@d),0,1)
            delta=p-start-u[:,None]*d
            r=np.linalg.norm(delta,axis=1)
            mask=ease((side*x-.116)/.073)*ease((.147-r)/.04)*ease((.88-w)/.36)
            crease=.087*np.sin(19*u+22*delta[:,1])*ease((u-.38)/.29)
            p+=delta*((-.155+crease)*mask)[:,None]
        hip=ease((.89-z)/.2)
        p[:,1]+=hip*(.009*np.sin(41*x+7*z)+.013*np.tanh(19*y))
    if o.name.startswith('Actor fitted hem'):
        hip=ease((.89-z)/.2)
        p[:,1]+=hip*(.009*np.sin(41*x+7*z)+.013*np.tanh(19*y))
