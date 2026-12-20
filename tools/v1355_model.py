"""Fit an adult HM08 head and articulated hands to the boat rig, in metres."""
from pathlib import Path
import numpy as np
import hashlib
from urllib.request import urlopen
asset=Path('out/v1355-human')
asset.mkdir(exist_ok=True)
base=Path('out/v1331/assets/human-base.obj')
assert hashlib.sha256(base.read_bytes()).hexdigest()=='8e761e6624b8f54536409135d1636da63b32486a90d4897f84e121d144f6fb4c'
raw=base.read_text()
p=np.array([l.split()[1:4] for l in raw.splitlines() if l.startswith('v ')],float)
def faces(name):
    return [[int(t.split('/')[0])-1 for t in l.split()[1:]] for l in raw.split('\ng '+name+'\n')[1].split('\ng ')[0].splitlines() if l.startswith('f ')]
body=faces('body')
q=p.copy()
for name,w,h in [('young',.57,'ed2e8c191cb6b87b4a2d97c80486acb2604fa549316c7aa2a738a5d5a14334dc'),('old',.43,'36dc5a3a135ded33885e814806b0e3668ca5bf44bddcebdee48ae75ae68bc3d3')]:
    path=asset/(name+'.target')
    if not path.exists():
        url='https://raw.githubusercontent.com/makehumancommunity/makehuman/master/makehuman/data/targets/macrodetails/asian-male-'+name+'.target'
        with urlopen(url,timeout=30) as response:data=response.read()
        assert hashlib.sha256(data).hexdigest()==h
        path.write_bytes(data)
    assert hashlib.sha256(path.read_bytes()).hexdigest()==h
    a=np.loadtxt(path)
    q[a[:,0].astype(int)]+=a[:,1:]*w
def joint(name,points=q):
    ids=sorted({i for f in faces('joint-l-'+name) for i in f})
    return points[ids].mean(0)

def unit(x):return x/np.linalg.norm(x)
def smooth(x):
    x=np.clip(x,0,1)
    return x*x*(3-2*x)

def hand(wrist,side):
    from v1331_grip import AXIS,POLE_A
    root=joint('hand')
    u=unit(joint('finger-3-1')-root)
    v=joint('finger-2-1')-joint('finger-5-1')
    v=unit(v-u*(u@v))
    basis=np.stack([u,v,np.cross(u,v)]).T
    local=(q-root)@basis
    mask=(local[:,0]>-.24)&(local[:,0]<2)&(abs(local[:,1])<1)&(abs(local[:,2])<.85)
    ids=np.flatnonzero(mask & (np.arange(len(q))<=13379))
    lut={i:j for j,i in enumerate(ids)}
    fs=[[lut[k] for k in f] for f in body if all(k in lut for k in f)]
    xyz=local[ids]
    x,y,z=xyz.T
    center=POLE_A+AXIS*((wrist-POLE_A)@AXIS)
    r=unit(wrist-center)
    tangent=np.cross(AXIS,r)
    # Register each vertex to the nearest phalanx in the undeformed mesh.
    dist=np.full(len(ids),np.inf)
    target=np.zeros_like(xyz)
    for j in range(1,6):
        chain=(np.array([joint(f'finger-{j}-{i}') for i in range(1,5)])-root)@basis
        for k,(a,b) in enumerate(zip(chain,chain[1:])):
            d=b-a
            t=np.clip(((xyz-a)@d)/(d@d),-.24 if not k else 0,1.2 if k==2 else 1)
            delta=xyz-a-t[:,None]*d
            err=np.linalg.norm(delta,axis=1)
            take=err<dist
            dist[take]=err[take]
            s=k+t
            if j==1:
                theta=-.18-.48*s
                radius=.047-.018*smooth(s/1.4)
                height=.028+.011*np.sin(s*1.65)
            else:
                theta=.22+s*(.95,1.04,1.,.83)[j-2]
                radius=.0305-.003*smooth(s/2)
                height=(.028,.008,-.011,-.028)[j-2]+.0015*np.sin(s*1.6+j)
            normal=unit(np.cross(unit(d),[0,1,0]))
            radial=radius-.091*(delta@normal)
            axial=height+.094*(delta@np.cross(normal,unit(d)))
            target[take]=np.stack([radial*np.cos(theta),radial*np.sin(theta),axial],axis=1)[take]
    # Keep the palm continuous into the wrist and sweep the thumb in opposition.
    palm=np.stack([.115-.083*x-.045*z,.006*x+.085*z,.092*y+.004*x],axis=1)
    blend=np.maximum(smooth((x-.54)/.42),smooth((y-.24)/.21)*smooth((x-.24)/.28))
    posed=palm+(target-palm)*blend[:,None]
    # Relax the webbing before enforcing cylinder clearance.
    edges=np.array([(a,b) for f in fs for a,b in zip(f,f[1:]+f[:1])])
    a,b=edges.T
    count=np.bincount(a,minlength=len(ids))
    for _ in range(4):
        mean=np.stack([np.bincount(a,weights=z[b],minlength=len(ids)) for z in posed.T],axis=1)/np.maximum(count[:,None],1)
        posed+=.42*(mean-posed)*(count>0)[:,None]
    rho=np.linalg.norm(posed[:,:2],axis=1)
    posed[:,:2]*=np.maximum(1,.0194/rho)[:,None]
    out=center+posed@np.stack([r,tangent,side*AXIS])
    return out,fs

def build(code):
    import bpy,bmesh,sys
    sys.path.insert(0,str(code))
    from v1331_grip import AXIS,POLE_A
    bpy.ops.wm.read_factory_settings(use_empty=True)
    with bpy.data.libraries.load(str(code/'actors.blend')) as (_,dst):dst.collections=['Boatman']
    coll=dst.collections[0]
    bpy.context.scene.collection.children.link(coll)
    # Register eyes, jaw, scalp and nape to the existing hat and collar.
    eye=joint('eye')
    qh=q.copy()
    qh[:,0]*=.110
    qh[:,1]=1.5364+(q[:,1]-eye[1])*.103
    qh[:,2]=.138+(q[:,2]-eye[2])*.104+.16*(qh[:,1]-.8)
    qh=qh[:,[0,2,1]]
    scalp=(p[:,1]>np.where(p[:,2]>.45,7.65,6.88))&(p[:,1]>6.2)
    for o in coll.objects:
        if o.type!='MESH':continue
        pts=np.array([v.co[:] for v in o.data.vertices])
        if o.get('actor_role')=='grip':
            pts,fs=hand(pts[:16].mean(0),o['side'])
            mesh=bpy.data.meshes.new('HM08 posed hand')
            mesh.from_pydata(pts.tolist(),[],fs)
            mesh.materials.append(o.data.materials[0])
            bm=bmesh.new();bm.from_mesh(mesh)
            bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces))
            bm.to_mesh(mesh);bm.free()
            mesh.polygons.foreach_set('use_smooth',np.ones(len(fs),bool))
            mesh.attributes.new('actor_rest','FLOAT_VECTOR','POINT')
            o.data=mesh
            v=pts-POLE_A;v-=np.outer(v@AXIS,AXIS)
            # Every face must lie wholly outside a supporting plane of the pole.
            mind=min(np.min(v[f]@unit(v[f].mean(0))) for f in fs)
            print('hand',o['side'],len(pts),len(fs),'support plane',mind)
            assert mind>.019
        elif o.name.startswith('Actor anatomical head'):
            # Continue the actual jaw mesh below the collar, without a second neck.
            ids=np.flatnonzero((p[:,1]>5.6)&(abs(p[:,0])<1.1)&(np.arange(len(q))<=13379))
            lut={i:j for j,i in enumerate(ids)}
            fs=[[lut[k] for k in f[::-1]] for f in body if all(k in lut for k in f)]
            pts=qh[ids].copy()
            neck=smooth((1.45-pts[:,2])/.055)*smooth((.23-pts[:,1])/.04)
            pts[:,1]+=.021*neck
            pts[:,0]*=1-.16*neck
            mesh=bpy.data.meshes.new('HM08 continuous neck')
            mesh.from_pydata(pts.tolist(),[],fs)
            mesh.materials.append(o.data.materials[0])
            mesh.polygons.foreach_set('use_smooth',np.ones(len(fs),bool))
            mesh.attributes.new('actor_rest','FLOAT_VECTOR','POINT')
            o.data=mesh
        elif o.name.startswith('Actor fitted scalp'):
            pts=qh[scalp].copy()
            pts[:,:2]=[0,.18]+(pts[:,:2]-[0,.18])*1.025
            pts[:,2]+=.0015
        elif o.name.startswith('Actor neck'):
            o.hide_render=True
            continue
        else:continue
        assert len(pts)==len(o.data.vertices)
        o.data.vertices.foreach_set('co',pts.astype('f').ravel())
        o.data.attributes['actor_rest'].data.foreach_set('vector',pts.astype('f').ravel())
        o.data.update()
    bpy.data.libraries.write(str(code/'boatman.blend'),{coll},compress=True)
if __name__=='__main__':
    import sys
    build(Path(sys.argv[1]))
