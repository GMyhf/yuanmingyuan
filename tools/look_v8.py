"""Five V8 lighting and material studies; all coordinates in scene metres."""
import os
import bpy
import numpy as np
from opening_v2 import curves, material

def grain(mat, scale, colors, strength, depth, stretch=(1,1,1), replace=False):
    tr=mat.node_tree
    bs=tr.nodes.get('Principled BSDF')
    if not bs: return
    link=tr.links.new
    node=lambda t:tr.nodes.new('ShaderNode'+t)
    vec=node('VectorMath')
    vec.operation='MULTIPLY'
    vec.inputs[1].default_value=stretch
    link(node('NewGeometry').outputs['Position'],vec.inputs[0])
    def noise(s):
        n=node('TexNoise')
        n.inputs['Scale'].default_value=s
        n.inputs['Detail'].default_value=5
        link(vec.outputs[0],n.inputs[0])
        return n.outputs[0]
    ramp=node('ValToRGB')
    low,high=ramp.color_ramp.elements
    for e,x,c in zip((low,high),(.32,.68),colors):
        e.position=x
        e.color=(*c,1)
    link(noise(scale),ramp.inputs[0])
    base=bs.inputs['Base Color']
    mix=node('MixRGB')
    mix.blend_type='MIX' if replace else 'MULTIPLY'
    mix.inputs[0].default_value=strength
    if base.links: link(base.links[0].from_socket,mix.inputs[1])
    else: mix.inputs[1].default_value=base.default_value
    link(ramp.outputs[0],mix.inputs[2])
    link(mix.outputs[0],base)
    if depth:
        bump=node('Bump')
        normal=bs.inputs['Normal']
        if normal.links: link(normal.links[0].from_socket,bump.inputs['Normal'])
        bump.inputs['Strength'].default_value=.32
        bump.inputs['Distance'].default_value=depth
        link(noise(scale*9),bump.inputs['Height'])
        link(bump.outputs[0],normal)

def stroke(paths,x,y,z,r):
    pts=np.stack(np.broadcast_arrays(x,y,z),axis=1)
    paths.append((pts,np.broadcast_to(r,len(pts))))

def coping():
    relief=[]
    a=np.linspace(0,np.pi*2,65)
    for u in np.linspace(-1.4,1.4,46):
        def local(dx,z,r):
            stroke(relief,15.46*np.sin(u)+dx*np.cos(u),47-13.46*np.cos(u)+dx*np.sin(u),z,r)
        for sign in (-1,1):
            t=np.linspace(0,1,48)
            local(sign*(.10+.29*t),-8.12+.095*np.sin(2*np.pi*t),.018)
            local(sign*(.27+.056*np.cos(a)),-8.12+.056*np.sin(a),.014)
        r=.106+.03*np.cos(8*a)
        local(r*np.cos(a),-8.12+r*np.sin(a),.024)
        local(.044*np.cos(a),-8.12+.044*np.sin(a),.029)
    curves('Carved basin frieze',material('Pale carving',(.51,.432,.32)),relief)

def gallery():
    from dashuifa_v6 import lathe
    gold=material('Aged gilt',(.62,.32,.075),.32)
    gold.node_tree.nodes.get('Principled BSDF').inputs['Metallic'].default_value=.64
    silk=material('Silk lantern',(.48,.035,.012),.62)
    bs=silk.node_tree.nodes.get('Principled BSDF')
    bs.inputs['Emission Color'].default_value=(.86,.082,.013,1)
    bs.inputs['Emission Strength'].default_value=.38
    paths=[]
    t=np.linspace(0,1,90)
    for j,x in enumerate(np.arange(-2.32,-39,-3.36)):
        for sign in (-1,1):
            stroke(paths,x+.002,2.34*t-1.17,1.064+sign*(.034+.015*np.cos(t*18*np.pi)),.0038)
        if j%2 or j<2: continue
        for y in (-.86,.86):
            cx=x-.084
            z=.57
            lathe(cx,y,[(z-.164,.074),(z-.13,.118),(z-.075,.152),(z,.162),(z+.075,.152),(z+.13,.118),(z+.164,.074)],silk,32)
            for h in (-.19,.165):
                lathe(cx,y,[(z+h,.083),(z+h+.025,.083)],gold)
            stroke(paths,cx,y,[z+.18,.98],.006)
            for a in np.arange(12)*np.pi/6:
                r=np.interp(t,[0,.1,.27,.5,.73,.9,1],[.075,.12,.154,.164,.154,.12,.075])
                stroke(paths,cx+r*np.cos(a),y+r*np.sin(a),z-.164+.328*t,.0027)
            for dy in np.linspace(-.018,.018,8):
                stroke(paths,cx,y+dy*t,z-.19-.126*t,.0024)
    curves('Silk ribs and gilt vines',gold,paths)

def spindrift():
    obj=bpy.data.objects['Water clock']
    p=np.array([v.co[:] for v in obj.data.vertices]).reshape(12,96,8,3).mean(2)
    rng=np.random.default_rng(73)
    k=rng.integers(0,12,8600)
    t=rng.uniform(2,94,len(k))
    i=t.astype(int)
    center=p[k,i]+(p[k,i+1]-p[k,i])*(t-i)[:,None]
    center+=rng.normal(size=center.shape)*(.009+.073*(t/96)**2)[:,None]
    r=rng.uniform(.0015,.009,(len(k),1,1))
    from dashuifa_v6 import mesh
    v=center[:,None,:]+r*np.array([[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1.6],[0,0,-1.6]])
    f=np.array([(a,b,c) for a in (0,1) for b in (2,3) for c in (4,5)])
    mesh('Mist beads',v.reshape(-1,3).tolist(),(f+np.arange(len(k))[:,None,None]*6).reshape(-1,3).tolist(),material('Silver spray',(.64,.82,.95),.15),True)

def window():
    from mathutils import noise
    # Fine weeping branches outside the left casement and layered terrain.
    rng=np.random.default_rng(749)
    from dashuifa_v6 import mesh
    paths=[]
    leaf=material('Willow tips',(.115,.235,.037))
    verts=[]
    for _ in range(68):
        x=rng.uniform(-5.5,-4.45)
        y=rng.uniform(-2.55,-.78)
        length=rng.uniform(.65,2.24)*min(1,abs(y)*.72)
        t=np.linspace(0,1,35)
        xyz=np.stack([x+.11*np.sin(t*3),y+.21*t+.032*np.sin(8*t+y),3.44-t*length],axis=1)
        paths.append((xyz,.006*(1-.8*t)))
        for i,c in enumerate(xyz[1:]):
            delta=np.array([rng.uniform(-.06,.06),(-1)**i*rng.uniform(.021,.065),-rng.uniform(.065,.15)])
            b=np.array([.005,.011,0])
            verts.extend([c,c+delta*.4+b,c+delta,c+delta*.4-b])
    curves('Willow branches',material('Twig',(.067,.042,.013)),paths)
    mesh('Spring leaves',verts,np.arange(len(verts)).reshape(-1,4).tolist(),leaf)
    for obj in bpy.context.scene.objects:
        if obj.name.startswith('West hills'):
            for v in obj.data.vertices:
                x,y,z=v.co
                v.co.z+=max(z,0)*sum(amp*noise.noise((x*freq*.45,y*freq,z*.12))
                                      for amp,freq in ((.14,.38),(.066,.94),(.023,2.7)))
        if obj.name.startswith('Shore grove'):
            obj.scale.z*=rng.uniform(.75,1.68)
            obj.rotation_euler.x=rng.uniform(-.28,.28)
    for mat in bpy.data.materials:
        if mat.name.startswith(('Atmospheric perspective','Shore foliage','Sky haze')):
            bs=mat.node_tree.nodes.get('Principled BSDF')
            sky=mat.name.startswith('Sky')
            grain(mat,.068 if sky else 1.2,((.27,.52,.78) if sky else (.36,.52,.36),(1.25,1.18,1.05)),.83,0 if sky else .042,(1,1,2.2))
            mat.node_tree.links.new(bs.inputs[0].links[0].from_socket,bs.inputs['Emission Color'])
        if mat.name=='Lake':
            bs=mat.node_tree.nodes.get('Principled BSDF')
            bs.inputs['Roughness'].default_value=.095
            bs.inputs['Emission Strength'].default_value=.19

def refine(scene,shot,sun):
    if shot==92:
        window()
        scene.view_settings.exposure=.16
        return
    if shot==9 and not os.getenv('YMY_V102'): coping()
    if shot==13: gallery()
    sun.data.color={5:(1,.78,.50),9:(1,.814,.61),13:(1,.775,.48),17:(1,.826,.65)}[shot]
    sun.rotation_euler={5:(1.08,-.84,-.72),9:(1.17,-.94,-.34),13:(1.22,-.51,.36),17:(1.16,-.67,-.36)}[shot]
    sun.data.angle=.066
    sun.data.energy={5:4.8,9:5.1,13:4.6,17:4.1}[shot]
    scene.view_settings.exposure={5:.18,9:-.12,13:.42,17:.15}[shot]
    for mat in list(bpy.data.materials):
        if not mat.use_nodes: continue
        fam=mat.get('family')
        bs=mat.node_tree.nodes.get('Principled BSDF')
        if not bs: continue
        if mat.get('zodiac') or mat.name.startswith('Bronze'):
            grain(mat,6,((.023,.139,.119),(.39,.17,.052)),.65,.0015,replace=True)
            bs.inputs['Metallic'].default_value=.72
            bs.inputs['Roughness'].default_value=.285
        elif fam=='stone' or mat.name.startswith(('Relief','Pale carving')):
            grain(mat,1.65,((.42,.44,.39),(1.15,1.11,1.04)),.68,.006,(1,1,.53))
        elif fam=='wood' or mat.name=='Mineral blue':
            grain(mat,5,((.45,.34,.29),(1.18,1.05,.9)),.56,.0015,(3,3,.21))
        elif fam=='leaf':
            grain(mat,.32,((.42,.68,.67),(1.9,1.45,.8)),.74,0)
        elif fam=='glaze':
            grain(mat,1.5,((.55,.39,.23),(1.24,1.18,1)),.58,.003)
        elif fam=='water' or mat.name=='Basin':
            bs.inputs['Roughness'].default_value=.108
            bs.inputs['Metallic'].default_value=.32
        elif mat.name in ('Water clock','Aerated water'):
            bs.inputs['Transmission Weight'].default_value=.48
            bs.inputs['Roughness'].default_value=.15
        if shot==5:
            tr=mat.node_tree
            out=tr.nodes.get('Material Output')
            if not out or not out.inputs[0].links: continue
            fade=tr.nodes.new('ShaderNodeMapRange')
            for key,value in [('From Min',180),('From Max',620),('To Max',.225)]:
                fade.inputs[key].default_value=value
            tr.links.new(tr.nodes.new('ShaderNodeCameraData').outputs['View Distance'],fade.inputs[0])
            mix=tr.nodes.new('ShaderNodeMixShader')
            haze=tr.nodes.new('ShaderNodeEmission')
            haze.inputs[0].default_value=(.42,.52,.57,1)
            tr.links.new(fade.outputs[0],mix.inputs[0])
            tr.links.new(out.inputs[0].links[0].from_socket,mix.inputs[1])
            tr.links.new(haze.outputs[0],mix.inputs[2])
            tr.links.new(mix.outputs[0],out.inputs[0])
