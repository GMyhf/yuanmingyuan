"""V5 exterior look. All distances are in metres, in original garden coordinates."""
import bpy
import os
import numpy as np


def classify(name, wet):
    if wet:
        return 'water'
    if name.startswith('foliage') or name=='xyTopiary':
        return 'leaf'
    if 'brick-paving' in name or 'brick-path' in name:
        return 'paving'
    if name.startswith(('tile','xyGlazed')):
        return 'glaze'
    if name.startswith(('lacquer','painted','fuhaiTimber','xyDoor','bark')):
        return 'wood'
    if name.startswith(('marble','stone','brick','xyBrick','xyStucco','props-hanbaiyu','fuhaiMarbleNear','fuhaiWalls','fuhaiRevetment')):
        return 'stone'
    if name in ('terrainGround','fuhaiGround','xyLawn'):
        return 'ground'
    return 'other'


def leaves(p, name, rng, aerial=False, faces=None):
    # Sample the exported canopy rather than placing trees independently of their trunks.
    dist=np.linalg.norm(p.mean(0))
    willow='willow' in name
    conifer=any(s in name for s in ('pine','bai'))
    tint=np.array((.043,.102,.036) if conifer else (.115,.186,.043) if willow else (.077,.153,.032))
    span=np.ptp(p,axis=0)
    size=max(.5,np.max(span))
    n=int(np.clip(size**2*115*(70/max(45,dist))**1.45,110,22000))
    if name=='xyTopiary':
        n=min(14000,max(1500,len(p)*3))
    if name.endswith('-blob'):
        n=max(80,n//3)
    if aerial:
        n=min(4800,max(380,int(size**2*17*min(1,(475/max(dist,1))**3))))
    if aerial and os.getenv("YMY_V8"):
        n=int(n*1.55)
        tint*=rng.uniform([.82,.87,.91],[1.38,1.14,1.1])
    if aerial and os.getenv('YMY_V9'):
        n=int(n*1.28)
        tint*=rng.uniform([.65,.77,.78],[1.13,1.03,1.06])
    anchors=p[rng.integers(len(p),size=(n+6)//7)]
    if aerial:
        tri=p[faces[rng.integers(len(faces),size=len(anchors))]]
        weights=rng.dirichlet([1,1,1],size=len(anchors))
        anchors=(tri*weights[:,:,None]).sum(axis=1)
    centers=np.repeat(anchors,7,axis=0)[:n]
    scale=np.clip(dist*.0011,.055,.22)
    if aerial:
        scale=min(scale,.114 if os.getenv("YMY_V8") else .145)
    if aerial and os.getenv('YMY_V9'):
        scale*=.84
    centers=centers+rng.normal(size=(n,3))*scale*1.65
    if willow:
        centers[:,1]-=np.arange(n)%7*scale*1.12
    if aerial and os.getenv('YMY_V91'):
        from v91_detail import crown
        crown(centers,anchors,dist,willow,conifer)
        scale*=.92
    a=rng.normal(size=(n,3))
    if willow:
        a[:,1]-=3
    a/=np.maximum(np.linalg.norm(a,axis=1,keepdims=True),1e-6)
    b=np.cross(a,rng.normal(size=(n,3)))
    b/=np.maximum(np.linalg.norm(b,axis=1,keepdims=True),1e-6)
    a*=scale*rng.uniform(.7,1.85,(n,1))
    b*=scale*(.44 if willow else .78)
    verts=np.stack([centers+a,centers+b,centers-a,centers-b],axis=1)
    triangles=np.arange(n*4,dtype='i4').reshape(-1,4)[:,[0,1,2,2,3,0]].reshape(-1,3)
    colors=np.ones((n,4),dtype='f')
    colors[:,:3]=tint*rng.uniform(.42,1.65,(n,1))*rng.uniform(.79,1.19,(1,3))
    return verts.reshape(-1,3).astype('f'),triangles,np.repeat(colors,4,axis=0)


def shade(mat,group):
    if group in ('water','other'):
        return
    tr=mat.node_tree
    bs=tr.nodes.get('Principled BSDF')
    base=bs.inputs['Base Color']
    original=base.links[0].from_socket
    def node(name):
        return tr.nodes.new('ShaderNode'+name)
    link=tr.links.new
    if group=='leaf':
        bs.inputs['Roughness'].default_value=.72
        back=node('BsdfTranslucent')
        link(original,back.inputs[0])
        mix=node('MixShader')
        mix.inputs[0].default_value=.23
        link(bs.outputs[0],mix.inputs[1])
        link(back.outputs[0],mix.inputs[2])
        link(mix.outputs[0],tr.nodes.get('Material Output').inputs[0])
        return
    coord=node('TexCoord').outputs['Object']
    if group=='wood':
        warp=node('VectorMath')
        warp.operation='MULTIPLY'
        warp.inputs[1].default_value=(2.6,.19,2.6)
        link(coord,warp.inputs[0])
        coord=warp.outputs[0]
    def noise(scale):
        n=node('TexNoise')
        n.inputs['Scale'].default_value=scale
        n.inputs['Detail'].default_value=5
        link(coord,n.inputs[0])
        return n.outputs[0]
    if group=='paving':
        blocks=node('TexBrick')
        link(node('NewGeometry').outputs['Position'],blocks.inputs['Vector'])
        for key,value in [('Scale',1.35),('Brick Width',.68),('Row Height',.36),('Mortar Size',.012),('Mortar Smooth',.002)]:
            blocks.inputs[key].default_value=value
        blocks.inputs['Color1'].default_value=(.43,.385,.33,1)
        blocks.inputs['Color2'].default_value=(.245,.222,.19,1)
        blocks.inputs['Mortar'].default_value=(.14,.115,.09,1)
        link(blocks.outputs[0],base)
        edge=node('Bump')
        edge.inputs['Distance'].default_value=.007
        edge.inputs['Strength'].default_value=.55
        link(blocks.outputs[0],edge.inputs['Height'])
        link(edge.outputs[0],bs.inputs['Normal'])
        return
    coarse,fine,depth,rough,low,high={
        'stone':(.95,47,.012,.64,(.54,.48,.405),(.93,.87,.78)),
        'wood':(4,67,.003,.42,(.31,.19,.135),(.94,.77,.60)),
        'glaze':(2.7,25,.002,.43,(.47,.40,.32),(1,.96,.81)),
        'ground':(.16,11,.031,.85,(.19,.22,.12),(.73,.64,.43))
    }[group]
    ramp=node('ValToRGB')
    for e,t,c in zip(ramp.color_ramp.elements,(.23,.76),(low,high)):
        e.position=t
        e.color=(*c,1)
    link(noise(coarse),ramp.inputs[0])
    mul=node('MixRGB')
    mul.blend_type='MULTIPLY'
    mul.inputs[0].default_value=1
    link(original,mul.inputs[1])
    link(ramp.outputs[0],mul.inputs[2])
    color=mul.outputs[0]
    if group=='stone':
        ao=node('AmbientOcclusion')
        ao.samples=2
        ao.inputs['Distance'].default_value=.32
        link(color,ao.inputs['Color'])
        color=ao.outputs[0]
    link(color,base)
    bump=node('Bump')
    bump.inputs['Strength'].default_value=.32
    bump.inputs['Distance'].default_value=depth
    link(noise(fine),bump.inputs['Height'])
    link(bump.outputs[0],bs.inputs['Normal'])
    bs.inputs['Roughness'].default_value=rough


def light(scene,sun,shot):
    sky=scene.world.node_tree
    sky.nodes['Background'].inputs[1].default_value=.64
    sun.data.color=(1,.825,.625)
    sun.data.angle=.07
    sun.data.energy=3.3 if shot in (8,17) else 3.9
    sun.rotation_euler=(.97,-.84,-.36) if shot in (8,17) else (.97,-.8,-.25)
    scene.view_settings.exposure=.42 if shot==13 else 0
    scene.cycles.max_bounces=6
    scene.view_settings.look='AgX - Medium High Contrast'
    if shot==11:
        sun.rotation_euler=(.75,-.45,1.4)
        sun.data.energy=2.65
    if shot==13:
        # Diffuse bounce from the paving under the painted beams.
        for x in (-6,-20,-34):
            bpy.ops.object.light_add(type='AREA',location=(x,0,-1.12))
            lamp=bpy.context.object
            lamp.rotation_euler.x=np.pi
            lamp.data.shape='RECTANGLE'
            lamp.data.size=12
            lamp.data.size_y=1.6
            lamp.data.energy=195
            lamp.data.color=(1,.88,.72)
            lamp.data.specular_factor=0
    if shot in (8,17):
        from opening_v2 import curves,material
        paths=[]
        def ridge(y,z,r):
            pts=np.stack(np.broadcast_arrays(58.225,y,z),axis=1)
            paths.append((pts,np.full(len(pts),r)))
        for side in (-1,1):
            for bay in range(1,6):
                y=side*4.6*bay
                for step in (-.42,0,.42):
                    ridge(y+step,[-8.62,-5.26],.034)
                for h in (-7.65,-6.55,-5.45):
                    ridge([y-.83,y+.83],h,.037)
                a=np.linspace(0,2*np.pi,60)
                radius=.27+.067*np.cos(8*a)
                ridge(y+radius*np.cos(a),-5.95+radius*np.sin(a),.03)
        curves('West window tracery',material('Carved lattice',(.30,.21,.12)),paths)
