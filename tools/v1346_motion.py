"""Per-frame invariants for the approved three-tree moving-camera test."""
from pathlib import Path
from itertools import product
import bpy,numpy as np,json,hashlib
from mathutils import Vector
_buffers={}
_models=None

def audit_frame(scene,cam,f,origin,enhancement):
    global _models
    if _models is None:_models={x['name']:x for x in json.loads(Path('out/v1344/assets-clean/models.json').read_text())['models']}
    reference={x['asset']:x for x in enhancement['v1345_integration']['trees']};iv=np.linalg.inv(np.array(cam.matrix_world));fp=scene.render.resolution_x*cam.data.lens/cam.data.sensor_width;rows=[]
    def project(points):
        q=np.c_[points,np.ones(len(points))]@iv.T
        return np.c_[scene.render.resolution_x/2+fp*q[:,0]/-q[:,2],scene.render.resolution_y/2-fp*q[:,1]/-q[:,2]]
    for item in enhancement['v1344_trees']['changed']:
        o=bpy.data.objects[item['object']];ref=reference[item['asset']];matrix=np.array(o.matrix_world);assert np.max(np.abs(matrix-np.array(ref['matrix_world'])))<1e-5
        if o.name not in _buffers:_buffers[o.name]=(np.empty((len(o.data.vertices),3),'<f4'),np.empty(len(o.data.loops),'<i4'))
        p,ids=_buffers[o.name];o.data.vertices.foreach_get('co',p.ravel());o.data.loops.foreach_get('vertex_index',ids);h=hashlib.sha256();h.update(p);h.update(ids);signature=h.hexdigest();assert signature==ref['geometry_sha256_before_after'],('Tree geometry changed',f,item['asset'])
        model=_models[item['asset']];actual=o.matrix_world@Vector((0,0,model['local_min'][2]));expected=np.array([item['root'][0]-origin[0],origin[2]-item['root'][2],item['root'][1]-origin[1]]);error=float(np.linalg.norm(np.array(actual)-expected));assert error<.0002
        corners=np.array([list(o.matrix_world@Vector(c)) for c in o.bound_box]);uv=project(corners);rootuv=project(np.array(actual)[None])[0]
        rows.append({'asset':item['asset'],'root_error_m':error,'root_pixel':rootuv.tolist(),'bbox_pixels':[uv.min(0).tolist(),uv.max(0).tolist()],'matrix_world':matrix.tolist(),'geometry_sha256':signature})
    sun=scene.objects.get('Sun');lighting={'exposure':scene.view_settings.exposure,'world_strength':scene.world.node_tree.nodes['Background'].inputs[1].default_value}
    if sun:lighting.update(sun_energy=sun.data.energy,sun_color=list(sun.data.color),sun_rotation=list(sun.rotation_euler))
    return {'frame':f,'index':f-126,'time_seconds':(f-126)/24,'tree_wind_added':False,'trees':rows,'lighting':lighting}
