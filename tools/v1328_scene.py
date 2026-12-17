"""Second visual review: existing CC0 tree asset and rebuilt study furnishings."""
import os,math,json
from pathlib import Path
import bpy,numpy as np
from mathutils import Vector
sites={}
def register_tree(p,name,root):
    if not any(s in name for s in ('huai','elm','willow','ginkgo','wutong','peach','baipi')):return False
    d=float(np.linalg.norm(root[[0,2]]))
    if d>2200:return False
    t=np.clip((d-1000)/1200,0,1)
    keep=1-t*t*(3-2*t)
    seed=int(abs(root @ np.array([391.,719.,113.]))*100)%2**32
    if ((seed*1664525+1013904223)&0xffffffff)/2**32>=keep:return False
    key=tuple(np.round(root,3))
    if key not in sites:sites[key]=[p.min(0),p.max(0),name]
    else:
        sites[key][0]=np.minimum(sites[key][0],p.min(0));sites[key][1]=np.maximum(sites[key][1],p.max(0))
    return True

def trees(scene):
    path=Path(os.environ['YMY_REVIEW_NEW_ASSETS'])/'tree-review.blend'
    with bpy.data.libraries.load(str(path),link=False) as (_,dst):dst.objects=['Review broadleaf tree']
    model=dst.objects[0];mesh=model.data
    verts=np.empty((len(mesh.vertices),3));mesh.vertices.foreach_get('co',verts.ravel())
    lo=verts.min(0);span=np.ptp(verts,axis=0)
    rng=np.random.default_rng(1328)
    # Shared mesh, packed textures, unique transforms: no copying dense geometry.
    for root,(mn,mx,name) in sites.items():
        height=float(np.clip(mx[1]-root[1],2.4,26))
        o=bpy.data.objects.new('Review detailed broadleaf',mesh);scene.collection.objects.link(o)
        scale=height/span[2];width=float(max(mx[0]-mn[0],mx[2]-mn[2]))
        breadth=np.clip(width/(max(span[:2])*scale),.72,1.3)
        o.scale=(scale*breadth*rng.uniform(.87,1.06),scale*breadth*rng.uniform(.86,1.06),scale)
        o.location=(root[0],-root[2],root[1]-lo[2]*scale)
        o.rotation_euler.z=rng.uniform(0,math.tau)
    # Subtle leaf hue variation follows instances, not frame-dependent noise.
    for mat in mesh.materials:
        if not mat or not mat.use_nodes:continue
        bs=mat.node_tree.nodes.get('Principled BSDF')
        if not bs:continue
        if 'leaves' in mat.name:
            tr=mat.node_tree;base=bs.inputs['Base Color']
            if base.links:
                old=base.links[0].from_socket;n=tr.nodes.new('ShaderNodeObjectInfo');r=tr.nodes.new('ShaderNodeValToRGB')
                r.color_ramp.elements[0].color=(.60,.77,.56,1);r.color_ramp.elements[1].color=(1.03,1,.75,1)
                mix=tr.nodes.new('ShaderNodeMixRGB');mix.blend_type='MULTIPLY';mix.inputs[0].default_value=.38
                tr.links.new(n.outputs['Random'],r.inputs[0]);tr.links.new(old,mix.inputs[1]);tr.links.new(r.outputs[0],mix.inputs[2]);tr.links.new(mix.outputs[0],base)
            bs.inputs['Roughness'].default_value=.75
    print('REVIEW_DETAILED_TREES',len(sites),'shared polygons',len(mesh.polygons),flush=True)
    return len(sites)

def material(name,color,rough=.6):
    m=bpy.data.materials.new(name);m.use_nodes=True;bs=m.node_tree.nodes.get('Principled BSDF')
    bs.inputs['Base Color'].default_value=(*color,1);bs.inputs['Roughness'].default_value=rough
    return m

def box(name,loc,size,mat,bevel=0):
    # Direct datablocks avoid thousands of context/depsgraph operator updates.
    unit=np.array([[-1,-1,-1],[-1,-1,1],[-1,1,-1],[-1,1,1],[1,-1,-1],[1,-1,1],[1,1,-1],[1,1,1]],float)*.5
    mesh=bpy.data.meshes.new(name);mesh.from_pydata((unit*np.array(size)).tolist(),[],[(0,4,6,2),(1,3,7,5),(0,1,5,4),(2,6,7,3),(0,2,3,1),(4,5,7,6)])
    o=bpy.data.objects.new(name,mesh);bpy.context.collection.objects.link(o);o.location=loc;mesh.materials.append(mat)
    if bevel:
        b=o.modifiers.new('Soft handmade edge','BEVEL');b.width=bevel;b.segments=2
    return o

def curve(name,points,r,mat):
    data=bpy.data.curves.new(name,'CURVE');data.dimensions='3D';data.bevel_depth=r;data.bevel_resolution=1
    spl=data.splines.new('POLY');spl.points.add(len(points)-1)
    spl.points.foreach_set('co',np.column_stack((points,np.ones(len(points)))).ravel())
    o=bpy.data.objects.new(name,data);bpy.context.collection.objects.link(o);data.materials.append(mat);return o

def books(scene):
    # Remove the old repeated stacks and their added page lines, retaining shelves.
    for o in list(scene.objects):
        if o.name.startswith('Fine page edge'):
            bpy.data.objects.remove(o,do_unlink=True);continue
        if o.type!='MESH' or not o.data.materials:continue
        if abs(o.location.x)>1.2 and 1.95<o.location.y<2.4 and max(o.dimensions)<.6:
            bpy.data.objects.remove(o,do_unlink=True)
    paper=[material('Review aged pages '+str(i),c,.86) for i,c in enumerate(((.56,.47,.32),(.64,.55,.40),(.72,.64,.48),(.61,.52,.37)))]
    cloth=[material('Review cloth '+str(i),c,.77) for i,c in enumerate(((.022,.047,.065),(.055,.073,.073),(.11,.079,.047),(.145,.054,.032),(.16,.14,.09)))]
    thread=material('Review linen binding',(.46,.36,.22),.9)
    rng=np.random.default_rng(13280);count=0
    for side in (-1,1):
        for level in range(5):
            for stack in range(3):
                if (side,level,stack) in [(-1,3,1),(1,1,2)]:continue
                x=side*2.14+(stack-1)*.435;z=.24+level*.54+.03
                for j in range(int(rng.integers(3,6))):
                    w=rng.uniform(.30,.385);d=rng.uniform(.25,.32);h=rng.uniform(.033,.056)
                    cx=x+rng.uniform(-.025,.025);cy=2.16+rng.uniform(-.015,.025)
                    mat=cloth[int(rng.integers(len(cloth)))];pg=paper[int(rng.integers(len(paper)))]
                    group=[];centerz=z+h/2
                    group.append(box('Review hand-bound pages',(cx,cy,centerz),(w,d,h),pg,.001))
                    for dz in (-h/2-.002,h/2+.002):group.append(box('Review cloth cover',(cx,cy,centerz+dz),(w+.009,d+.009,.003),mat,.001))
                    for edgez in np.linspace(-h*.36,h*.36,4):
                        group.append(box('Review page grain',(cx,cy-d/2-.0008,centerz+edgez),(w-.007,.0008,.0006),thread))
                    # Four-hole stitching near one bound edge, fine rather than broad straps.
                    for by in np.linspace(-d*.34,d*.34,4):
                        pts=np.array([[cx-w*.40,cy+by,centerz+h/2+.003],[cx-w/2-.002,cy+by,centerz+h/2],[cx-w/2-.003,cy+by,centerz-h/2],[cx-w*.40,cy+by,centerz-h/2-.003]])
                        group.append(curve('Review sewn binding',pts,.00085,thread))
                    if j==0 or rng.random()<.5:
                        group.append(box('Review blank title slip',(cx+w*.25,cy,centerz+h/2+.004),(w*.11,d*.60,.0006),paper[-1]))
                    # Keep stack placement coherent while varying each book's angle.
                    angle=rng.uniform(-.025,.025)
                    for o in group:
                        dx,dy=o.location.x-cx,o.location.y-cy
                        if o.type=='MESH':
                            o.location.x=cx+dx*math.cos(angle)-dy*math.sin(angle);o.location.y=cy+dx*math.sin(angle)+dy*math.cos(angle);o.rotation_euler.z=angle
                    z+=h+.006;count+=1
    print('REVIEW_BOOKS',count,flush=True)

def brushes(scene):
    # Replace cylindrical metallic ends with tapered dark brush hair.
    for o in list(scene.objects):
        if o.type=='MESH' and o.data.materials and o.data.materials[0].name in ('Rosewood','Brass','Ink') and .7<o.location.x<1.2 and .40<o.location.y<.57 and o.location.z>1.25:
            bpy.data.objects.remove(o,do_unlink=True)
    bamboo=material('Review bamboo brush handles',(.18,.10,.036),.48)
    hair=material('Review brush hair',(.027,.018,.011),.82)
    rng=np.random.default_rng(13281)
    for i in range(7):
        a=(i-3)*.075;bottom=Vector((.97+rng.uniform(-.035,.035),.49+rng.uniform(-.035,.035),1.10))
        tip=bottom+Vector((math.sin(a)*.52,rng.uniform(-.05,.05),.49+rng.uniform(-.035,.045)))
        v=tip-bottom
        bpy.ops.mesh.primitive_cone_add(vertices=16,radius1=.006,radius2=.0048,depth=v.length,location=(tip+bottom)/2)
        o=bpy.context.object;o.name='Review tapered bamboo shaft';o.rotation_euler=v.to_track_quat('Z','Y').to_euler();o.data.materials.append(bamboo)
        axis=v.normalized();p=tip+axis*.023
        bpy.ops.mesh.primitive_cone_add(vertices=20,radius1=.008,radius2=.0005,depth=.046,location=p)
        o=bpy.context.object;o.name='Review tapered brush hair';o.rotation_euler=v.to_track_quat('Z','Y').to_euler();o.data.materials.append(hair)
        for poly in o.data.polygons:poly.use_smooth=True
    bpy.ops.mesh.primitive_torus_add(major_radius=.108,minor_radius=.005,major_segments=48,minor_segments=8,location=(.97,.49,1.216))
    bpy.context.object.name='Review celadon holder rim';bpy.context.object.data.materials.append(bpy.data.materials['Celadon'])

def surfaces(scene):
    r=Path(os.environ['YMY_REVIEW_NEW_ASSETS'])
    wood=bpy.data.materials['Rosewood'];tr=wood.node_tree;bs=tr.nodes.get('Principled BSDF')
    tex=tr.nodes.new('ShaderNodeTexImage');tex.image=bpy.data.images.load(str(r/'wood-diffuse.jpg'));tex.projection='BOX';tex.projection_blend=.25
    geom=tr.nodes.new('ShaderNodeNewGeometry');vec=tr.nodes.new('ShaderNodeVectorMath');vec.operation='MULTIPLY';vec.inputs[1].default_value=(.8,3.0,1.0)
    tr.links.new(geom.outputs['Position'],vec.inputs[0]);tr.links.new(vec.outputs[0],tex.inputs[0])
    mix=tr.nodes.new('ShaderNodeMixRGB');mix.blend_type='MULTIPLY';mix.inputs[0].default_value=.52;mix.inputs[1].default_value=(.25,.115,.05,1)
    tr.links.new(tex.outputs[0],mix.inputs[2]);tr.links.new(mix.outputs[0],bs.inputs['Base Color']);bs.inputs['Roughness'].default_value=.4;bs.inputs['Coat Weight'].default_value=.08
    wall=bpy.data.materials['Plaster'].node_tree.nodes.get('Principled BSDF');wall.inputs['Base Color'].default_value=(.57,.51,.40,1);wall.inputs['Roughness'].default_value=.94
    for o in scene.objects:
        if o.type!='LIGHT':continue
        if o.data.type=='AREA':
            o.data.energy=340 if o.location.x<0 else 48;o.data.color=(1,.94,.85);o.data.size=2.4 if o.location.x<0 else 2
        if o.data.type=='SUN':o.data.energy=1.1;o.data.angle=.12;o.data.color=(1,.9,.76)
    for o in scene.objects:
        if o.type=='MESH' and o.data.materials and o.data.materials[0].name.startswith('Celadon'):
            for poly in o.data.polygons:poly.use_smooth=len(poly.vertices)==4
    scene.view_settings.exposure=.05

def refine(scene,cam,shot,sun):
    if shot==11:
        n=trees(scene)
        for mat in bpy.data.materials:
            if mat.get('family')!='water' or not mat.use_nodes:continue
            tr=mat.node_tree;bs=tr.nodes.get('Principled BSDF')
            base=bs.inputs['Base Color']
            for link in list(base.links):tr.links.remove(link)
            base.default_value=(.022,.055,.050,1)
            bs.inputs['Roughness'].default_value=.075
            noise=tr.nodes.new('ShaderNodeTexNoise');noise.noise_dimensions='4D';noise.inputs['Scale'].default_value=.15;noise.inputs['Detail'].default_value=3
            noise.inputs['W'].driver_add('default_value').driver.expression='frame/300'
            tr.links.new(tr.nodes.new('ShaderNodeNewGeometry').outputs['Position'],noise.inputs['Vector'])
            bump=tr.nodes.new('ShaderNodeBump');bump.inputs['Distance'].default_value=.18;bump.inputs['Strength'].default_value=.4
            if bs.inputs['Normal'].links:tr.links.new(bs.inputs['Normal'].links[0].from_socket,bump.inputs['Normal'])
            tr.links.new(noise.outputs['Fac'],bump.inputs['Height']);tr.links.new(bump.outputs[0],bs.inputs['Normal'])
        print('REVIEW1328_AERIAL',n,flush=True)
    if shot==91 or (shot==92 and os.getenv('YMY_REVIEW_1329')):
        books(scene);brushes(scene);surfaces(scene)
        print('REVIEW1328_STUDY_DONE',flush=True)
