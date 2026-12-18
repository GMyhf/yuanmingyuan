"""Per-frame shore geometry checks, plus existing tree/camera review invariants."""
from pathlib import Path
import bpy,numpy as np,hashlib
from v1346_motion import audit_frame as trees_audit
_reference=None

def audit_frame(scene,cam,f,origin,enhancement):
 global _reference
 record=trees_audit(scene,cam,f,origin,enhancement);o=bpy.data.objects['V1348 continuous shore']
 if _reference is None:
  d=np.load('out/v1348/assets-final/patch.npz');p=d['vertices'];local=np.c_[p[:,0]-origin[0],origin[2]-p[:,2],p[:,1]-origin[1]].astype('<f4');faces=d['faces'].astype('<i4');_reference=hashlib.sha256(local.tobytes()+faces.tobytes()).hexdigest()
 p=np.empty((len(o.data.vertices),3),'<f4');ids=np.empty(len(o.data.loops),'<i4');o.data.vertices.foreach_get('co',p.ravel());o.data.loops.foreach_get('vertex_index',ids);signature=hashlib.sha256(p.tobytes()+ids.tobytes()).hexdigest();assert signature==_reference,('Shore geometry changed',f);matrix=np.array(o.matrix_world);assert np.max(abs(matrix-np.eye(4)))<1e-7
 iv=np.linalg.inv(np.array(cam.matrix_world));q=np.c_[p,np.ones(len(p))]@matrix.T@iv.T;fp=scene.render.resolution_x*cam.data.lens/cam.data.sensor_width;uv=np.c_[scene.render.resolution_x/2+fp*q[:,0]/-q[:,2],scene.render.resolution_y/2-fp*q[:,1]/-q[:,2]]
 record['shore']={'geometry_sha256':signature,'matches_V1348_final_asset':True,'vertices':len(p),'faces':len(ids)//3,'matrix_world':matrix.tolist(),'bbox_pixels':[uv.min(0).tolist(),uv.max(0).tolist()]}
 return record
