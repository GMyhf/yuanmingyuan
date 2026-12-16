"""Full resolution local sculpture masters and Poly Haven surface/plant assets."""
from pathlib import Path
from functools import lru_cache
import json,bpy,numpy as np
root=Path('out/v11/assets').resolve()

@lru_cache(None)
def master(kind):
    import os
    path=Path(f'generated/animal-{kind}-l0-v4.bin')
    if kind=='deer' and os.getenv('YMY_V127'):
        path=Path(__file__).with_name('stag.bin')
    raw=path.read_bytes()
    assert raw[:4]==b'GEO1'
    end=8+int.from_bytes(raw[4:8],'big')
    meta=json.loads(raw[8:end])
    def unpack(spec,dtype):
        return np.frombuffer(raw,dtype,spec['count'],((end+3)//4)*4+spec['offset']).reshape(-1,3)
    v=unpack(meta['attrs'][0],'<f4')
    f=unpack(meta['index'],'<u4')
    assert f.max()<len(v) and np.isfinite(v).all()
    print('V11',kind,len(f),'triangles',flush=True)
    return v,f

def plants():
    with bpy.data.libraries.load(str(root/'shrub.blend')) as (src,dst):
        dst.objects=[f'shrub_02_{k}_LOD0' for k in 'abcd']
    for im in bpy.data.images:
        if 'shrub_02' in im.filepath:
            im.filepath=str(root/'textures'/Path(im.filepath).name)
            assert Path(im.filepath).is_file()
    import os
    dense=os.getenv('YMY_V11_PLANTS')
    if dense:
        for model in dst.objects:
            model.data.transform(model.rotation_euler.to_matrix().to_4x4())
            model.rotation_euler=(0,0,0)
        bpy.context.view_layer.update()
    rng=np.random.default_rng(110)
    for side in (-1,1):
        for j in range(6):
            x=side*(16.8+j%2*2.25)
            y=42+j//2*4.1
            for k in range(20 if dense else 4):
                model=dst.objects[(k+j)%4]
                a=k*(2.4 if dense else 2.094)+j
                r=.31 if k else 0
                obj=bpy.data.objects.new('Courtyard shrub',model.data)
                obj.location=(x+r*np.cos(a),y+r*np.sin(a),-7.16)
                obj.rotation_euler.z=a
                h=(1.94 if not k else 1.13)*rng.uniform(.91,1.09)
                if dense:
                    h=(2.25-.94*k/19)*rng.uniform(.92,1.07)
                obj.scale=(1.13,1.13,h/model.dimensions.z)
                bpy.context.scene.collection.objects.link(obj)
    print('V11 shrubs',240 if dense else 48,flush=True)

def stone():
    for mat in bpy.data.materials:
        if not mat.name.startswith(('Relief','Pale carving')):continue
        rock=mat.name=='Relief wet rock'
        tree=mat.node_tree
        node=tree.nodes.new
        link=tree.links.new
        bs=tree.nodes.get('Principled BSDF')
        if not bs:continue
        vec=node('ShaderNodeVectorMath')
        vec.operation='SCALE'
        vec.inputs['Scale'].default_value=1/(2.7 if rock else 2.0)
        link(node('ShaderNodeNewGeometry').outputs['Position'],vec.inputs[0])
        def tex(key):
            n=node('ShaderNodeTexImage')
            n.image=bpy.data.images.load(str(root/(('' if rock else 'marble_')+key+'.jpg')),check_existing=True)
            if key!='Diffuse':n.image.colorspace_settings.name='Non-Color'
            n.projection='BOX'
            n.projection_blend=.32
            link(vec.outputs[0],n.inputs[0])
            return n.outputs[0]
        for key,socket,weight in [('Diffuse','Base Color',.53 if rock else .29),('Rough','Roughness',.17 if rock else .48)]:
            mix=node('ShaderNodeMixRGB')
            inp=bs.inputs[socket]
            mix.inputs[0].default_value=weight
            if inp.links:link(inp.links[0].from_socket,mix.inputs[1])
            else:mix.inputs[1].default_value=(inp.default_value,)*3+(1,) if socket=='Roughness' else inp.default_value
            link(tex(key),mix.inputs[2])
            link(mix.outputs[0],inp)
        bump=node('ShaderNodeBump')
        bump.inputs['Distance'].default_value=.044 if rock else .005
        bump.inputs['Strength'].default_value=.64 if rock else .37
        link(tex('Displacement'),bump.inputs['Height'])
        normal=bs.inputs['Normal']
        if normal.links:link(normal.links[0].from_socket,bump.inputs['Normal'])
        link(bump.outputs[0],normal)
