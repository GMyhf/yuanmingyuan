"""Full-frame landscape candidate: native stone courses and grouped outer planting."""
from pathlib import Path
import json,hashlib,itertools,math
import bpy,bmesh,numpy as np
from mathutils import Vector,Matrix
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree
R=Path('out/v1350/assets');PERMS=np.array(list(itertools.permutations(range(3))))
def coords(o):
 p=np.empty((len(o.data.vertices),3),'f4');o.data.vertices.foreach_get('co',p.ravel());return p

def remove_stones(scene,origin):
 old=np.load(R/'old-stones.npz')['triangles'];lo=old.min((0,1))-.01;hi=old.max((0,1))+.01;table={}
 for i,c in enumerate(old.mean(1)):table.setdefault(tuple(np.floor(c/.01).astype(int)),[]).append(i)
 used=set();matches=[];errors=[]
 for o in scene.objects:
  if o.type!='MESH' or not any(m and m.get('family') in ('stone','shore-v1339') for m in o.data.materials):continue
  v=coords(o);q=np.c_[v,np.ones(len(v))]@np.array(o.matrix_world).T;world=np.c_[q[:,0]+origin[0],q[:,2]+origin[1],origin[2]-q[:,1]]
  if not len(world) or np.any(world.max(0)<lo) or np.any(world.min(0)>hi):continue
  ids=np.empty(len(o.data.loops),'i4');o.data.loops.foreach_get('vertex_index',ids);f=ids.reshape(-1,3);c=world[f].mean(1);candidates=np.where(((c>=lo)&(c<=hi)).all(1))[0];remove=[]
  for fi in candidates:
   key=np.floor(c[fi]/.01).astype(int);options=[]
   for off in itertools.product((-1,0,1),repeat=3):options.extend(table.get(tuple(key+off),[]))
   best=None
   for j in options:
    if j in used:continue
    err=float(np.linalg.norm(old[j][PERMS]-world[f[fi]][None],axis=2).max(1).min())
    if err<.001 and (best is None or err<best[0]):best=(err,j)
   if best:used.add(best[1]);remove.append(int(fi));errors.append(best[0])
  if remove:matches.append((o,remove))
 assert len(used)==len(old),('Missing stone faces',len(used),len(old))
 report=[]
 for o,remove in matches:
  original=coords(o);nf=len(o.data.polygons);bm=bmesh.new();bm.from_mesh(o.data);bm.faces.ensure_lookup_table();bmesh.ops.delete(bm,geom=[bm.faces[i] for i in remove],context='FACES_ONLY');bm.to_mesh(o.data);bm.free();o.data.update();assert np.array_equal(original,coords(o));assert len(o.data.polygons)==nf-len(remove);report.append({'object':o.name,'removed_faces':len(remove)})
 return {'objects':report,'matched_faces':len(used),'max_error_m':max(errors)}

def rock_material(mat,origin):
 tr=mat.node_tree;bs=tr.nodes.get('Principled BSDF');link=tr.links.new
 def node(t):return tr.nodes.new('ShaderNode'+t)
 base=bs.inputs['Base Color'].links[0].from_socket if bs.inputs['Base Color'].links else None
 if base:
  bw=node('RGBToBW');link(base,bw.inputs[0]);r=node('ValToRGB');r.color_ramp.elements[0].position=.025;r.color_ramp.elements[0].color=(.075,.090,.086,1);r.color_ramp.elements[1].position=.40;r.color_ramp.elements[1].color=(.24,.26,.25,1);link(bw.outputs[0],r.inputs[0]);color=r.outputs[0]
 else:
  r=node('RGB');r.outputs[0].default_value=(.16,.18,.17,1);color=r.outputs[0]
 geo=node('NewGeometry');xyz=node('SeparateXYZ');link(geo.outputs['Position'],xyz.inputs[0]);wet=node('MapRange');wet.clamp=True;wet.inputs['From Min'].default_value=-origin[1]-.15;wet.inputs['From Max'].default_value=-origin[1]+.40;wet.inputs['To Min'].default_value=.65;wet.inputs['To Max'].default_value=0;link(xyz.outputs['Z'],wet.inputs['Value']);mix=node('MixRGB');mix.blend_type='MULTIPLY';link(wet.outputs[0],mix.inputs[0]);link(color,mix.inputs[1]);mix.inputs[2].default_value=(.42,.48,.45,1);link(mix.outputs[0],bs.inputs['Base Color'])
 rough=bs.inputs['Roughness']
 if rough.links:
  floor=node('Math');floor.operation='MAXIMUM';link(rough.links[0].from_socket,floor.inputs[0]);floor.inputs[1].default_value=.72;link(floor.outputs[0],rough)
 else:rough.default_value=.85
 bs.inputs['Specular IOR Level'].default_value=.22

def apply(scene,origin):
 from v1348_bank import apply as previous
 audit=previous(scene,origin);bpy.context.view_layer.update();existing=[o for o in scene.objects if o.type=='MESH' and o.name.startswith(('V1331 ','V1337 ','V1334 understory'))]
 def signature():
  h=hashlib.sha256()
  for o in sorted(existing,key=lambda x:x.name):h.update(o.name.encode());h.update(o.data.name.encode());h.update(np.asarray(o.matrix_world,dtype='<f4').tobytes())
  return h.hexdigest()
 before=signature();removal=remove_stones(scene,origin);plan=json.loads((R/'stone-plan.json').read_text());models={x['asset']:x for x in json.loads((R/'rocks.json').read_text())};sources={}
 for name,info in models.items():
  with bpy.data.libraries.load(str(R/(name+'.blend')),link=False) as (_,dst):dst.objects=[info['object']]
  src=dst.objects[0];src.data=src.data.copy()
  for i,mat in enumerate(src.data.materials):
   if mat:src.data.materials[i]=mat.copy();rock_material(src.data.materials[i],origin)
  sources[name]=src
 for row in plan['placements']:
  info=models[row['asset']];lo=np.array(info['min']);hi=np.array(info['max']);anchor=Vector(((lo[0]+hi[0])/2,(lo[1]+hi[1])/2,lo[2]));x,h,z=row['position'];mat=Matrix.Translation((x-origin[0],origin[2]-z,h-origin[1]))@Matrix.Rotation(row['angle'],4,'Z')@Matrix.Scale(row['scale'],4)@Matrix.Translation(-anchor);obj=bpy.data.objects.new('V1350 bank '+row['course'],sources[row['asset']].data);scene.collection.objects.link(obj);obj.matrix_world=mat
 soil=bpy.data.materials.new('V1350 compact bank soil');soil.use_nodes=True;bs=soil.node_tree.nodes.get('Principled BSDF');bs.inputs['Base Color'].default_value=(.047,.052,.030,1);bs.inputs['Roughness'].default_value=.96
 for row in plan['backings']:
  p=np.array(row['vertices']);local=np.c_[p[:,0]-origin[0],origin[2]-p[:,2],p[:,1]-origin[1]];mesh=bpy.data.meshes.new('V1350 continuous soil');mesh.from_pydata(local.tolist(),[],row['faces']);mesh.materials.append(soil);mesh.update();obj=bpy.data.objects.new('V1350 buried bank core',mesh);scene.collection.objects.link(obj)
 bpy.context.view_layer.update();deps=bpy.context.evaluated_depsgraph_get();grounds=[]
 for o in scene.objects:
  if o.type!='MESH' or not any(m and m.get('family')=='ground' for m in o.data.materials):continue
  box=np.array([list(o.matrix_world@Vector(c)) for c in o.bound_box]);lo,hi=box.min(0),box.max(0)
  if hi[0]<1800-origin[0] or lo[0]>1910-origin[0] or hi[1]<origin[2]+90 or lo[1]>origin[2]+250:continue
  grounds.append((o,BVHTree.FromObject(o,deps),o.matrix_world.inverted(),lo,hi))
 def local(p):return Vector((p[0]-origin[0],origin[2]-p[2],p[1]-origin[1]))
 def ground(p):
  pos=local(p);hits=[]
  for o,bvh,inv,lo,hi in grounds:
   if not(lo[0]<=pos.x<=hi[0] and lo[1]<=pos.y<=hi[1]):continue
   q,n,idx,dist=bvh.ray_cast(inv@(pos+Vector((0,0,3))),inv.to_3x3()@Vector((0,0,-1)),8)
   if q is not None:hits.append(o.matrix_world@q)
  return max(hits,key=lambda x:x.z) if hits else None
 tall=[o for o in existing if any(s in o.name for s in ('broad','conifer'))];kd=KDTree(len(tall))
 for i,o in enumerate(tall):kd.insert((o.location.x,o.location.y,0),i)
 kd.balance();planting=json.loads((R/'planting.json').read_text());treeinfo={x['name']:x for x in json.loads(Path('out/v1344/assets-clean/models.json').read_text())['models']};hero={x['asset']:bpy.data.objects[x['object']] for x in audit['v1344_trees']['changed']};cam=json.loads(Path('out/v1348-final/3840/11/0153.v1337.json').read_text());iv=np.linalg.inv(np.array(cam['matrix_world']));protected=[(560,300,1370,610),(924,646,982,711)];trees=[];rejected={'trees':0,'shrubs':0};newpoints=[]
 for row in planting['trees']:
  p=ground(row['position'])
  if p is None:rejected['trees']+=1;continue
  _,_,d=kd.find((p.x,p.y,0))
  if d<3.8 or any((p-q).length<6 for q in newpoints):rejected['trees']+=1;continue
  info=treeinfo[row['asset']];lo=np.array(info['local_min']);hi=np.array(info['local_max']);initial=row['height']/(hi[2]-lo[2]);scale=initial;corners=np.array(list(itertools.product(*zip(lo,hi))));accepted=False
  for _ in range(5):
   M=Matrix.Translation(p)@Matrix.Rotation(row['angle'],4,'Z')@Matrix.Scale(scale,4)@Matrix.Translation((0,0,-float(lo[2])));q=np.c_[corners,np.ones(8)]@np.array(M).T@iv.T;uv=np.c_[800+1600*38/36*q[:,0]/-q[:,2],450-1600*38/36*q[:,1]/-q[:,2]];mn,mx=uv.min(0),uv.max(0)
   if not any(mn[0]<b and mx[0]>a and mn[1]<d and mx[1]>c for a,c,b,d in protected):accepted=True;break
   scale*=.9
  if not accepted:rejected['trees']+=1;continue
  src=hero[row['asset']];o=bpy.data.objects.new('V1350 grove '+row['asset'],src.data);scene.collection.objects.link(o);o.matrix_world=M
  # Preserve shared geometry; move only the new instance's wood root-color band.
  hero_root=next(x['root'] for x in audit['v1344_trees']['changed'] if x['asset']==row['asset']);delta=p.z-(hero_root[1]-origin[1])
  for slot in o.material_slots:
   if not slot.material or 'leaves' in slot.material.name.lower():continue
   mat=slot.material.copy();slot.link='OBJECT';slot.material=mat
   for node in mat.node_tree.nodes:
    if node.type=='MAP_RANGE' and abs(node.inputs['From Max'].default_value-node.inputs['From Min'].default_value-.42)<1e-3:
     node.inputs['From Min'].default_value+=delta;node.inputs['From Max'].default_value+=delta
  trees.append({'asset':row['asset'],'root_local':list(p),'height_m':float(scale*(hi[2]-lo[2])),'view_bbox':[mn.tolist(),mx.tolist()]});newpoints.append(p.copy())
 shrubinfo={x['name']:x for x in json.loads(Path('out/v1331/assets/vegetation.json').read_text())};shrubs=[]
 for row in planting['shrubs']:
  p=ground(row['position'])
  if p is None:rejected['shrubs']+=1;continue
  _,_,d=kd.find((p.x,p.y,0))
  if d<1.1:rejected['shrubs']+=1;continue
  src=bpy.data.objects[row['kind']];info=shrubinfo[row['kind']];scale=row['height']/(info['max'][2]-info['min'][2]);o=bpy.data.objects.new('V1350 grouped understory',src.data);scene.collection.objects.link(o);o.scale=(scale,)*3;o.rotation_euler.z=row['angle'];o.location=p-Vector((0,0,info['min'][2]*scale));shrubs.append([*list(p),row['height'],row['angle']])
 bpy.context.view_layer.update();assert before==signature();assert len(trees)>=8 and len(shrubs)>=600,('No meaningful full-frame planting',len(trees),len(shrubs))
 audit['v1350_landscape']={'stone_removal':removal,'removed_stone_instances':plan['removed_instances'],'new_rock_instances':len(plan['placements']),'rock_assets':list(models),'bank_groups':plan['group_count'],'support':plan['support'],'added_trees':trees,'added_shrubs':len(shrubs),'shrubs_sha256':hashlib.sha256(np.array(shrubs,dtype='<f4').tobytes()).hexdigest(),'rejected':rejected,'all_existing_vegetation_unchanged':True,'existing_vegetation_hash':before,'protected_view_rectangles':protected,'water_and_V1348_shore_unchanged':True,'historical_planting_and_lithology_claim':False}
 print('V1350_LANDSCAPE',json.dumps(audit['v1350_landscape']),flush=True);return audit
