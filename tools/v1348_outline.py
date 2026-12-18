"""Project actual old/new terrain-water intersection, for geometric review only."""
from pathlib import Path
import json,numpy as np
from PIL import Image,ImageDraw
r=Path('out/v1348-review');a=np.load('out/v1348/assets-final/patch.npz');record=json.loads(Path('out/v1348-final/3840/11/0153.v1337.json').read_text());origin=np.array(json.loads(Path('out/cycles/11.json').read_text())['camera'][12:15]);iv=np.linalg.inv(np.array(record['matrix_world']));fp=3840*record['lens']/36
im=Image.open('out/v1345-stills/3840/11/0153.png').convert('RGB');draw=ImageDraw.Draw(im);counts={}
for label,tris,color in [('old',a['old_triangles'],(60,210,255)),('new',a['vertices'][a['faces']],(255,160,40))]:
 count=0
 for tri in tris:
  if not (tri[:,1].min()<0<tri[:,1].max()):continue
  points=[]
  for j in range(3):
   p,q=tri[j],tri[(j+1)%3]
   if p[1]*q[1]<0:points.append(p+(q-p)*(-p[1]/(q[1]-p[1])))
  if len(points)!=2:continue
  pts=np.array(points);local=np.c_[pts[:,0]-origin[0],origin[2]-pts[:,2],pts[:,1]-origin[1],np.ones(2)];q=local@iv.T;uv=np.c_[1920+fp*q[:,0]/-q[:,2],1080-fp*q[:,1]/-q[:,2]]
  draw.line([tuple(p) for p in uv],fill=color,width=2);count+=1
 counts[label]=count
im.crop((1680,1470,3000,2000)).save(r/'shoreline-overlay.png');(r/'shoreline-overlay.json').write_text(json.dumps({'line_segments':counts,'legend':{'cyan':'old terrain y=0 contour','orange':'new terrain y=0 contour'},'note':'Projected geometry, not image-derived water appearance; only replacement patch.'},indent=2))
p=r/'index.html';s=p.read_text().replace('</html>','<h2>实际地形与水位0平面的交线</h2><p>蓝：旧地形；橙：新地形。仅显示本段几何交线，不代表水材质像素边缘。</p><img src="shoreline-overlay.png"></html>');p.write_text(s);print('SHORELINE_OVERLAY',counts)
