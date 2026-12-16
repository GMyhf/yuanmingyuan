"""Project cached particles and vertices onto the unchanged portrait camera."""
import bpy,numpy as np,json
from pathlib import Path
from mathutils import Vector
root=Path('out/v1220');meta=json.loads(Path('out/v1219/a/simulation.json').read_text())
origin=np.array(meta['origin']);basis=np.array(meta['sim_basis'])
o=np.array(meta['head_origin']);b=np.array(meta['head_basis'])
scene=bpy.context.scene;scene.render.resolution_x=1280;scene.render.resolution_y=720;scene.render.resolution_percentage=100
camera=bpy.data.objects.new('Diagnostic camera',bpy.data.cameras.new('Diagnostic camera'));scene.collection.objects.link(camera)
aim=o+np.array([0,-.012,.069])@b
camera.location=aim+np.array([-.806,.145,.092])@b
camera.rotation_euler=(Vector(aim)-camera.location).to_track_quat('-Z','Y').to_euler();camera.data.lens=61
bpy.context.view_layer.update()
projection=np.array(camera.calc_matrix_camera(bpy.context.evaluated_depsgraph_get(),x=1280,y=720))@np.array(camera.matrix_world.inverted())
def project(points):
    world=points@basis+origin
    clip=np.c_[world,np.ones(len(world))]@projection.T
    x=(.5+.5*clip[:,0]/clip[:,3])*1280;y=(.5-.5*clip[:,1]/clip[:,3])*720
    keep=(clip[:,3]>0)&(x>=0)&(x<1280)&(y>=0)&(y<720)
    return np.c_[x[keep],y[keep]].astype('f')
for f in (32,48,64):
    with np.load(root/f'read-4.5.18/{f:04}.npz') as g:
        np.savez_compressed(root/f'projection-{f}.npz',particles=project(g['p']),mesh=project(g['v']))
print('Portrait projections saved',flush=True)
