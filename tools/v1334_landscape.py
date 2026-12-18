"""Shot 11 material recovery and bounded understory. No camera/terrain displacement."""
from pathlib import Path
import os,json,hashlib,math
import bpy,numpy as np
from mathutils import Vector
ROOT=Path('out/v1334/assets')

def roof_tint(name):
    # Legacy export omitted shader aux.z (edge selection); recover the named FIELD.
    colors=json.loads((ROOT/'roof-colors.json').read_text())
    return colors[name.split('-')[1]]['c']

def setup(scene,cam,shot):
    if shot!=11:return
    masks=json.loads((ROOT/'terrain-mask.json').read_text());origin=np.array(json.loads(Path('out/cycles/11.json').read_text())['camera'][12:15])
    image=bpy.data.images.load(str(ROOT/'terrain-mask.png'),check_existing=True);image.colorspace_settings.name='Non-Color';image.alpha_mode='CHANNEL_PACKED'
    ground_count=0
    for mat in bpy.data.materials:
        family=mat.get('family');tr=mat.node_tree
        if not tr or family not in ('ground','roof-matte','roof-glazed'):continue
        bs=tr.nodes.get('Principled BSDF')
        if not bs:continue
        def node(n):return tr.nodes.new('ShaderNode'+n)
        def link(a,b):tr.links.new(a,b)
        geo=node('NewGeometry');pos=geo.outputs['Position']
        def noise(scale,detail=3):
            n=node('TexNoise');n.inputs['Scale'].default_value=scale;n.inputs['Detail'].default_value=detail;n.inputs['Roughness'].default_value=.65;link(pos,n.inputs['Vector']);return n.outputs['Fac']
        def ramp(value,stops):
            n=node('ValToRGB');r=n.color_ramp
            for i,(p,c) in enumerate(stops):
                e=r.elements[i] if i<2 else r.elements.new(p);e.position=p;e.color=(*c,1)
            link(value,n.inputs[0]);return n.outputs[0]
        def mix(f,a,b,mode='MIX'):
            n=node('MixRGB');n.blend_type=mode
            for val,sock in [(f,n.inputs[0]),(a,n.inputs[1]),(b,n.inputs[2])]:
                if hasattr(val,'is_output'):link(val,sock)
                else:sock.default_value=val
            return n.outputs[0]
        def remap(v,a,b,c,d):
            n=node('MapRange');n.clamp=True
            for k,val in [('From Min',a),('From Max',b),('To Min',c),('To Max',d)]:n.inputs[k].default_value=val
            link(v,n.inputs['Value']);return n.outputs[0]
        for l in list(bs.inputs['Normal'].links):tr.links.remove(l)
        if family.startswith('roof-'):
            attr=node('Attribute');attr.attribute_name='Tint'
            low=ramp(noise(.16),[(.15,(.70,.73,.75)),(.85,(1.05,1.03,1.0))])
            link(mix(1.,attr.outputs['Color'],low,'MULTIPLY'),bs.inputs['Base Color'])
            bs.inputs['Roughness'].default_value=.84 if family=='roof-matte' else .48
            bs.inputs['Specular IOR Level'].default_value=.22 if family=='roof-matte' else .30
            continue
        ground_count+=1
        scale=node('VectorMath');scale.operation='MULTIPLY';scale.inputs[1].default_value=(1/3040,1/1940,0);link(pos,scale.inputs[0])
        off=node('VectorMath');off.operation='ADD';off.inputs[1].default_value=((origin[0]+800)/3040,(1120-origin[2])/1940,0);link(scale.outputs[0],off.inputs[0])
        tex=node('TexImage');tex.image=image;tex.interpolation='Linear';tex.extension='EXTEND';link(off.outputs[0],tex.inputs['Vector'])
        separate=node('SeparateColor');link(tex.outputs['Color'],separate.inputs[0])
        grass=ramp(noise(.009),[(.18,(.033,.060,.022)),(.82,(.090,.108,.044)),(.50,(.052,.081,.027))])
        patch=ramp(noise(.060),[(.24,(.65,.73,.62)),(.77,(1.16,1.15,.96))])
        grass=mix(.7,grass,patch,'MULTIPLY')
        grain=ramp(noise(.32,2),[(.2,(.72,.77,.67)),(.8,(1.12,1.10,.98))])
        grass=mix(.35,grass,grain,'MULTIPLY')
        # Mask source has variable-width natural shores and separately mapped paths/pads.
        shore=remap(separate.outputs['Red'],16/64,23/64,.88,0)
        soil=ramp(noise(.14),[(.2,(.030,.029,.016)),(.8,(.090,.079,.040))])
        grass=mix(shore,grass,soil)
        trail=remap(separate.outputs['Blue'],.03,.20,.72,0)
        grass=mix(trail,grass,(.105,.091,.059,1))
        # Retain mineral color on engineered revetments rather than a green cliff.
        normal=node('SeparateXYZ');link(geo.outputs['Normal'],normal.inputs[0])
        slope=remap(normal.outputs['Z'],.65,.94,1,0)
        mul=node('Math');mul.operation='MULTIPLY';link(slope,mul.inputs[0]);link(separate.outputs['Green'],mul.inputs[1])
        stone=ramp(noise(.7),[(.2,(.105,.109,.088)),(.8,(.24,.24,.20))])
        grass=mix(mul.outputs[0],grass,stone)
        link(grass,bs.inputs['Base Color']);bs.inputs['Roughness'].default_value=.95;bs.inputs['Specular IOR Level'].default_value=.18
        bump=node('Bump');bump.inputs['Distance'].default_value=.045;bump.inputs['Strength'].default_value=.22;link(noise(.35,2),bump.inputs['Height']);link(bump.outputs[0],bs.inputs['Normal'])
    for o in scene.objects:
        if o.type=='MESH' and any(m and m.get('family')=='ground' for m in o.data.materials):o.data.polygons.foreach_set('use_smooth',np.ones(len(o.data.polygons),dtype=bool))
    # Only ground hits are accepted: do not scatter across paving, structures or water.
    scene.view_layers[0].update();deps=bpy.context.evaluated_depsgraph_get();models=[bpy.data.objects.get('shrub_a'),bpy.data.objects.get('shrub_b')];assert all(models)
    candidates=json.loads((ROOT/'understory.json').read_text())['candidates'];accepted=[];rejected=0
    for i,(x,h,z,size,angle) in enumerate(candidates):
        local=Vector((x-origin[0],origin[2]-z,h-origin[1]));hit,pt,n,face,obj,_=scene.ray_cast(deps,local+Vector((0,0,.8)),Vector((0,0,-1)),distance=2.)
        if not hit or n.z<.72 or abs(pt.z-local.z)>.5 or not obj.data.materials or not any(m and m.get('family')=='ground' for m in obj.data.materials):rejected+=1;continue
        accepted.append((i,pt.copy(),size,angle))
    bounds=[(min(v.co.z for v in src.data.vertices),max(v.co.z for v in src.data.vertices)) for src in models]
    # Ray checks finish before adding any instances, keeping placement independent of ordering.
    for i,pt,size,angle in accepted:
        src=models[i%2];o=bpy.data.objects.new('V1334 understory',src.data);scene.collection.objects.link(o)
        lo,hi=bounds[i%2];s=size/max(hi-lo,.01)
        o.scale=(s*1.35,s*1.1,s);o.location=pt-Vector((0,0,lo*s));o.rotation_euler.z=angle
    audit={'shot':11,'ground_materials':ground_count,'understory_candidates':len(candidates),'accepted':len(accepted),'rejected_non_ground':rejected,'positions_sha256':hashlib.sha256(np.array([[*p,s,a] for _,p,s,a in accepted],dtype='<f4').tobytes()).hexdigest(),'terrain_displacement':False,'camera_modified':False,'roof_boundary':'Field color restored from source names; missing aux edge masks are not reconstructed in this review.'}
    folder=Path(os.environ['YMY_V83']);(folder/f'scene-audit-{os.getpid()}.json').write_text(json.dumps(audit,indent=2));print('V1334_SCENE',json.dumps(audit),flush=True)

def frame_audit(scene,cam,f):
    bpy.context.view_layer.update()
    root=Path(os.environ['YMY_V83'])/str(scene.render.resolution_x)/'11';root.mkdir(parents=True,exist_ok=True)
    (root/f'{f:04}.v1334.json').write_text(json.dumps({'frame':f,'matrix_world':[list(r) for r in cam.matrix_world],'location':list(cam.location),'rotation':list(cam.rotation_euler),'lens':cam.data.lens}))
