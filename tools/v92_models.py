"""CC0 assets, adapted to local figure axes and the existing tree survey."""
from pathlib import Path
import numpy as np
import bpy
import os
assets=Path('out/v92/assets').resolve()
sites=[]

def tree_site(pos,height):
    sites.append((tuple(pos),float(height)))

def grove(scene,shot):
    if not sites:return
    with bpy.data.libraries.load(str(assets/'tree.blend'),link=False) as (_,dst):
        dst.objects=['tree_small_02_LOD1']
    model=dst.objects[0]
    for im in bpy.data.images:
        if 'tree_small_02' in im.filepath:
            im.filepath=str(assets/'textures'/Path(im.filepath).name)
            assert Path(im.filepath).is_file()
    rng=np.random.default_rng(883)
    for i,(pos,h) in enumerate(sites):
        o=bpy.data.objects.new('Poly Haven • tree',model.data)
        o.location=pos
        r=h/4.55
        o.scale=(r*rng.uniform(.81,1.13),r*rng.uniform(.77,1.08),r)
        o.rotation_euler=(rng.normal(0,.038),rng.normal(0,.04),rng.uniform(0,6.28))
        scene.collection.objects.link(o)
    print('V92 trees',shot,len(sites),len(model.data.polygons),flush=True)

def anatomy(boat,skin,dark,hair,oval):
    from dashuifa_v6 import mesh
    raw=((Path(os.environ['YMY_V1331_ASSETS'])/'human-base.obj') if os.getenv('YMY_V1331') else (assets/'base.obj')).read_text()
    points=np.array([l.split()[1:4] for l in raw.splitlines() if l.startswith('v ')],float)
    body=raw.split('\ng body\n')[1].split('\ng ')[0]
    faces=[[int(t.split('/')[0])-1 for t in l.split()[1:]] for l in body.splitlines() if l.startswith('f ')]
    def part(name,mask,mat,transform):
        ids=np.flatnonzero(mask)
        lookup=dict(zip(ids,range(len(ids))))
        polys=[[lookup[k] for k in face[::-1]] for face in faces if all(mask[k] for k in face)]
        ob=mesh(name,transform(*points[ids].T).tolist(),polys,mat,True)
        print('V92',name,len(polys),flush=True)
        return ob
    x,y,z=points.T
    part('HM08 portrait',y>5.64,skin,lambda x,y,z:np.column_stack((x*(.104 if boat else .098),.016+z*.098,1.536+(y-7.28)*.099)))
    for s in (-1,1):
        oval(hair,s*.031,.139,1.536,.012,.011,.010)
    if not boat:return
    for s in (-1,1):
        def fit(x,y,z):
            h=.085+(y+7.45)*.096
            k=np.clip((h-.1)/.34,0,1)
            thigh=np.clip((h-.44)/.39,0,1)
            axis=np.interp(y,[-8,-7.45,-3.69,.49],[2.2,2.196,1.58,1.10])
            off=np.interp(y,[-8,-7.45,-3.69,.49],[0,0,.32,.123])
            a=s*x-axis
            b=z-off
            theta=np.arctan2(b,a)
            r=(.067+.028*k+.013*thigh)*(1+.057*np.sin(9*theta+h*4)+.04*np.cos(61*h+3*np.sin(theta)))
            r*=1+.085*np.sin(96*h+2*theta)*np.exp(-((h-.26)/.12)**2)
            return np.column_stack((s*(.14-.067*thigh+r*np.cos(theta)),(.222*s+.067*k)*(1-thigh)+r*np.sin(theta),h))
        part('HM08 fitted trousers',(s*x>.13)&(y> -7.56)&(y<-.22),dark,fit)
