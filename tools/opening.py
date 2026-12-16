"""Shot 9/90 animation. Local coordinates: pool centre (0,41,-8)."""
from pathlib import Path
import math
import bpy
import numpy as np
from mathutils import Vector


def surface(mat, water):
    tree = mat.node_tree
    bs = tree.nodes.get('Principled BSDF')
    noise = tree.nodes.new('ShaderNodeTexNoise')
    coord = tree.nodes.new('ShaderNodeTexCoord')
    tree.links.new(coord.outputs['Object'], noise.inputs['Vector'])
    noise.inputs['Scale'].default_value = 3 if water else 6
    noise.inputs['Detail'].default_value = 5
    bump = tree.nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = .42
    bump.inputs['Distance'].default_value = .065 if water else .026
    tree.links.new(noise.outputs[0], bump.inputs['Height'])
    tree.links.new(bump.outputs[0], bs.inputs['Normal'])
    if water:
        noise.noise_dimensions = '4D'
        noise.inputs['W'].driver_add('default_value').driver.expression = 'frame/44'
    else:
        mix = tree.nodes.new('ShaderNodeMixRGB')
        mix.blend_type = 'MULTIPLY'
        mix.inputs[0].default_value = .77
        tree.links.new(bs.inputs[0].links[0].from_socket, mix.inputs[1])
        tree.links.new(noise.outputs[0], mix.inputs[2])
        tree.links.new(mix.outputs[0], bs.inputs[0])


def spray(fine=False):
    rng = np.random.default_rng(12)
    n = 14500 if fine else 11000
    a = rng.uniform(0, math.tau, n)
    radius = rng.uniform(.008,.026,n)
    if fine:
        radius *= .56
    offsets = np.array([[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]]) * [1,1,2]
    faces = np.array([(i,j,k) for i in (0,1) for j in (2,3) for k in (4,5)])
    mesh = bpy.data.meshes.new('Droplets')
    mesh.from_pydata([(0,0,0)]*(6*n), [], (faces+6*np.arange(n)[:,None,None]).reshape(-1,3).tolist())
    obj = bpy.data.objects.new('Spring',mesh)
    bpy.context.scene.collection.objects.link(obj)
    mat = bpy.data.materials.new('Mist')
    mat.use_nodes = True
    bs = mat.node_tree.nodes.get('Principled BSDF')
    bs.inputs['Roughness'].default_value = .13
    bs.inputs['Transmission Weight'].default_value = .35
    mesh.materials.append(mat)
    height = rng.uniform(4,7,n)
    spread = rng.uniform(.2,1.95,n)
    phase = rng.random(n)
    def update(f):
        t = (phase + f/(24*np.sqrt(8*height/9.81)))%1
        power = min(1,max(0,(f-114)/40))
        r = t*spread
        xyz = np.stack((r*np.cos(a),(42.65 if fine else 42)+r*np.sin(a),-7.64+4*t*(1-t)*height*power),axis=1)
        points = xyz[:,None,:]+radius[:,None,None]*offsets
        mesh.vertices.foreach_set('co',points.astype('f').ravel())
        mesh.update()
    return update


def render(scene, camera, sun, shot, frames):
    ruin = shot == 90
    folder = Path(f'out/opening/{scene.render.resolution_x}/{shot}')
    folder.mkdir(parents=True,exist_ok=True)
    for obj in list(scene.objects):
        if obj.type == 'MESH':
            mat = obj.data.materials[0]
            surface(mat, mat.node_tree.nodes.get('Principled BSDF').inputs['Metallic'].default_value > .4)
    if ruin:
        rng = np.random.default_rng(9)
        bpy.ops.mesh.primitive_cube_add(size=1)
        stone = bpy.context.object
        mat = bpy.data.materials.new('Limestone')
        mat.use_nodes = True
        tree = mat.node_tree
        tex = tree.nodes.new('ShaderNodeTexNoise')
        tex.inputs['Scale'].default_value = 11
        ramp = tree.nodes.new('ShaderNodeValToRGB')
        ramp.color_ramp.elements[0].color = (.044,.036,.025,1)
        ramp.color_ramp.elements[1].color = (.45,.38,.29,1)
        tree.links.new(tex.outputs[0], ramp.inputs[0])
        tree.links.new(ramp.outputs[0], tree.nodes.get('Principled BSDF').inputs[0])
        stone.data.materials.append(mat)
        bevel = stone.modifiers.new('Worn edges','BEVEL')
        bevel.width = .06
        for i in range(220):
            block = stone.copy()
            scene.collection.objects.link(block)
            block.location = (rng.uniform(-16,16),rng.uniform(31,53),rng.uniform(-8.85,-8.45))
            block.scale = rng.uniform(.32,1.6,3)*[1.5,1,.64]
            block.rotation_euler = (*rng.normal(0,.24,2),rng.uniform(0,6))
        stone.hide_render = True
    else:
        update = spray()
    sky = scene.world.node_tree
    clouds = sky.nodes.new('ShaderNodeTexNoise')
    clouds.inputs['Scale'].default_value = 5
    sky.links.new(sky.nodes.new('ShaderNodeTexCoord').outputs['Generated'], clouds.inputs[0])
    ramp = sky.nodes.new('ShaderNodeValToRGB')
    for e,pos,col in zip(ramp.color_ramp.elements,(.32,.68),[(.23,.35,.49,1),(.98,.94,.87,1)]):
        e.position = pos
        e.color = col
    sky.links.new(clouds.outputs[0],ramp.inputs[0])
    sky.links.new(ramp.outputs[0],sky.nodes.get('Background').inputs[0])
    scene.render.use_persistent_data = True
    scene.render.fps = 24
    sun.rotation_euler = (.87,-.82,0)
    sun.data.energy = 5
    camera.data.angle = math.radians(63)
    for arg in frames:
        f = int(arg)
        path = folder/f'{f:04}.png'
        if path.exists():
            continue
        scene.frame_set(f)
        t = f/335
        camera.location = (max(0,t-.38)**2*10,15+6*t,-4.3-1.2*t)
        camera.rotation_euler = (Vector((0,50,-2.8))-camera.location).to_track_quat('-Z','Y').to_euler()
        if not ruin:
            update(f)
        scene.render.filepath = str(path.absolute())
        bpy.ops.render.render(write_still=True)
