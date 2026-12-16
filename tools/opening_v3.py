"""DASHUIFA_V3=1 CYCLES_DEVICE=GPU python tools/cycles-render.py 9 3840 32 180 315
Local metres: niche front y=54, pavement z=-8.68. Ornament is interpretive.
"""
import math
import os
import bpy
import numpy as np
from opening_v2 import curves, material

mouths = []


def muzzle(v):
    # Use the inward tip of each transformed hound, excluding paws and tail.
    head = v[v[:,2] > v[:,2].min() + np.ptp(v[:,2])*.52]
    tip = head[np.abs(head[:,0]).argmin()]
    mouths.append(tip + [.083*np.sign(tip[0]),0,-.063])


def architecture(ruin):
    stone = material('Relief', (.49,.415,.322))
    paths = []

    def line(x,y,z,r):
        points = np.stack(np.broadcast_arrays(x,y,z),axis=1)
        paths.append((points,np.broadcast_to(r,len(points))))

    a = np.linspace(0,np.pi,97)
    for r,w in [(2.63,.068),(2.78,.035),(3.14,.055),(3.36,.043),(3.68,.075)]:
        span = a if not ruin or r < 3.2 else a[(a < .82) | (a > 2.32)]
        for segment in np.split(span,2) if len(span)<len(a) else [span]:
            line(r*np.cos(segment),53.74,-1.68+r*np.sin(segment),w)
        for s in (-1,1):
            line(s*r,53.74,[-7.42,-1.68],w)
    # Radiating voussoir joints and a beaded inner archivolt.
    for t in np.linspace(0,np.pi,29):
        r = np.linspace(2.65,3.17,12)
        line(r*np.cos(t),53.83-.15*np.sin((r-2.6)*np.pi/.6),-1.68+r*np.sin(t),.022)
    for t in np.linspace(.03,np.pi-.03,63):
        line(2.96*np.cos(t),53.69,2.96*np.sin(t)-1.68+np.array([-.025,.025]),.066)
    for s in (-1,1):
        if not ruin:
            for x in (4.6,5.5):
                for dx in np.linspace(-.31,.31,6):
                    line(s*(x+dx),53.65,[-7.1,.83],.046)
                for z,w in [(-7.12,.09),(-6.93,.055),(.84,.06),(1,.09),(1.21,.12)]:
                    line(s*np.array([x-.44,x+.44]),53.6,z,w)
            # Swags hanging between the two pilasters.
            for h in (1.02,.67):
                t = np.linspace(0,1,65)
                line(s*(4.28+1.5*t),53.49,h-.76*np.sin(t*np.pi),.055+.035*np.sin(15*np.pi*t)**2)
        else:
            # Surviving low scrolls, fractured at the outer returns.
            t = np.linspace(0,1,90)
            rise = (1+np.cos(t*np.pi))/2
            for k in range(11):
                line(s*(5.8+6*t),52.42,-8.53+.25*k*rise,.17)
            for dx in (-.39,-.13,.13,.39):
                line(s*6.3+dx,51.49,[-7.28,-2.19],.135)
            for z in (-7.2,-6.98,-2.25,-2.08):
                line(s*np.array([5.6,7]),51.45,z,.115)
            angle = np.linspace(0,2.6*np.pi,72)
            rad = np.linspace(.08,.71,len(angle))
            line(s*(7.13+rad*np.cos(angle)),52.16,-6.48+rad*np.sin(angle),.115)
    if not ruin:
        bpy.context.view_layer.update()
        # Scalloped medallions and twin astragals on the animal pedestals.
        theta = np.linspace(0,math.tau,121)
        for obj in list(bpy.context.scene.objects):
            if obj.name.startswith('Cylinder') and abs(obj.dimensions.z-.55)<.001:
                x,y,z = obj.location
                radius = obj.dimensions.x/2
                for dz in (-.206,.206):
                    line(x+radius*np.cos(theta),y+radius*np.sin(theta),z+dz,.025)
                for phi in np.linspace(0,math.tau,20,endpoint=False):
                    petal = .094+.032*np.cos(8*theta)
                    lateral = petal*np.cos(theta)
                    line(x+radius*np.cos(phi)-lateral*np.sin(phi),
                         y+radius*np.sin(phi)+lateral*np.cos(phi),
                         z+petal*np.sin(theta),.018)
        for side in (-1,1):
            for level in np.arange(-6.4,-3.15,.46):
                t = np.linspace(0,np.pi,32)
                for sign in (-1,1):
                    line(side*9+sign*(.035+.32*(t/np.pi)**1.5),53.035,
                         level+.26*t/np.pi+.11*np.sin(2*t),.061*np.sin(t)+.012)
    curves('Limestone mouldings',stone,paths)


def finish(scene):
    bpy.context.view_layer.update()
    for mat in list(bpy.data.materials):
        if not mat.name.startswith(('Garden','Relief','Plinth','Bronze')) or not mat.use_nodes:
            continue
        tree = mat.node_tree
        bs = tree.nodes.get('Principled BSDF')
        bronze = mat.name.startswith('Bronze')
        if not bronze and bs.inputs['Metallic'].default_value > .4:
            bs.inputs['Metallic'].default_value = .18
            bs.inputs['Roughness'].default_value = .12
            continue
        pos = tree.nodes.new('ShaderNodeNewGeometry').outputs['Position']

        def noise(scale):
            n = tree.nodes.new('ShaderNodeTexNoise')
            tree.links.new(pos,n.inputs['Vector'])
            n.inputs['Scale'].default_value = scale
            n.inputs['Detail'].default_value = 5
            return n.outputs[0]

        ramp = tree.nodes.new('ShaderNodeValToRGB')
        for e,p,c in zip(ramp.color_ramp.elements,(.29,.67),
                         ((.13,.47,.39,1),(1,.85,.69,1)) if bronze else
                         ((.37,.32,.27,1),(1,.98,.94,1))):
            e.position,e.color = p,c
        tree.links.new(noise(3 if bronze else .83),ramp.inputs[0])
        mix = tree.nodes.new('ShaderNodeMixRGB')
        mix.blend_type = 'MULTIPLY'
        mix.inputs[0].default_value = .86
        base = bs.inputs[0]
        if base.links:
            tree.links.new(base.links[0].from_socket,mix.inputs[1])
        else:
            mix.inputs[1].default_value = base.default_value
        tree.links.new(ramp.outputs[0],mix.inputs[2])
        tree.links.new(mix.outputs[0],base)
        bump = tree.nodes.new('ShaderNodeBump')
        bump.inputs['Distance'].default_value = .002 if bronze else .009
        bump.inputs['Strength'].default_value = .33
        normal = bs.inputs['Normal']
        if normal.links:
            tree.links.new(normal.links[0].from_socket,bump.inputs['Normal'])
        grain = noise(58)
        tree.links.new(grain,bump.inputs['Height'])
        tree.links.new(bump.outputs[0],normal)
        if bronze:
            bs.inputs['Roughness'].default_value = .38
            bs.inputs['Metallic'].default_value = .83
        else:
            tree.links.new(grain,bs.inputs['Roughness'])


def fountain(study=False):
    from opening import spray
    water = material('Aerated water',(.66,.81,.86),.14)
    bs = water.node_tree.nodes.get('Principled BSDF')
    bs.inputs['Transmission Weight'].default_value = .69
    bs.inputs['IOR'].default_value = 1.333
    rng = np.random.default_rng(246)
    paths = []
    t = np.linspace(0,1,45)
    jets = []

    def arc(start,end,height,width,strands):
        start,end = np.asarray(start),np.asarray(end)
        jets.append((start,end,height))
        for i in range(strands):
            p = start + t[:,None]*(end-start+rng.normal(0,width*2,3))
            p[:,2] += 4*t*(1-t)*(height+rng.normal(0,width))
            p += rng.normal(0,width*.43,p.shape)*t[:,None]
            paths.append((p,width*(1-.62*t)*rng.uniform(.68,1.25,len(t))))

    for p in mouths:
        arc(p,[np.sign(p[0])*.55,41.6,-6.22],.38+.095*abs(p[0]),.017,3)
    for i in range(7):
        for x in np.linspace(-2.31,2.31,115):
            if rng.random()<.32+.24*np.sin(5*x+i*.6):
                continue
            p = np.array([x,54.27+i*.3,-7.18+i*.85])
            xyz = p + np.stack([rng.normal(0,.013,len(t)), -t*rng.uniform(.34,.49),
                                -.91*t*t],axis=1)
            paths.append((xyz,rng.uniform(.004,.018,len(t))))
    flip=bool(os.getenv('YMY_V105'))
    for a in np.linspace(0,math.tau,0 if flip else 12,endpoint=False):
        arc([.21*np.cos(a),42.72+.21*np.sin(a),-7.28],
            [1.85*np.cos(a),42.72+1.85*np.sin(a),-8.24],rng.uniform(1.25,2.15) if study else rng.uniform(4.6,6.8),.022,2)
    # Short ballistic splashes radiate from each impact on the main pool.
    for _,hit,_ in jets.copy():
        if hit[2] > -8:
            continue
        for angle in np.linspace(0,math.tau,8,endpoint=False):
            direction = np.array([np.cos(angle),np.sin(angle),0])
            jets.append((hit,hit+direction*rng.uniform(.18,.49),rng.uniform(.06,.23)))
    curves('Broken streams',water,paths)
    # Moving beads follow the same ballistic paths as their source streams.
    starts,ends,heights = map(np.asarray,zip(*jets))
    idx = np.repeat(np.arange(len(jets)),np.where(starts[:,2]<-8,14,160))
    phase = rng.random(len(idx))
    flight = np.sqrt(8*heights[idx]/9.81)
    offset = rng.normal(0,.105,(len(idx),3))
    radii = rng.uniform(.005,.023,len(idx))
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1)
    obj = bpy.context.object
    if os.getenv('YMY_V1216'):obj.hide_render=True
    mesh = obj.data
    verts = np.array([v.co[:] for v in mesh.vertices])
    faces = np.array([p.vertices[:] for p in mesh.polygons])
    mesh.clear_geometry()
    faces = faces + len(verts)*np.arange(len(idx))[:,None,None]
    mesh.from_pydata([(0,0,0)]*(len(verts)*len(idx)),[],faces.reshape(-1,3).tolist())
    mesh.materials.append(water)
    plume = (lambda f: None) if study else spray(fine=True)
    streams = bpy.data.objects['Broken streams'].data
    # Advect small undulations down the stepped cascade, keeping lips fixed.
    fall = list(streams.splines)[3*len(mouths):None if flip else -24]
    samples = np.empty((len(fall),len(t),4),dtype='f')
    for spline,row in zip(fall,samples):
        spline.points.foreach_get('co',row.ravel())
    phase_x = samples[:,0,0,None]*6 + samples[:,0,2,None]*3

    def update(f):
        plume(f)
        moving = samples.copy()
        wave = phase_x+12*t-f*.62
        moving[:,:,0] += .019*t*np.sin(wave)
        moving[:,:,1] += .038*t*np.cos(wave*.8)
        for spline,row in zip(fall,moving):
            spline.points.foreach_set('co',row.ravel())
        u = ((phase+f/(24*flight))%1)[:,None]
        p = starts[idx]+u*(ends[idx]-starts[idx]+offset)
        p[:,2] += 4*u[:,0]*(1-u[:,0])*heights[idx]
        points = p[:,None,:]+radii[:,None,None]*verts
        mesh.vertices.foreach_set('co',points.astype('f').ravel())
        mesh.update()
    return update
