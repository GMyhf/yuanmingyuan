"""V6 comparison studies. Coordinates are Blender camera-relative metres."""
import bpy
import numpy as np


def splash(ends):
    rng=np.random.default_rng(613)
    n=12*340
    centers=np.repeat(ends,340,axis=0)
    angle=rng.uniform(0,2*np.pi,n)
    phase=rng.random(n)
    speed=rng.uniform(.09,.59,n)
    height=rng.uniform(.035,.39,n)**1.3
    offsets=np.array([(1,0,0),(-1,0,0),(0,1,0),(0,-1,0),(0,0,1),(0,0,-1)])*[1,1,1.6]
    faces=np.array([(i,j,k) for i in (0,1) for j in (2,3) for k in (4,5)])
    mesh=bpy.data.meshes.new('Pool spray')
    mesh.from_pydata([(0,0,0)]*(n*6),[],(faces+6*np.arange(n)[:,None,None]).reshape(-1,3).tolist())
    from opening_v2 import material
    mesh.materials.append(material('Foam',(.73,.88,.91),.23))
    obj=bpy.data.objects.new('Breaking water',mesh)
    bpy.context.collection.objects.link(obj)
    size=rng.uniform(.005,.021,n)
    def update(f):
        t=(phase+f/(8+height*24))%1
        dist=t*speed
        pos=centers+np.stack([dist*np.cos(angle),dist*np.sin(angle),4*height*t*(1-t)+.015],axis=1)
        radius=size*np.sin(t*np.pi)**.45*(f>=np.repeat(np.where(np.arange(12)==9,34,106),340))
        mesh.vertices.foreach_set('co',(pos[:,None,:]+radius[:,None,None]*offsets).astype('f').ravel())
        mesh.update()
    return update


def refine(scene,sun,shot):
    if shot==17: shot=8
    sun.rotation_euler={8:(1.1,-.62,-.52),13:(1.12,-.42,.18),4:(1.09,-.52,.42)}[shot]
    sun.data.color=(1,.77,.49)
    sun.data.energy=4.4
    sun.data.angle=.045
    scene.world.node_tree.nodes['Background'].inputs[1].default_value=.53
    scene.view_settings.exposure={8:.16,4:.15,13:.68}[shot]
    for obj in list(scene.objects):
        if obj.type!='MESH' or not obj.data.materials: continue
        tree=obj.data.materials[0].node_tree
        bs=tree.nodes.get('Principled BSDF')
        if not bs: continue
        node=lambda kind:tree.nodes.new('ShaderNode'+kind)
        link=tree.links.new
        if bs.inputs['Metallic'].default_value>.4:
            noise=next(n for n in tree.nodes if n.type=='TEX_NOISE')
            scale=node('VectorMath')
            scale.operation='MULTIPLY'
            scale.inputs[1].default_value=(.42,1,1.85)
            link(node('TexCoord').outputs['Object'],scale.inputs[0])
            link(scale.outputs[0],noise.inputs[0])
            noise.inputs['Scale'].default_value=1.65
            bs.inputs['Roughness'].default_value=.16
            bs.inputs['Metallic'].default_value=.36
            bs.inputs['Base Color'].default_value=(.019,.106,.105,1)
            for l in list(bs.inputs[0].links): tree.links.remove(l)
        if any(n.type=='BSDF_TRANSLUCENT' for n in tree.nodes):
            noise=node('TexNoise')
            link(node('NewGeometry').outputs['Position'],noise.inputs[0])
            noise.inputs['Scale'].default_value=.31
            ramp=node('ValToRGB')
            for e,c,t in zip(ramp.color_ramp.elements,[(.32,.58,.54,1),(1.95,1.48,.66,1)],[.29,.72]):
                e.position=t
                e.color=c
            link(noise.outputs[0],ramp.inputs[0])
            mix=node('MixRGB')
            mix.blend_type='MULTIPLY'
            mix.inputs[0].default_value=1
            link(bs.inputs[0].links[0].from_socket,mix.inputs[1])
            link(ramp.outputs[0],mix.inputs[2])
            link(mix.outputs[0],bs.inputs[0])
        if shot==4:
            out=tree.nodes.get('Material Output')
            mix=node('MixShader')
            fade=node('MapRange')
            for key,value in [('From Min',70),('From Max',530),('To Max',.46)]:
                fade.inputs[key].default_value=value
            link(node('CameraData').outputs['View Distance'],fade.inputs[0])
            link(fade.outputs[0],mix.inputs[0])
            haze=node('Emission')
            haze.inputs[0].default_value=(.46,.54,.59,1)
            link(out.inputs[0].links[0].from_socket,mix.inputs[1])
            link(haze.outputs[0],mix.inputs[2])
            link(mix.outputs[0],out.inputs[0])
    if shot==13:
        from opening_v2 import curves,material
        paths=[]
        def stroke(x,y,z,r):
            pts=np.stack(np.broadcast_arrays(x,y,z),axis=1)
            paths.append((pts,np.full(len(pts),r)))
        a=np.linspace(0,2*np.pi,65)
        paint=material('Mineral blue',(.019,.115,.137))
        for x in np.arange(-2.32,-39,-3.36):
            bpy.ops.mesh.primitive_cube_add(size=1,location=(x-.084,0,1.064))
            beam=bpy.context.object
            beam.dimensions=(.16,2.48,.19)
            beam.data.materials.append(paint)
            for z in (1.002,1.125):
                stroke(x,[-1.17,1.17],z,.007)
            for y in np.arange(-1,1.01,.25):
                r=.038+.012*np.cos(6*a)
                stroke(x,y+r*np.cos(a),1.064+r*np.sin(a),.006)
        curves('Gilt floral borders',material('Ochre gold',(.81,.47,.13)),paths)
