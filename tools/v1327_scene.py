"""V13.27 isolated visual review. No change unless YMY_REVIEW is set."""
import math,os
from pathlib import Path
import bpy,numpy as np
from mathutils import Quaternion

def leaf_cloud(p,name,shot):
    lo=p.min(0);hi=p.max(0);span=np.maximum(hi-lo,.15);center=(lo+hi)/2
    seed=int(abs(center @ np.array([391.,719.,113.]))*100)%2**32
    rng=np.random.default_rng(seed)
    d=np.linalg.norm(center)
    n=int(np.clip(110000/(d+90),32,500))
    if not name.endswith('-bb'):n=min(900,n*2)
    # Opaque billboard rectangles become irregular, disconnected leaf clusters.
    if name.endswith('-bb'):
        span[2]=max(span[2],span[0]*.72);span[0]=max(span[0],span[2]*.72)
    dirs=rng.normal(size=(n,3));dirs/=np.linalg.norm(dirs,axis=1)[:,None]
    q=dirs*rng.uniform(.25,1,(n,1))**.33
    if 'pine' in name or 'bai' in name:
        q[:,[0,2]]*=np.clip(1.1-.55*q[:,1:2],.3,1.2)
    c=center+q*span*.48
    size=min(max(span[0],span[2])*.14,.65) if name.endswith('-bb') else min(max(span)*.09,.32)
    a=rng.normal(size=(n,3));a/=np.linalg.norm(a,axis=1)[:,None];a*=size*rng.uniform(.6,1.3,(n,1))
    b=np.cross(a,rng.normal(size=(n,3)));b/=np.maximum(np.linalg.norm(b,axis=1)[:,None],1e-8);b*=size*.55
    v=np.stack([c+a,c+b,c-a,c-b],axis=1).reshape(-1,3)
    f=np.arange(n*4).reshape(-1,4)[:,[0,1,2,2,3,0]].reshape(-1,3)
    tint=np.array([.045,.115,.034]) if any(x in name for x in ('pine','bai')) else np.array([.09,.16,.043])
    col=np.ones((n,4),dtype='f');col[:,:3]=tint*rng.uniform(.55,1.5,(n,1))*rng.uniform(.82,1.14,(1,3))
    cols=np.repeat(col,4,axis=0)
    if shot==11:
        # A leaf-only cloud was too transparent at aerial scale. Add irregular
        # overlapping opaque crown lobes, retaining the original crown bounds.
        sv,sf=crown_sphere()
        for k in range(3):
            offset=rng.uniform(-.18,.18,3)*span
            radial=1+.12*np.sin(sv[:,0]*7+seed%11)+.08*np.sin(sv[:,2]*11+k)
            shell=center+offset+sv*radial[:,None]*span*rng.uniform(.29,.37,3)
            faces=sf+len(v)
            cc=np.ones((len(shell),4),dtype='f');cc[:,:3]=tint*rng.uniform(.70,1.1)*(0.85+.15*sv[:,1:2])
            v=np.concatenate((v,shell));f=np.concatenate((f,faces));cols=np.concatenate((cols,cc))
    return v.astype('f'),f.astype('i4'),cols

from functools import lru_cache
@lru_cache(None)
def crown_sphere():
    t=(1+5**.5)/2
    v=np.array([(-1,t,0),(1,t,0),(-1,-t,0),(1,-t,0),(0,-1,t),(0,1,t),(0,-1,-t),(0,1,-t),(t,0,-1),(t,0,1),(-t,0,-1),(-t,0,1)],float)
    f=np.array([(0,11,5),(0,5,1),(0,1,7),(0,7,10),(0,10,11),(1,5,9),(5,11,4),(11,10,2),(10,7,6),(7,1,8),(3,9,4),(3,4,2),(3,2,6),(3,6,8),(3,8,9),(4,9,5),(2,4,11),(6,2,10),(8,6,7),(9,8,1)])
    verts=v.tolist();edges={};faces=[]
    def mid(a,b):
        key=tuple(sorted((a,b)))
        if key not in edges:edges[key]=len(verts);verts.append(((v[a]+v[b])/2).tolist())
        return edges[key]
    for a,b,c in f:
        ab,bc,ca=mid(a,b),mid(b,c),mid(c,a)
        faces.extend([(a,ab,ca),(b,bc,ab),(c,ca,bc),(ab,bc,ca)])
    v=np.array(verts);v/=np.linalg.norm(v,axis=1)[:,None]
    return v,np.array(faces)


def grain(mat,scale,depth,rough):
    tr=mat.node_tree;bs=tr.nodes.get('Principled BSDF');bs.inputs['Roughness'].default_value=rough
    n=tr.nodes.new('ShaderNodeTexNoise');n.inputs['Scale'].default_value=scale;n.inputs['Detail'].default_value=3
    tr.links.new(tr.nodes.new('ShaderNodeNewGeometry').outputs['Position'],n.inputs['Vector'])
    bump=tr.nodes.new('ShaderNodeBump');bump.inputs['Strength'].default_value=.3;bump.inputs['Distance'].default_value=depth
    tr.links.new(n.outputs['Fac'],bump.inputs['Height']);tr.links.new(bump.outputs[0],bs.inputs['Normal'])

def study_detail(scene):
    # AI-generated decorative landscape; illustrative furnishing only.
    from pathlib import Path
    path=Path(os.environ['YMY_REVIEW_ASSETS'])/'landscape-generated.png'
    mat=bpy.data.materials.new('Review generated decorative landscape');mat.use_nodes=True
    bs=mat.node_tree.nodes.get('Principled BSDF');bs.inputs['Roughness'].default_value=.9
    tex=mat.node_tree.nodes.new('ShaderNodeTexImage');tex.image=bpy.data.images.load(str(path.resolve()))
    mat.node_tree.links.new(tex.outputs['Color'],bs.inputs['Base Color'])
    bpy.ops.mesh.primitive_plane_add(size=1,location=(0,2.745,2.12),rotation=(math.pi/2,0,0))
    o=bpy.context.object;o.name='Generated decorative landscape, not a historical furnishing claim';o.scale=(1.25,2.08,1);o.data.materials.append(mat)
    for m in bpy.data.materials:
        if not m.use_nodes:continue
        bs=m.node_tree.nodes.get('Principled BSDF')
        if not bs:continue
        if m.name.startswith(('Paper','Silk','Indigo')):grain(m,160,.00025,.82)
        elif m.name.startswith('Rosewood'):grain(m,21,.0007,.33);bs.inputs['Coat Weight'].default_value=.16
        elif m.name.startswith('Celadon'):
            bs.inputs['Roughness'].default_value=.22;bs.inputs['Coat Weight'].default_value=.25
    # Page edges and a small deterministic amount of book asymmetry.
    rng=np.random.default_rng(1327)
    for o in list(scene.objects):
        if o.type!='MESH' or not o.data.materials:continue
        name=o.data.materials[0].name
        if name=='Paper' and o.location.y>1.9 and abs(o.location.x)>1.2:
            o.rotation_euler.z=rng.uniform(-.022,.022)
            for z in (-.016,0,.016):
                bpy.ops.mesh.primitive_cube_add(size=1,location=(o.location.x,o.location.y-.156,o.location.z+z))
                edge=bpy.context.object;edge.name='Fine page edge';edge.scale=(.376,.0008,.00065);edge.data.materials.append(bpy.data.materials['Silk'])
        if name=='Brass' and o.dimensions.z<.05 and o.location.z>1.45 and o.location.y<.8:
            o.data.materials.clear();o.data.materials.append(bpy.data.materials['Ink'])
            o.scale.x*=.55;o.scale.y*=.55
    scene.view_settings.view_transform='AgX';scene.view_settings.look='AgX - Medium High Contrast'
    scene.view_settings.exposure=-.15
    for o in scene.objects:
        if o.type=='LIGHT' and o.data.type=='SUN':o.data.energy=1.35;o.data.angle=.10

def setup(scene,cam,shot,sun):
    if shot==91 or (shot==92 and os.getenv('YMY_REVIEW_1329')):study_detail(scene);return None
    if shot in (4,11):
        scene.view_settings.exposure=.1 if shot==4 else .18
        sun.data.color=(1,.91,.79);sun.data.angle=.12;sun.data.energy=2.7
        scene.world.node_tree.nodes['Background'].inputs[1].default_value=.65
        for m in bpy.data.materials:
            if not m.use_nodes:continue
            bs=m.node_tree.nodes.get('Principled BSDF')
            if not bs:continue
            fam=m.get('family')
            if fam=='rock':grain(m,3.4,.16,.86)
            if fam=='water':
                bs.inputs['Roughness'].default_value=.12;bs.inputs['Metallic'].default_value=0
            if fam=='ground':grain(m,.36,.025,.94)
            # Gentle distance haze on geometry, not a screen-height black subtraction.
            if shot==11:
                tr=m.node_tree;out=tr.nodes.get('Material Output')
                if not out.inputs['Surface'].links:continue
                old=out.inputs['Surface'].links[0].from_socket
                dist=tr.nodes.new('ShaderNodeCameraData');r=tr.nodes.new('ShaderNodeMapRange');r.clamp=True
                r.inputs['From Min'].default_value=600;r.inputs['From Max'].default_value=6200;r.inputs['To Max'].default_value=.65
                tr.links.new(dist.outputs['View Distance'],r.inputs['Value'])
                em=tr.nodes.new('ShaderNodeEmission');em.inputs[0].default_value=(.32,.40,.44,1);em.inputs[1].default_value=.65
                mix=tr.nodes.new('ShaderNodeMixShader');tr.links.new(r.outputs[0],mix.inputs[0]);tr.links.new(old,mix.inputs[1]);tr.links.new(em.outputs[0],mix.inputs[2]);tr.links.new(mix.outputs[0],out.inputs['Surface'])
        if shot==11:
            # Small downward reframing hides the unfinished outer terrain edge.
            rotation=cam.rotation_euler.to_quaternion() @ Quaternion((1,0,0),-.20)
            def update(f):cam.rotation_euler=rotation.to_euler()
            return update
    if shot==16:
        rotation=cam.rotation_euler.to_quaternion()
        from mathutils import Vector
        def update(f):
            t=f/209;u=t*t*(3-2*t)
            cam.location=rotation @ Vector((.15*u,.035*math.sin(t*13),-.7*u))
        return update
    return None
