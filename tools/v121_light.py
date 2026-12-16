"""Three independent V12.1 lighting studies, in court coordinates."""
import bpy, math
from mathutils import Vector

def direct(scene,cam,sun,f):
    eye,aim,fov,source,key,power,fill,horizon,zenith,density,ev={
        108:((0,-9,-2.2),(0,46,-1.9),65,(-.85,.47,.32),(1,.77,.53),4.1,.47,(.95,.82,.67),(.23,.42,.66),.006,.15),
        180:((-10,13,-2.3),(1,46,-2.95),59,(.9,-.39,.59),(1,.86,.68),5.6,.43,(.69,.83,.96),(.13,.29,.56),.00075,-.22),
        264:((4.8,23,-5.95),(-.3,48,-3.25),52,(.14,.97,.28),(1,.49,.19),6.8,.32,(1.65,.6,.22),(.24,.19,.33),.002,.32)
    }[f]
    cam.location=eye
    cam.rotation_euler=(Vector(aim)-Vector(eye)).to_track_quat('-Z','Y').to_euler()
    cam.data.angle=math.radians(fov)
    sun.rotation_euler=Vector(source).to_track_quat('Z','Y').to_euler()
    sun.data.color=key
    sun.data.energy=power
    sun.data.angle=.045 if f==108 else .022
    scene.view_settings.view_transform='AgX'
    scene.view_settings.exposure=ev
    tree=scene.world.node_tree
    node=tree.nodes.new
    link=tree.links.new
    bg=tree.nodes['Background']
    hdr=next(n for n in tree.nodes if n.type=='TEX_ENVIRONMENT')
    bg.inputs[1].default_value=fill
    xyz=node('ShaderNodeSeparateXYZ')
    link(node('ShaderNodeTexCoord').outputs['Generated'],xyz.inputs[0])
    ramp=node('ShaderNodeValToRGB')
    link(xyz.outputs['Z'],ramp.inputs[0])
    a,b=ramp.color_ramp.elements
    a.color=(*horizon,1)
    b.position=.42
    b.color=(*zenith,1)
    sky=node('ShaderNodeMixRGB')
    sky.inputs[0].default_value=.76
    link(hdr.outputs[0],sky.inputs[1])
    link(ramp.outputs[0],sky.inputs[2])
    link(sky.outputs[0],bg.inputs[0])
    # Bounded atmospheric path, keeping the HDR environment outside the medium.
    fog=bpy.data.objects.get('Court haze')
    if not fog:
        bpy.ops.mesh.primitive_cube_add(size=2,location=(0,57,2))
        fog=bpy.context.object
        fog.name='Court haze'
        fog.scale=(80,54,17)
        m=bpy.data.materials.new('Aerial perspective')
        m.use_nodes=True
        t=m.node_tree
        t.nodes.clear()
        scatter=t.nodes.new('ShaderNodeVolumeScatter')
        scatter.name='Air'
        t.links.new(scatter.outputs[0],t.nodes.new('ShaderNodeOutputMaterial').inputs['Volume'])
        fog.data.materials.append(m)
    air=fog.data.materials[0].node_tree.nodes['Air']
    air.inputs['Density'].default_value=density
    air.inputs['Anisotropy'].default_value=.42
    air.inputs['Color'].default_value=(.8,.88,1,1) if f!=264 else (1,.79,.53,1)
    scene.cycles.volume_bounces=1
    for mat in bpy.data.materials:
        if not mat.use_nodes:continue
        bs=mat.node_tree.nodes.get('Principled BSDF')
        if not bs:continue
        if mat.name.startswith(('Relief ivory','Relief pale','Relief cornice')):
            bs.inputs['Subsurface Weight'].default_value=.038
            bs.inputs['Subsurface Scale'].default_value=.009
        if mat.name.startswith(('Bronze','Relief wet','Basin')):
            bs.inputs['Coat Weight'].default_value=.32 if f==108 else .22
            bs.inputs['Coat Roughness'].default_value=.16
    print('V121',f,eye,aim,flush=True)
