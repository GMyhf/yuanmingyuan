"""Shared backing mesh for isolated structure review and the frozen B-camera scene."""
from pathlib import Path
import json,bpy
ASSETS=Path('out/v1341/assets-v3/structure.json')
def make_backing(scene,origin):
    data=json.loads(ASSETS.read_text())['backing'];vertices=[(x-origin[0],origin[2]-z,y-origin[1]) for x,y,z in data['v']]
    mesh=bpy.data.meshes.new('V1341 inland backing');mesh.from_pydata(vertices,[],data['f']);mesh.update();o=bpy.data.objects.new('V1341 continuous earth backing',mesh);scene.collection.objects.link(o)
    mat=bpy.data.materials.new('V1341 compact earth');mat.use_nodes=True;tr=mat.node_tree;bs=tr.nodes.get('Principled BSDF');bs.inputs['Roughness'].default_value=.96;bs.inputs['Specular IOR Level'].default_value=.12
    geo=tr.nodes.new('ShaderNodeNewGeometry');noise=tr.nodes.new('ShaderNodeTexNoise');noise.inputs['Scale'].default_value=1.8;noise.inputs['Detail'].default_value=2;tr.links.new(geo.outputs['Position'],noise.inputs['Vector']);r=tr.nodes.new('ShaderNodeValToRGB');r.color_ramp.elements[0].color=(.045,.048,.026,1);r.color_ramp.elements[1].color=(.092,.082,.045,1);tr.links.new(noise.outputs['Fac'],r.inputs[0]);tr.links.new(r.outputs[0],bs.inputs['Base Color']);mesh.materials.append(mat)
    return o

def apply(scene,origin):
    from v1339_shore import apply as baseline
    audit=baseline(scene,origin);o=make_backing(scene,origin);data=json.loads(ASSETS.read_text())
    audit['v1339_shore']['selection']='160 unchanged V13.39 scoped stones + '+str(len(data['new']))+' replacement course stones'
    audit['v1341_structure']={'geometry':data['audit'],'backing_object':o.name,'terrain_sculpted':False,'trees_moved':False,'v1340_geometry_used':False}
    return audit
