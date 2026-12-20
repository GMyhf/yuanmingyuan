"""World-space bark, root flare, and restrained cloth follow-through."""
from pathlib import Path
import bpy
import numpy as np

def plant(tree,h,soil):
    from dashuifa_v6 import mesh
    mat=tree.data.materials[0].copy()
    tree.data.materials[0]=mat
    tr=mat.node_tree
    bs=tr.nodes['Principled BSDF']
    def node(kind):return tr.nodes.new('ShaderNode'+kind)
    link=tr.links.new
    vec=node('VectorMath');vec.operation='SCALE'
    link(node('NewGeometry').outputs['Position'],vec.inputs[0])
    vec.inputs['Scale'].default_value=1/1.8
    def box(name):
        tex=node('TexImage')
        tex.image=bpy.data.images.load(str(Path(__file__).with_name(name+'.jpg')))
        if name!='Diffuse':tex.image.colorspace_settings.name='Non-Color'
        tex.projection='BOX';tex.projection_blend=.29
        link(vec.outputs[0],tex.inputs[0])
        return tex.outputs[0]
    tone=node('MixRGB');tone.blend_type='MULTIPLY'
    tone.inputs[0].default_value=1
    tone.inputs[2].default_value=(.53,.5,.45,1)
    link(box('Diffuse'),tone.inputs[1]);link(tone.outputs[0],bs.inputs['Base Color'])
    bump=node('Bump');bump.inputs['Strength'].default_value=.48
    bump.inputs['Distance'].default_value=.012
    link(box('Displacement'),bump.inputs['Height']);link(bump.outputs[0],bs.inputs['Normal'])
    bs.inputs['Roughness'].default_value=.87
    origin=np.array([tree.location.x,tree.location.y,h+.0465])
    # An uneven bank under the flare, fading below the existing soil before the curb.
    def grid(name,p,m,closed=False):
        n,k,_=p.shape
        a,b=np.indices((n-1,k if closed else k-1))
        i=a*k+b;j=a*k+(b+1)%k
        faces=np.stack((i,j,j+k,i+k),-1).reshape(-1,4)
        mesh(name,(p.reshape(-1,3)+origin).tolist(),faces.tolist(),m,True)
    y,x=np.mgrid[-1:1:101j,-1:1:101j]
    z=.106*np.exp(-6*(x*x+y*y))+.012*np.sin(14*x+4*y)*np.cos(17*y)-.016
    grid('Loam bank',np.stack([x,y,z],-1),soil)
    rng=np.random.default_rng(59)
    for i in range(8):
        a=i*np.pi/4+rng.uniform(-.22,.22)
        t=np.linspace(0,1,48)[:,None]
        theta=np.arange(24)*np.pi/12
        r=.085+rng.uniform(.49,.86)*t
        w=rng.uniform(.072,.115)*(1-t)**1.45
        d=w*np.cos(theta)+.045*np.sin(t*5+i)*t
        z=.36*(1-t)**4+.058*(1-t)-.034+.83*w*np.sin(theta)
        grid('Buttress',np.stack([r*np.cos(a)-d*np.sin(a),r*np.sin(a)+d*np.cos(a),z],-1),mat,True)

def cloth(obj,p,q,role,weights,t):
    phase=2.32*t-.62
    x,y,z=p.T
    if role=='coat' or obj.name.startswith('Actor fitted hem'):
        # Keep the binding and the skirt in the same deformation field.
        w=np.clip((.956-z)/.29,0,1)
        w=w*w*(3-2*w)
        a=np.arctan2(y,x)
        fold=.011*np.sin(7*a+2*z)+.006*np.cos(11*a-3*z)
        q[:,0]+=w*(.10*x+fold*np.cos(a))
        q[:,1]+=w*(.16*y+fold*np.sin(a)-.023*np.sin(phase-.48))
        q[:,2]+=w*(.025*np.sin(a+.4)+.012*np.cos(3*a)+.009*np.sin(phase-.4+a))
    if role=='coat':
        # Flex through the middle of the sleeve, pin the wrist and shoulder.
        u=np.clip(weights,0,1)
        elbow=16*(u*(1-u))**2
        q[:,0]+=.016*elbow*np.sign(x)*np.cos(phase-.25)
        q[:,2]+=.026*elbow*np.sin(phase-.34)
    if role=='cuff':
        rings=q.reshape(7,48,3)
        center=rings.mean(axis=1,keepdims=True)
        axis=center[-1]-center[0]
        rings[:]=center+(rings-center)*np.array([1,1.03,1.07,1.09,1.12,1.10,.97])[:,None,None]
        rings+=np.linspace(0,.31,7)[:,None,None]*axis
