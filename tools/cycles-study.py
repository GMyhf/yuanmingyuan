import math
import os
import sys
import random
from pathlib import Path

import bpy
from mathutils import Vector

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = "CYCLES"
scene.render.threads_mode = "FIXED"
scene.render.threads = 24
scene.cycles.samples = 10
scene.cycles.use_denoising = True
scene.cycles.max_bounces = 5
scene.render.resolution_x = 3840
scene.render.resolution_y = 2160
scene.render.resolution_percentage = 100
scene.world = bpy.data.worlds.new("Daylight")
scene.world.color = (0.55, 0.69, 0.86)
random.seed(1744)


def surface(name, color, metallic=0):
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    shader = material.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = (*color, 1)
    shader.inputs["Metallic"].default_value = metallic
    shader.inputs["Roughness"].default_value = .42
    return material


wood = surface("Rosewood", (.105, .031, .012))
red = surface("Vermilion", (.32, .042, .018))
gold = surface("Brass", (.64, .34, .08), .63)
ink = surface("Ink", (.012, .018, .017))
jade = surface("Celadon", (.18, .39, .34))
paper = surface("Paper", (.84, .69, .44))
wall = surface("Plaster", (.6, .47, .3))
blue = surface("Indigo", (.019, .058, .097))
silk = surface("Silk", (.62, .32, .055))


def box(location, size, material, bevel=0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=location)
    obj = bpy.context.object
    obj.dimensions = size
    obj.data.materials.append(material)
    if bevel:
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        edge = obj.modifiers.new("Edge", "BEVEL")
        edge.width = bevel
        edge.segments = 3
    return obj


def rod(location, radius, height, material, tilt=0):
    bpy.ops.mesh.primitive_cylinder_add(vertices=40, radius=radius, depth=height, location=location)
    obj = bpy.context.object
    obj.data.materials.append(material)
    obj.rotation_euler[1] = tilt
    return obj


box((0, 0, -.06), (9, 9, .12), wood)
box((0, 0, 3.9), (9, 9, .2), wood)
box((0, 3, 1.9), (9, .14, 4), wall)
box((3.6, 0, 1.9), (.14, 8, 4), wall)
for side in (-1, 1):
    for depth in (-2.6, 2.6):
        rod((side*3.3, depth, 1.9), .16, 3.8, red)
    box((side*2.14, 2.56, 1.55), (1.55, .52, 3.1), wood, .025)
    for level in range(5):
        height = .24 + level*.54
        box((side*2.14, 2.24, height+.25), (1.38, .16, .46), ink)
        for stack in range(3):
            east = side*2.14 + (stack-1)*.435
            for book in range(random.randint(2, 6)):
                center = height+.063+book*.062
                box((east, 2.17, center), (.385, .31, .054), paper)
                box((east, 2.163, center+.03), (.39, .32, .009), random.choice([red, blue, wood]))
                box((east-.11, 2.007, center), (.027, .012, .061), silk)
    box((side*1.15, 2.82, 1.88), (.065, .13, 3.76), gold)
box((0, 2.84, 2.12), (1.59, .07, 2.58), blue)
box((0, 2.79, 2.12), (1.38, .05, 2.28), paper)
for level in range(0 if os.getenv("YMY_REVIEW") else 3):
    for step in range(20):
        east = -.62 + step*.065
        height = .37+.26*level+.23*math.sin(step*.43+level*2)
        box((east, 2.74+.013*level, 1.12+height/2), (.07, .015, height), [blue, jade, silk][level])
if os.getenv('YMY_FIXES') and sys.argv[1]=='92':
    from study_view import landscape
    landscape(box, wood, surface)
else:
    for index in range(25):
        box((-3.2, index*.23-2.85, 1.92), (.09, .032, 3.84), wood)
    for index in range(15):
        box((-3.2, 0, .2+index*.25), (.10, 5.8, .03), wood)
for index in range(8):
    box((0, -3+index*.8, 3.57), (7, .14, .25), red)
box((0, .2, .91), (2.7, 1.2, .11), wood, .025)
box((0, .2, .85), (2.64, 1.15, .016), gold)
box((0, .2, .77), (2.5, 1.02, .14), wood, .018)
for east in (-1.16, 1.16):
    for depth in (-.21, .61):
        box((east, depth, .4), (.13, .13, .8), wood, .016)
        box((east, depth, .065), (.15, .15, .06), gold)
box((0, .15, .972), (1.67, .86, .013), silk)
box((0, .14, .984), (1.39, .705, .01), paper)
for side in (-1, 1):
    roll = rod((side*.687, .14, 1.025), .044, .78, paper)
    roll.rotation_euler[0] = math.pi/2
    rod((side*.687, -.265, 1.025), .019, .07, gold).rotation_euler[0] = math.pi/2
if os.getenv('YMY_V4') == '1':
    scroll=surface('Verse',(.85,.74,.51))
    nodes=scroll.node_tree
    tex=nodes.nodes.new('ShaderNodeTexImage')
    tex.image=bpy.data.images.load(str(Path('out/scroll-v4.png').absolute()))
    nodes.links.new(tex.outputs[0],nodes.nodes.get('Principled BSDF').inputs[0])
    bpy.ops.mesh.primitive_plane_add(size=1,location=(0,.14,.990))
    bpy.context.object.dimensions=(1.37,.70,0)
    bpy.context.object.data.materials.append(scroll)
for column in range(0 if os.getenv('YMY_V4')=='1' else 12):
    for line in range(9):
        box((.52-column*.066, .4-line*.055, .991), (.024, random.uniform(.011, .037), .002), ink)
if os.getenv('YMY_V4')!='1':
    box((-.48, -.105, .992), (.073, .073, .003), red)
rod((.97, .49, 1.09), .115, .25, jade)
rod((.97, .49, 1.216), .108, .004, ink)
for index in range(7):
    angle = (index-3)*.13
    rod((.97+angle*.26, .49+.032*math.sin(index*2), 1.31), .012, .57, wood, angle)
    rod((.97+angle*.53, .49+.032*math.sin(index*2), 1.57-.2*angle**2), .014, .037, gold, angle)
for index in range(4):
    box((-1, .32, 1+index*.074), (.43, .39, .066), paper, .004)
    box((-1, .32, 1.036+index*.074), (.45, .41, .01), blue)
box((-1.12, .32, 1.265), (.066, .29, .006), paper)
box((.98, -.105, .994), (.24, .32, .055), ink, .02)
box((0, 1.31, .52), (.8, .68, .14), wood, .03)
box((0, 1.6, 1.03), (.64, .11, 1.07), wood, .04)
box((0, 1.53, 1.19), (.46, .035, .52), silk, .02)
if os.getenv('YMY_DESK') == '1':
    from desk_v1 import setup as desk_setup
    desk_setup(scene, str(sys.argv[1]) if len(sys.argv) > 1 else '92')
for location, power, size in [((-2.97, .2, 2.5), 410, 3), ((1, -2, 2.9), 155, 2)]:
    bpy.ops.object.light_add(type="AREA", location=location)
    lamp = bpy.context.object
    lamp.rotation_euler = (Vector((0, .35, 1))-lamp.location).to_track_quat("-Z", "Y").to_euler()
    lamp.data.energy = power
    lamp.data.size = size
    lamp.data.color = (1, .86, .69)
bpy.ops.object.camera_add()
scene.camera = bpy.context.object
if os.getenv('YMY_V4') == '1':
    from film_v4 import render
    render(scene, scene.camera, int(sys.argv[1]), [], None)
    sys.exit(0)
for shot, position, focus in [(91, (1.73, -3.4, 1.72), (0, .64, 1.42)), (92, (-.74, -1.53, 1.98), (0, .15, 1.04))]:
    scene.camera.location = position
    scene.camera.rotation_euler = (Vector(focus)-Vector(position)).to_track_quat("-Z", "Y").to_euler()
    scene.camera.data.lens = 36
    scene.render.filepath = str(Path(f"out/cycles/{shot}-3840.png").absolute())
    bpy.ops.render.render(write_still=True)
