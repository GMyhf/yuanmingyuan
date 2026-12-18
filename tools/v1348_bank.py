"""Replace matched shore triangles after fixed tree placement; continuous wet/dry material."""
from pathlib import Path
import bpy,bmesh,numpy as np,json,hashlib,itertools
from mathutils import Vector
from mathutils.bvhtree import BVHTree
ROOT=Path('out/v1348/assets-final')
PERMS=np.array(list(itertools.permutations(range(3))))
def coords(o):
 p=np.empty((len(o.data.vertices),3),'f4');o.data.vertices.foreach_get('co',p.ravel());return p

def apply(scene,origin):
 from v1345_integration import apply as previous
 audit=previous(scene,origin);bpy.context.view_layer.update();data=np.load(ROOT/'patch.npz');old=data['old_triangles'];p=data['vertices'];faces=data['faces'];lo=old.min((0,1))-.01;hi=old.max((0,1))+.01
 # Small hash buckets match actual source triangles after float32 origin conversion.
 table={}
 for i,c in enumerate(old.mean(1)):table.setdefault(tuple(np.floor(c/.01).astype(int)),[]).append(i)
 used=set();matches=[];errors=[];ground=[o for o in scene.objects if o.type=='MESH' and any(m and m.get('family')=='ground' for m in o.data.materials)]
 old_objects=[o for o in scene.objects if o.type=='MESH' and o.name.startswith(('V1331 ','V1337 ','V1334 understory'))]
 def placed_hash():
  h=hashlib.sha256()
  for o in sorted(old_objects,key=lambda x:x.name):h.update(o.name.encode());h.update(o.data.name.encode());h.update(np.asarray(o.matrix_world,dtype='<f4').tobytes())
  return h.hexdigest()
 before=placed_hash();material=None
 for o in ground:
  v=coords(o);q=np.c_[v,np.ones(len(v))]@np.array(o.matrix_world).T;world=np.c_[q[:,0]+origin[0],q[:,2]+origin[1],origin[2]-q[:,1]]
  if np.any(world.max(0)<lo) or np.any(world.min(0)>hi):continue
  ids=np.empty(len(o.data.loops),'i4');o.data.loops.foreach_get('vertex_index',ids);f=ids.reshape(-1,3);centers=world[f].mean(1);candidates=np.where(((centers>=lo)&(centers<=hi)).all(1))[0];remove=[]
  for fi in candidates:
   key=np.floor(centers[fi]/.01).astype(int);options=[]
   for off in itertools.product((-1,0,1),repeat=3):options.extend(table.get(tuple(key+off),[]))
   tri=world[f[fi]];best=None
   for j in options:
    if j in used:continue
    error=float(np.linalg.norm(old[j][PERMS]-tri[None],axis=2).max(1).min())
    if error<.001 and (best is None or error<best[0]):best=(error,j)
   if best:errors.append(best[0]);used.add(best[1]);remove.append(int(fi))
  if not remove:continue
  matches.append((o,remove));material=material or next(m for m in o.data.materials if m and m.get('family')=='ground')
 assert len(used)==len(old),('Missing/duplicate source faces',len(used),len(old))
 removal=[]
 for o,remove in matches:
  original=coords(o);beforefaces=len(o.data.polygons);bm=bmesh.new();bm.from_mesh(o.data);bm.faces.ensure_lookup_table();bmesh.ops.delete(bm,geom=[bm.faces[i] for i in remove],context='FACES_ONLY');bm.to_mesh(o.data);bm.free();o.data.update();assert np.array_equal(original,coords(o)),'Untouched vertices changed';assert len(o.data.polygons)==beforefaces-len(remove)
  removal.append({'object':o.name,'removed_faces':len(remove),'all_original_vertex_positions_unchanged':True})
 # Mesh coordinates use Blender-local x,-z,y with identity object matrix.
 local=np.c_[p[:,0]-origin[0],origin[2]-p[:,2],p[:,1]-origin[1]]
 mesh=bpy.data.meshes.new('V1348 continuous shore');mesh.from_pydata(local.tolist(),[],faces.tolist());mesh.update();mesh.polygons.foreach_set('use_smooth',np.ones(len(mesh.polygons),bool))
 mat=material.copy();mat.name='V1348 wet soil to grass';mesh.materials.append(mat);attr=mesh.attributes.new('V1348Distance','FLOAT','POINT');attr.data.foreach_set('value',data['distance'].astype('f4'));sc=mesh.attributes.new('V1348Scope','FLOAT','POINT');sc.data.foreach_set('value',data['scope'].astype('f4'));tr=mat.node_tree;bs=tr.nodes.get('Principled BSDF');link=tr.links.new
 def node(t):return tr.nodes.new('ShaderNode'+t)
 d=node('Attribute');d.attribute_name='V1348Distance';band=node('MapRange');band.clamp=True;band.inputs['From Min'].default_value=0;band.inputs['From Max'].default_value=3.0;band.inputs['To Min'].default_value=.88;band.inputs['To Max'].default_value=0;link(d.outputs['Fac'],band.inputs['Value'])
 geo=node('NewGeometry');noise=node('TexNoise');noise.inputs['Scale'].default_value=.8;noise.inputs['Detail'].default_value=2;link(geo.outputs['Position'],noise.inputs['Vector']);ramp=node('ValToRGB');ramp.color_ramp.elements[0].color=(.025,.029,.017,1);ramp.color_ramp.elements[1].color=(.075,.068,.036,1);link(noise.outputs['Fac'],ramp.inputs[0]);mix=node('MixRGB');base=bs.inputs['Base Color'].links[0].from_socket;scope=node('Attribute');scope.attribute_name='V1348Scope';amount=node('Math');amount.operation='MULTIPLY';link(band.outputs[0],amount.inputs[0]);link(scope.outputs['Fac'],amount.inputs[1]);link(amount.outputs[0],mix.inputs[0]);link(base,mix.inputs[1]);link(ramp.outputs[0],mix.inputs[2]);link(mix.outputs[0],bs.inputs['Base Color'])
 obj=bpy.data.objects.new('V1348 continuous shore',mesh);scene.collection.objects.link(obj);bpy.context.view_layer.update()
 deps=bpy.context.evaluated_depsgraph_get();surfaces=[]
 for o in ground+[obj]:
  corners=np.array([list(o.matrix_world@Vector(c)) for c in o.bound_box]);xmin,ymin,zmin=corners.min(0);xmax,ymax,zmax=corners.max(0)
  # Only ground objects around the hero roots need a BVH.
  if xmax<1820-origin[0] or xmin>1930-origin[0] or ymax<origin[2]+145 or ymin>origin[2]+275:continue
  surfaces.append((o,BVHTree.FromObject(o,deps),o.matrix_world.inverted()))
 rootchecks=[]
 for row in audit['v1345_integration']['trees']:
  x,h,z=row['root'];start=Vector((x-origin[0],origin[2]-z,h-origin[1]+2));hits=[]
  for o,bvh,inv in surfaces:
   pos,normal,index,dist=bvh.ray_cast(inv@start,inv.to_3x3()@Vector((0,0,-1)),5)
   if pos is not None:hits.append((o.matrix_world@pos).z)
  assert hits,('No ground beneath root',row['asset']);gap=h-origin[1]-max(hits);assert abs(gap)<.06,(row['asset'],gap);rootchecks.append({'asset':row['asset'],'gap_m':float(gap)})
 assert before==placed_hash()
 audit['v1348_bank']={'removed':removal,'replacement_faces':len(faces),'replacement_vertices':len(p),'matched_source_faces':len(used),'max_matching_error_m':max(errors),'existing_vegetation_hash':before,'existing_vegetation_unchanged':True,'hero_root_checks':rootchecks,'water_mesh_unchanged':True,'source':'V13.45 baseline; no V13.47 relief/plants','geometry_validation':json.loads((ROOT/'geometry-validation.json').read_text()),'material':'ground material inherited;0–3m signed shore-distance wet-soil transition, no overlay sheets','scope':'one foreground shore segment, static visual trial only'}
 print('V1348_BANK',json.dumps(audit['v1348_bank']),flush=True);return audit
