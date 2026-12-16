"""Cycles look development: DASHUIFA_V2=1 CYCLES_DEVICE=GPU python tools/cycles-render.py 9 3840 16 180 315."""
import math
import os
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector
from opening import surface, spray


def material(name, color, rough=.65):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bs = mat.node_tree.nodes.get('Principled BSDF')
    bs.inputs[0].default_value = (*color, 1)
    bs.inputs['Roughness'].default_value = rough
    return mat


def curves(name, mat, paths):
    data = bpy.data.curves.new(name, 'CURVE')
    data.dimensions = '3D'
    data.bevel_depth = 1
    data.bevel_resolution = 1
    data.materials.append(mat)
    for points, radii in paths:
        line = data.splines.new('POLY')
        line.points.add(len(points)-1)
        for p, xyz, r in zip(line.points, points, radii):
            p.co = (*xyz, 1)
            p.radius = r
    bpy.context.collection.objects.link(bpy.data.objects.new(name, data))


def grove(ruin):
    rng = np.random.default_rng(38)
    paths, tips = [], []

    def branch(p, direction, length, depth):
        mid = p + direction*length*.5 + rng.normal(0, length*.055, 3)
        end = p + direction*length
        paths.append(([p, mid, end], [length*.051, length*.034, length*.018]))
        if not depth:
            tips.append(end)
            return
        for i in range(3):
            d = direction + rng.normal(0, .52, 3)
            d[2] = max(.06, d[2]+.09)
            branch(end, d/np.linalg.norm(d), length*rng.uniform(.59,.79), depth-1)

    for i in range(82):
        x = rng.uniform(-48,48)
        y = rng.uniform(74,108)
        branch(np.array([x,y,-9.]), np.array([.05,0,1]), rng.uniform(2.4,5.6), 5)
    curves('Grove', material('Bark', (.078,.045,.025)), paths)
    if ruin:
        return
    for j, color in enumerate([(.036,.074,.013),(.085,.145,.022),(.16,.21,.044)]):
        centers = np.repeat(np.array(tips)[j::3], 30, axis=0)
        n = len(centers)
        centers += rng.normal(0,.39,centers.shape)
        a = rng.normal(0,.095,centers.shape)
        b = rng.normal(0,.055,centers.shape)
        verts = np.stack([centers+a, centers+b, centers-a, centers-b],axis=1)
        mesh = bpy.data.meshes.new('Leaves')
        mesh.from_pydata(verts.reshape(-1,3).tolist(), [], np.arange(n*4).reshape(n,4).tolist())
        mesh.materials.append(material('Leaf',color))
        bpy.context.collection.objects.link(bpy.data.objects.new('Canopy',mesh))


def rubble():
    rng = np.random.default_rng(87)
    for j in range(14):
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2)
        rock = bpy.context.object
        for v in rock.data.vertices:
            v.co = [math.copysign(abs(a)**.46,a)*rng.uniform(.77,1.08) for a in v.co]
        mat = material('Debris',tuple(np.array([.39,.32,.23])*rng.uniform(.43,1.1)))
        tree = mat.node_tree
        bs = tree.nodes.get('Principled BSDF')
        noise = tree.nodes.new('ShaderNodeTexNoise')
        noise.inputs['Scale'].default_value = 7
        ramp = tree.nodes.new('ShaderNodeValToRGB')
        for e, k in zip(ramp.color_ramp.elements,(.12,1.5)):
            e.color = (*[c*k for c in bs.inputs[0].default_value[:3]],1)
        tree.links.new(noise.outputs[0],ramp.inputs[0])
        tree.links.new(ramp.outputs[0],bs.inputs[0])
        surface(mat,False)
        rock.data.materials.append(mat)
        for i in range(62):
            obj = rock.copy()
            bpy.context.collection.objects.link(obj)
            size = rng.uniform(.16,1.05)**2
            obj.scale = size*rng.uniform(.65,1.25,3)*[1.35,.65,.43]
            obj.location = (rng.uniform(-17,17),rng.uniform(28,52),-8.62+size*.1)
            obj.rotation_euler = (*rng.normal(0,.19,2),rng.uniform(0,6))
        rock.hide_render = True
    for x, height in [(-6.3,7.4),(-4.6,4.1),(4.5,6.7),(6.5,3.4)]:
        for z, radius, depth in [(0.38,1.08,.76),(.94,.86,.36),(1.2,.74,.17),
                                 (1.28+height/2,.62,height)]:
            bpy.ops.mesh.primitive_cylinder_add(vertices=32,radius=radius,depth=depth,
                                               location=(x,52,-8.7+z))
            col = bpy.context.object
            col.data.materials.append(mat)
            for v in col.data.vertices:
                if depth > 2 and v.co.z > 0:
                    v.co.z += .45*v.co.x + rng.uniform(-.13,.13)
            bevel = col.modifiers.new('Chipped edge','BEVEL')
            bevel.width = .045
            bevel.segments = 2


def sculpture(vertices, triangles, v3=False):
    low, high = vertices.min(axis=0), vertices.max(axis=0)
    x, _, z = (low+high)/2
    deer = abs(x) < 1
    top = -6.98 if deer else -7.14
    vertices = (vertices-[x,low[1],z])*(1.14 if deer else 1.35)+[x,top,z]
    if v3 and not deer:
        from opening_v3 import muzzle
        muzzle(vertices[:,[0,2,1]]*[1,-1,1])
    mesh = bpy.data.meshes.new('Cast bronze')
    mesh.from_pydata(vertices[:,[0,2,1]]*[1,-1,1], [], triangles.tolist())
    bronze = material('Bronze',(.19,.078,.028),.28)
    bronze.node_tree.nodes.get('Principled BSDF').inputs['Metallic'].default_value = .91
    mesh.materials.append(bronze)
    mesh.polygons.foreach_set('use_smooth',np.ones(len(triangles),dtype=bool))
    bpy.context.collection.objects.link(bpy.data.objects.new('Bronze',mesh))
    base = material('Plinth',(.47,.41,.32))
    for r,offset,h in [(1.04,-1.13,.88),(.89,-.49,.55),(.96,-.21,.10),(1,-.09,.14),(.92,-.02,.04)]:
        bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=r*(1.35 if deer else 1),
                                           depth=h,location=(x,-z,top+offset))
        stone = bpy.context.object
        stone.data.materials.append(base)
        bevel = stone.modifiers.new('Lip','BEVEL')
        bevel.width = .024
        bevel.segments = 2


def fountain():
    water = material('Clear water',(.69,.86,.93),.075)
    bs = water.node_tree.nodes.get('Principled BSDF')
    bs.inputs['Transmission Weight'].default_value = .84
    bs.inputs['IOR'].default_value = 1.333
    paths = []
    rng = np.random.default_rng(56)
    t = np.linspace(0,1,48)
    for a in np.linspace(0,math.tau,18,endpoint=False):
        r = 1.1+3.5*t
        for _ in range(3):
            z = -7.6 + 4*t*(1-t)*rng.uniform(1.15,1.4)-.7*t
            points = np.stack([r*np.cos(a),41+r*np.sin(a),z],axis=1)
            paths.append((points+rng.normal(0,.009,points.shape),rng.uniform(.009,.019,len(t))))
    curves('Parabolic jets',water,paths)
    return spray()


def render(scene,camera,sun,shot,frames,v3=False):
    ruin = shot == 90
    folder = Path(os.getenv('DASHUIFA_OUTPUT','out/v3') if v3 else 'out/v2')/str(scene.render.resolution_x)/str(shot)
    folder.mkdir(exist_ok=True,parents=True)
    for obj in list(scene.objects):
        if obj.type == 'MESH' and obj.name.startswith('Garden'):
            mat = obj.data.materials[0]
            bs = mat.node_tree.nodes.get('Principled BSDF')
            wet = bs.inputs['Metallic'].default_value > .4
            surface(mat,wet)
            if wet:
                bs.inputs['Roughness'].default_value = .065
                bs.inputs['IOR'].default_value = 1.333
            else:
                tree = mat.node_tree
                ao = tree.nodes.new('ShaderNodeAmbientOcclusion')
                ao.samples = 3
                ao.inputs['Distance'].default_value = .66
                tree.links.new(bs.inputs[0].links[0].from_socket,ao.inputs['Color'])
                tree.links.new(ao.outputs[0],bs.inputs[0])
    if v3:
        import opening_v3 as detail
        detail.architecture(ruin)
        detail.finish(scene)
    grove(ruin)
    if ruin:
        rubble()
    else:
        update = detail.fountain() if v3 else fountain()
    sky = scene.world.node_tree
    env = sky.nodes.new('ShaderNodeTexEnvironment')
    env.image = bpy.data.images.load(str(Path('out/sky.hdr').absolute()))
    bg = sky.nodes.get('Background')
    sky.links.new(env.outputs[0],bg.inputs[0])
    bg.inputs['Strength'].default_value = .74
    sun.rotation_euler = (.84,-.91,.3)
    sun.data.energy = 2.1 if ruin else 4.1
    sun.data.angle = .045
    if v3:
        bg.inputs['Strength'].default_value = .47
        sun.rotation_euler = (1.08,-.82,.12)
        sun.data.energy = 3.1 if ruin else 5.4
        scene.cycles.max_bounces = 7
    if os.getenv('YMY_V5')=='1':
        folder=Path('out/v5-film')/str(scene.render.resolution_x)/str(shot)
        folder.mkdir(parents=True,exist_ok=True)
        bg.inputs['Strength'].default_value=.56
        sun.data.angle=.067
        sun.data.color=(1,.84,.68)
        scene.render.image_settings.color_mode='RGB'
    scene.render.fps = 24
    scene.render.use_persistent_data = True
    camera.data.dof.use_dof = True
    streaming = frames == ['--queue']
    for arg in (sys.stdin if streaming else frames):
        f = int(arg)
        scene.frame_set(f)
        close = f >= 300
        camera.location = (5-(f-300)/45,29,-5.45) if close else (.6,14+f/85,-5.2)
        focus = Vector((0,41,-5.7) if close else (0,51,-2.7))
        delta = focus-camera.location
        camera.rotation_euler = delta.to_track_quat('-Z','Y').to_euler()
        camera.data.angle = math.radians(49 if close else 61)
        camera.data.dof.focus_distance = delta.length
        camera.data.dof.aperture_fstop = 1.4 if close else 5.6
        if not ruin:
            update(f)
        scene.render.filepath = str((folder/f'{f:04}.png').absolute())
        bpy.ops.render.render(write_still=True)
        if streaming:
            print('FRAME_DONE', f, flush=True)
