"""Replace complete vegetation proxies, not extra leaves over old solids."""
from pathlib import Path
import os,math,json
import bpy,numpy as np
sites={};lawns=[];paving=[]

def register(p,name,root,shot,faces=None):
    if shot==13 and ('brick-paving' in name or 'brick-path' in name):
        tri=p[faces];normal=np.cross(tri[:,1]-tri[:,0],tri[:,2]-tri[:,0]);flat=np.abs(normal[:,1])>.9*np.linalg.norm(normal,axis=1)
        paving.extend(tri[flat])
    if name=='xyLawn' and shot==8:
        lawns.append((p.copy(),faces.copy()));return False
    if shot not in (8,13,11) or not name.startswith(('bark','foliage')):return False
    d=float(np.linalg.norm(root))
    if shot!=11 and d>(150 if shot==8 else 100):return False
    key=tuple(np.round(root,3))
    if key not in sites:sites[key]=[p.min(0),p.max(0),name,d]
    else:
        sites[key][0]=np.minimum(sites[key][0],p.min(0));sites[key][1]=np.maximum(sites[key][1],p.max(0))
    return True

def _haze(mat):
    if mat.get('v1331_haze'):return
    tr=mat.node_tree;out=tr.nodes.get('Material Output')
    if not out or not out.inputs['Surface'].links:return
    old=out.inputs['Surface'].links[0].from_socket
    dist=tr.nodes.new('ShaderNodeCameraData');r=tr.nodes.new('ShaderNodeMapRange');r.clamp=True
    r.inputs['From Min'].default_value=800;r.inputs['From Max'].default_value=5500;r.inputs['To Max'].default_value=.65
    tr.links.new(dist.outputs['View Distance'],r.inputs['Value'])
    em=tr.nodes.new('ShaderNodeEmission');em.inputs[0].default_value=(.32,.40,.44,1);em.inputs[1].default_value=.65
    mix=tr.nodes.new('ShaderNodeMixShader');alpha=tr.nodes.get('Principled BSDF')
    factor=r.outputs[0]
    if alpha and alpha.inputs['Alpha'].links:
        mul=tr.nodes.new('ShaderNodeMath');mul.operation='MULTIPLY';tr.links.new(factor,mul.inputs[0]);tr.links.new(alpha.inputs['Alpha'].links[0].from_socket,mul.inputs[1]);factor=mul.outputs[0]
    tr.links.new(factor,mix.inputs[0]);tr.links.new(old,mix.inputs[1]);tr.links.new(em.outputs[0],mix.inputs[2]);tr.links.new(mix.outputs[0],out.inputs['Surface']);mat['v1331_haze']=True

def build(scene,shot):
    if not sites and not lawns:return
    root=Path(os.environ['YMY_V1331_ASSETS'])
    info={x['name']:x for x in json.loads((root/'vegetation.json').read_text())}
    with bpy.data.libraries.load(str(root/'vegetation.blend'),link=False) as (_,dst):dst.objects=list(info)
    models={name:o for name,o in zip(info,dst.objects)}
    if shot==13:
        import bmesh
        for key,src in models.items():
            if not key.startswith('conifer_'):continue
            # Remove photographed soil outside the trunk, leaving the actual trunk.
            src.data=src.data.copy();bm=bmesh.new();bm.from_mesh(src.data)
            discard=[f for f in bm.faces if all(v.co.z<.55 and (v.co.x*v.co.x+v.co.y*v.co.y)**.5>.27 for v in f.verts)]
            bmesh.ops.delete(bm,geom=discard,context='FACES');bm.to_mesh(src.data);bm.free()
            print('V1331_REMOVE_SOIL',key,len(discard),flush=True)
    rng=np.random.default_rng(13310);counts={}
    for pos,(mn,mx,name,d) in sites.items():
        species=name.split('-')[1] if '-' in name else name
        conifer=species in ('pine','bai')
        shrub=species in ('shrub','thicket','bamboo')
        if shrub:key='shrub_'+rng.choice(['a','b'])
        elif conifer:key='conifer_'+('high' if d<150 else 'far')+'_'+rng.choice(['a','b','c'])
        else:key='broad_high' if d<180 else 'broad_mid' if d<1000 else 'broad_far'
        src=models[key];lo=np.array(info[key]['min']);span=np.array(info[key]['max'])-lo
        height=float(np.clip(mx[1]-pos[1],.35,28));scale=height/span[2]
        width=float(max(mx[0]-mn[0],mx[2]-mn[2]));breadth=float(np.clip(width/(max(span[:2])*scale),.65,1.8))
        if shrub:breadth=min(breadth,1.4)
        o=bpy.data.objects.new('V1331 '+key,src.data);scene.collection.objects.link(o)
        o.scale=(scale*breadth*rng.uniform(.9,1.08),scale*breadth*rng.uniform(.9,1.08),scale)
        o.location=(pos[0],-pos[2],pos[1]-lo[2]*scale-(.15*scale if shot==13 and conifer else 0));o.rotation_euler.z=rng.uniform(0,math.tau)
        if shot==13 and conifer and paving:
            tri=np.asarray(paving);a=tri[:,0][:,[0,2]];b=tri[:,1][:,[0,2]];c=tri[:,2][:,[0,2]];point=np.array(pos)[[0,2]]
            def cross(u,v):return u[:,0]*v[:,1]-u[:,1]*v[:,0]
            den=cross(b-a,c-a);ok=np.abs(den)>1e-7;u=np.zeros(len(den));v=u.copy();u[ok]=cross(point-a,c-a)[ok]/den[ok];v[ok]=cross(b-a,point-a)[ok]/den[ok]
            hit=ok&(u>=0)&(v>=0)&(u+v<=1)&(np.abs(tri[:,:,1].mean(1)-pos[1])<.7)
            if hit.any():
                from v1328_scene import box,material
                h=float(tri[hit,:,1].mean());half=max(.65,.67*scale*breadth)
                soil=material('V1331 planted soil',(.043,.031,.018),.97);stone=material('V1331 tree bed curb',(.23,.225,.19),.9)
                box('V1331 bounded tree soil',(pos[0],-pos[2],h+.024),(2*half,2*half,.045),soil)
                for side in (-1,1):
                    box('V1331 tree bed stone edge',(pos[0]+side*(half+.045),-pos[2],h+.045),(.09,2*half+.18,.09),stone,.012)
                    box('V1331 tree bed stone edge',(pos[0],-pos[2]+side*(half+.045),h+.045),(2*half,.09,.09),stone,.012)
                print('V1331_TREE_BED',pos,half,h,flush=True)
        counts[key]=counts.get(key,0)+1
    # Restrict grass to the actual lawn polygons; no blanket scattering on roads.
    grass_count=0
    for points,faces in lawns:
        tris=points[faces];centers=tris.mean(1);area=np.linalg.norm(np.cross(tris[:,1]-tris[:,0],tris[:,2]-tris[:,0]),axis=1)/2
        eligible=np.linalg.norm(centers,axis=1)<130
        tris=tris[eligible];area=area[eligible]
        if not len(tris) or area.sum()==0:continue
        n=min(3000,int(area.sum()*1.6));ids=rng.choice(len(tris),n,p=area/area.sum());w=rng.dirichlet([1,1,1],n)
        positions=(tris[ids]*w[:,:,None]).sum(1)
        for pos in positions:
            key='grass_'+rng.choice(['a','b']);src=models[key];lo=np.array(info[key]['min']);span=np.array(info[key]['max'])-lo
            scale=rng.uniform(.07,.14)/span[2]
            o=bpy.data.objects.new('V1331 lawn tuft',src.data);scene.collection.objects.link(o);o.scale=(scale*rng.uniform(.9,1.4),scale*rng.uniform(.9,1.4),scale)
            o.location=(pos[0],-pos[2],pos[1]-lo[2]*scale+.002);o.rotation_euler.z=rng.uniform(0,math.tau);grass_count+=1
    for src in models.values():
        for mat in src.data.materials:
            if not mat or not mat.use_nodes:continue
            bs=mat.node_tree.nodes.get('Principled BSDF')
            if bs:
                bs.inputs['Roughness'].default_value=max(.72,bs.inputs['Roughness'].default_value)
                bs.inputs['Specular IOR Level'].default_value=.25
            if shot==11:_haze(mat)
    print('V1331_VEGETATION',shot,json.dumps(counts),'grass',grass_count,flush=True)
    return counts

def ground(scene,shot=None):
    root=Path(os.environ['YMY_V1331_ASSETS'])
    for mat in bpy.data.materials:
        if not mat.use_nodes or mat.get('family') not in ('ground','bark_detail'):continue
        tr=mat.node_tree;bs=tr.nodes.get('Principled BSDF')
        if not bs:continue
        bark=mat.get('family')=='bark_detail'
        if shot==11 and not bark:
            geo=tr.nodes.new('ShaderNodeNewGeometry');noise=tr.nodes.new('ShaderNodeTexNoise');noise.inputs['Scale'].default_value=.008;noise.inputs['Detail'].default_value=3;noise.inputs['Roughness'].default_value=.68
            tr.links.new(geo.outputs['Position'],noise.inputs['Vector'])
            ramp=tr.nodes.new('ShaderNodeValToRGB');ramp.color_ramp.elements[0].position=.18;ramp.color_ramp.elements[0].color=(.045,.067,.025,1);ramp.color_ramp.elements[1].position=.83;ramp.color_ramp.elements[1].color=(.21,.23,.095,1)
            mid=ramp.color_ramp.elements.new(.53);mid.color=(.11,.145,.047,1)
            tr.links.new(noise.outputs['Fac'],ramp.inputs[0])
            water_level=-json.loads(Path('out/cycles/11.json').read_text())['camera'][13]
            separate=tr.nodes.new('ShaderNodeSeparateXYZ');tr.links.new(geo.outputs['Position'],separate.inputs[0])
            wet=tr.nodes.new('ShaderNodeMapRange');wet.clamp=True;wet.inputs['From Min'].default_value=water_level+.02;wet.inputs['From Max'].default_value=water_level+.45;wet.inputs['To Min'].default_value=.55;wet.inputs['To Max'].default_value=0;tr.links.new(separate.outputs['Z'],wet.inputs['Value'])
            mix=tr.nodes.new('ShaderNodeMixRGB');mix.blend_type='MULTIPLY';tr.links.new(wet.outputs[0],mix.inputs[0]);tr.links.new(ramp.outputs[0],mix.inputs[1]);mix.inputs[2].default_value=(.42,.49,.35,1);tr.links.new(mix.outputs[0],bs.inputs['Base Color']);bs.inputs['Roughness'].default_value=.94
            # Remove fine ground bump that reads as repeated miniature terrain.
            for link in list(bs.inputs['Normal'].links):tr.links.remove(link)
            continue
        tex=tr.nodes.new('ShaderNodeTexImage');tex.image=bpy.data.images.load(str(root/('bark-diffuse.jpg' if bark else 'ground-diffuse.jpg')),check_existing=True);tex.projection='BOX';tex.projection_blend=.25
        geom=tr.nodes.new('ShaderNodeNewGeometry');vec=tr.nodes.new('ShaderNodeVectorMath');vec.operation='MULTIPLY';vec.inputs[1].default_value=(1.3,1.3,.35) if bark else (.25,.25,.25)
        tr.links.new(geom.outputs['Position'],vec.inputs[0]);tr.links.new(vec.outputs[0],tex.inputs[0])
        if bark:tr.links.new(tex.outputs['Color'],bs.inputs['Base Color'])
        else:
            old=bs.inputs['Base Color'].links[0].from_socket if bs.inputs['Base Color'].links else None
            bw=tr.nodes.new('ShaderNodeRGBToBW');tr.links.new(tex.outputs[0],bw.inputs[0]);r=tr.nodes.new('ShaderNodeMapRange');r.inputs['To Min'].default_value=.58;r.inputs['To Max'].default_value=1.35;tr.links.new(bw.outputs[0],r.inputs[0])
            mix=tr.nodes.new('ShaderNodeMixRGB');mix.blend_type='MULTIPLY';mix.inputs[0].default_value=.65
            if old:tr.links.new(old,mix.inputs[1])
            else:mix.inputs[1].default_value=bs.inputs['Base Color'].default_value
            tr.links.new(r.outputs[0],mix.inputs[2]);tr.links.new(mix.outputs[0],bs.inputs['Base Color'])
        bs.inputs['Roughness'].default_value=.9 if not bark else .82
        bump=tr.nodes.new('ShaderNodeBump');bump.inputs['Strength'].default_value=.38;bump.inputs['Distance'].default_value=.012 if not bark else .024
        tr.links.new(tex.outputs[0],bump.inputs['Height']);tr.links.new(bump.outputs[0],bs.inputs['Normal'])
