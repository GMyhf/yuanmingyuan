"""Keep the simulated runoff visible; fade the boundary of the local domain."""
import bpy
from mathutils import Vector
import v129_contact

def setup(scene):
    v129_contact.finish(scene)
    tree=bpy.data.materials['Stag FLIP'].node_tree
    mix=tree.nodes['Material Output'].inputs['Surface'].links[0].from_node
    weight=next(n for n in tree.nodes if n.type=='MAP_RANGE')
    for i,v in enumerate((-8.31,-7.62,.42,.26),1):weight.inputs[i].default_value=v
    z=weight.inputs[0].links[0].from_socket
    fade=tree.nodes.new('ShaderNodeMapRange')
    for i,v in enumerate((-7.36,-6.75,1,0),1):fade.inputs[i].default_value=v
    tree.links.new(z,fade.inputs[0])
    mult=tree.nodes.new('ShaderNodeMath')
    mult.operation='MULTIPLY'
    tree.links.new(mix.inputs[0].links[0].from_socket,mult.inputs[0])
    tree.links.new(fade.outputs[0],mult.inputs[1])
    tree.links.new(mult.outputs[0],mix.inputs[0])
    print('V1210 runoff',flush=True)

def camera(cam,f):
    # Establish the water source, then hold on the edge of the plinth.
    t=(f-300)%24/23
    u=t*t*(3-2*t)
    if f<324:
        cam.location=(-8.5+.95*u,22+2*u,-3.5-.42*u)
        aim=(.5-.25*u,43-.6*u,-4.1-.8*u)
        cam.data.lens=33
    else:
        cam.location=(-4.6+.48*u,34+.62*u,-5.83-.21*u)
        aim=(-.12,41.42,-7.29-.16*u)
        cam.data.lens=52
    cam.rotation_euler=(Vector(aim)-cam.location).to_track_quat('-Z','Y').to_euler()
