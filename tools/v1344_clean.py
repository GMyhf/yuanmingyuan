"""Remove only peripheral, low, near-horizontal scan-ground faces; preserve raw assets."""
from pathlib import Path
import bpy,bmesh,numpy as np,json,shutil
src=Path('out/v1344/assets');dst=Path('out/v1344/assets-clean');dst.mkdir(exist_ok=True);report=json.loads((src/'models.json').read_text());audit=[]
for row in report['models']:
 name=row['name'];out=dst/f'{name}.blend';assert not out.exists()
 if name=='jacaranda_tree':shutil.copy2(src/f'{name}.blend',out);audit.append({'name':name,'removed_faces':0});continue
 with bpy.data.libraries.load(str(src/f'{name}.blend'),link=False) as (_,d):d.objects=[row['object']]
 o=d.objects[0];o.name=row['object'];mesh=o.data;before=len(mesh.polygons);lo=np.array(row['local_min']);hi=np.array(row['local_max']);height=hi[2]-lo[2];cut=lo[2]+height*.025;radius=height*.055
 bm=bmesh.new();bm.from_mesh(mesh);bm.normal_update();remove=[]
 for f in bm.faces:
  if max(v.co.z for v in f.verts)>cut:continue
  center=f.calc_center_median()
  if center.x*center.x+center.y*center.y<radius*radius:continue
  if f.normal.z>.70 or max(v.co.z for v in f.verts)<lo[2]+height*.006:remove.append(f)
 assert remove and len(remove)<before*.02,(name,len(remove),before)
 bmesh.ops.delete(bm,geom=remove,context='FACES');bm.to_mesh(mesh);bm.free();mesh.update();bpy.data.libraries.write(str(out),{o},fake_user=True)
 record={'name':name,'removed_faces':before-len(mesh.polygons),'before_faces':before,'after_faces':len(mesh.polygons),'max_removed_height':float(cut),'protected_core_radius':float(radius),'original_root_height':float(lo[2]),'upper_geometry_and_materials':'unchanged; low peripheral scan-ground face removal only'};audit.append(record);row['faces']=len(mesh.polygons);print('CLEANED',name,record['removed_faces'],flush=True)
report['cleanup']=audit;(dst/'models.json').write_text(json.dumps(report,ensure_ascii=False,indent=2))
