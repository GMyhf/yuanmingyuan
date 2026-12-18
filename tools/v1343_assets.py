"""Three genuinely different connected branch structures using existing leaf geometry/UV/materials."""
from pathlib import Path
import bpy,numpy as np,json,math
r=Path('out/v1343/assets-v3');assert not (r/'trees.blend').exists();samples=json.loads((r/'leaf-samples.json').read_text());info={x['name']:x for x in json.loads(Path('out/v1331/assets/vegetation.json').read_text())};lo=np.array(info['broad_mid']['min']);hi=np.array(info['broad_mid']['max'])
with bpy.data.libraries.load('out/v1331/assets/vegetation.blend',link=False) as (_,d):d.objects=['broad_mid']
source=d.objects[0];objects=[];reports=[]
for variant in range(3):
 rng=np.random.default_rng(13430+variant);verts=[];faces=[];uvs=[];materials=[];branch_count=0;leaf_count=0;attachments=[]
 def unit(a):return a/max(np.linalg.norm(a),1e-8)
 def frame(t):
  t=unit(t);ref=np.array([0.,0.,1.]) if abs(t[2])<.92 else np.array([1.,0.,0.]);a=unit(np.cross(t,ref));return t,a,np.cross(t,a)
 def tube(points,radius,end_radius,sides=7):
  points=np.asarray(points);start=len(verts)
  for j,p in enumerate(points):
   t,a,b=frame(points[min(j+1,len(points)-1)]-points[max(0,j-1)]);rad=radius+(end_radius-radius)*j/(len(points)-1)
   for k in range(sides):verts.append((p+rad*(math.cos(k*math.tau/sides)*a+math.sin(k*math.tau/sides)*b)).tolist())
  for j in range(len(points)-1):
   for k in range(sides):
    faces.append([start+j*sides+k,start+j*sides+(k+1)%sides,start+(j+1)*sides+(k+1)%sides,start+(j+1)*sides+k]);materials.append(2);uvs.append([[k/sides,float(points[j][2])/4.5],[(k+1)/sides,float(points[j][2])/4.5],[(k+1)/sides,float(points[j+1][2])/4.5],[k/sides,float(points[j+1][2])/4.5]])
  for j in (0,len(points)-1):faces.append([start+j*sides+k for k in (range(sides-1,-1,-1) if j==0 else range(sides))]);materials.append(2);uvs.append([[.5+.45*math.cos(k*math.tau/sides),.5+.45*math.sin(k*math.tau/sides)] for k in range(sides)])
 def curve(a,b,sag=.08):
  a=np.asarray(a);b=np.asarray(b);return np.array([a*(1-t)+b*t+np.array([0,0,sag*math.sin(t*math.pi)]) for t in np.linspace(0,1,9)])
 def at(path,t):
  x=t*(len(path)-1);j=min(len(path)-2,int(x));return path[j]*(1-(x-j))+path[j+1]*(x-j)
 if variant==0:
  trunk=curve([0,0,0],[.03,-.12,1.05],0);leaders=[curve(trunk[-1],[-.48,-.62,3.85],.10),curve(trunk[-1],[.60,-.45,3.60],.13)];primary_count=18;spread=1.20
 elif variant==1:
  trunk=curve([0,0,0],[.10,-.30,4.12],.02);leaders=[trunk];primary_count=16;spread=.92
 else:
  trunk=np.array([[0,0,0],[.10,-.12,.6],[.25,-.38,1.25],[.35,-.68,1.95]]);leaders=[curve(trunk[-1],[.03,-1.05,3.95],.10),curve(trunk[-1],[.72,-.95,3.23],.05)];primary_count=15;spread=1.12
 tube(trunk,.085 if variant!=1 else .072,.025 if variant==1 else .055,11)
 if variant!=1:
  for leader in leaders:tube(leader,.053,.016,9)
 fractions=np.sort(rng.uniform(.28,.94,primary_count))
 for i in range(primary_count):
  leader=leaders[i%len(leaders)];fraction=float(fractions[i]);a=at(leader,fraction);angle=i*2.39996+variant*.65+rng.normal(0,.38);rad=spread*(.62+.38*math.sin((fraction-.2)*math.pi));direction=np.array([math.cos(angle),math.sin(angle),0]);b=a+direction*rad+np.array([0,0,-.10+.90*rng.random()]);b[1]-=.14;primary=curve(a,b,.12);tube(primary,.026,.007);branch_count+=1;attachments.append(float(np.linalg.norm(primary[0]-a)))
  for j in range(5):
   start=at(primary,.27+j*.145);side_angle=angle+(-1 if j%2 else 1)*(.6+.2*rng.random());vec=np.array([math.cos(side_angle),math.sin(side_angle),-.45+1.5*rng.random()]);end=start+vec*(.35+.22*rng.random());secondary=curve(start,end,.05);tube(secondary,.009,.0038,6);branch_count+=1
   for k in range(4):
    root=at(secondary,.27+k*.21);az=side_angle+(1 if k%2 else -1)*(.8+.3*rng.random());v=np.array([math.cos(az),math.sin(az),-.85+1.9*rng.random()]);tip=root+v*(.24+.15*rng.random());twig=curve(root,tip,.025);tube(twig,.0035,.0009,5);branch_count+=1
    for n in range(16):
     pos=at(twig,.12+n*.055);t,side,up=frame(tip-root)
     for sign in (-1,-.45,.45,1):
      leaf=samples[int(rng.integers(len(samples)))];q=np.array(leaf['vertices']);q-=q[np.argmin(q[:,0])];major=unit(side*sign+t*.38+np.array([0,0,.20]));normal=unit(np.cross(major,t+.15*up));lateral=np.cross(normal,major);R=np.array([major,lateral,normal]);size=1.2+.25*rng.random();petiole=pos+major*.012;tube([pos,petiole],.0008,.0005,4)
      base=len(verts);verts.extend((q@R*size+petiole).tolist())
      for f,uv in zip(leaf['faces'],leaf['uv']):faces.append([base+x for x in f]);materials.append(1);uvs.append(uv)
      leaf_count+=1
 # Fit inside the old envelope while anchoring the trunk base at its original root height.
 p=np.asarray(verts);p[:,2]=np.maximum(p[:,2],0);scale=[]
 for axis in (0,1):scale.append(min(1.,hi[axis]/max(p[:,axis].max(),1e-8),lo[axis]/min(p[:,axis].min(),-1e-8))*[.98,.76,.92][variant])
 p[:,0]*=scale[0];p[:,1]*=scale[1];p[:,2]*=min(1.,(hi[2]-lo[2]-.02)*[.92,1.,.88][variant]/p[:,2].max());p[:,2]+=lo[2]
 assert (p.min(0)>=lo-1e-5).all() and (p.max(0)<=hi+1e-5).all()
 mesh=bpy.data.meshes.new(f'V1343 structure {variant}');mesh.from_pydata(p.tolist(),[],faces);mesh.update()
 for mat in source.data.materials:mesh.materials.append(mat)
 mesh.polygons.foreach_set('material_index',np.array(materials,dtype='i4'));uvlayer=mesh.uv_layers.new(name=source.data.uv_layers.active.name);uvlayer.data.foreach_set('uv',np.asarray([uv for group in uvs for uv in group],dtype='f4').ravel());mesh.polygons.foreach_set('use_smooth',np.array([m==2 for m in materials],dtype=bool))
 o=bpy.data.objects.new(f'V1343 tree {variant}',mesh);objects.append(o);reports.append({'name':o.name,'profile':['low twin fork, broad crown','upright trunk, tiered crown','leaning asymmetric fork'][variant],'vertices':len(p),'faces':len(faces),'branches':branch_count,'leaf_elements':leaf_count,'max_attachment_gap':max(attachments),'min':p.min(0).tolist(),'max':p.max(0).tolist(),'xy_fit':scale,'root':[0,0,float(lo[2])],'material_face_counts':{str(i):materials.count(i) for i in range(3)}})
bpy.data.libraries.write(str(r/'trees.blend'),set(objects),fake_user=True);(r/'trees.json').write_text(json.dumps({'models':reports,'materials_source':'out/v1331/assets/vegetation.blend:broad_mid','leaf_source':'broad_high connected leaf components with original loop UVs','generated_branch_structures':True,'historical_species_claim':False},indent=2));print('TREES_BUILT',[(x['profile'],x['leaf_elements'],x['faces']) for x in reports])
