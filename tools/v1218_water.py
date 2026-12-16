"""Replace only the portrait hound's water with the local, uncropped FLIP mesh."""
from pathlib import Path
import os,json
import bpy,numpy as np
from v105_fluid import mesh
from v1216_hounds import sphere_template,water_material

def setup(anchors,mouths):
    from v1217_water import setup as procedural
    root=Path(os.environ.get('YMY_FLOW_ROOT','out/v1218'))
    meta=json.loads((root/'simulation.json').read_text())
    hero=meta['hound_index'];origin=np.array(meta['origin']);basis=np.array(meta['sim_basis'])
    assert np.linalg.norm(np.asarray(mouths[hero])-origin-np.array(meta['tip']))<1e-5
    others=procedural(anchors,mouths,skip=hero)
    water,air=water_material();water.name='Hound local FLIP water'
    tree=water.node_tree
    bs=tree.nodes['Principled BSDF'];bs.inputs['Roughness'].default_value=.075
    for node in tree.nodes:
        if node.type=='BUMP':
            node.inputs['Distance'].default_value=.00025;node.inputs['Strength'].default_value=.10
    unit,tri=sphere_template();objects=[]
    def put(name,v,faces,mat,weight):
        ob=mesh(name,v,faces,mat);objects.append(ob)
        attr=ob.data.attributes.new('Entrained air','FLOAT','POINT')
        attr.data.foreach_set('value',np.full(len(v),weight,'f'))
    def update(frame):
        others(frame)
        for ob in objects:
            data=ob.data;bpy.data.objects.remove(ob,do_unlink=True);bpy.data.meshes.remove(data)
        objects.clear()
        cache=frame-275
        with np.load(root/'geo'/f'{cache:04}.npz') as g:
            v=g['v'];faces=g['tri']
            assert np.isfinite(v).all() and len(v)>100
            put('Hound solved liquid',v@basis+origin,faces,water,.09)
            counts={}
            for name in ('SPRAY','BUBBLE'):
                p=g[name] if name in g else np.empty((0,3))
                counts[name]=len(p)
                if not len(p):continue
                # Secondary positions are solver output; display radii are optical settings.
                radius=.00085 if name=='BUBBLE' else .0015
                vertices=(p[:,None,:]+radius*unit[None,:,:]).reshape(-1,3)@basis+origin
                f=(tri+len(unit)*np.arange(len(p))[:,None,None]).reshape(-1,3)
                if name=='BUBBLE':f=f[:,::-1]
                put('Hound solved '+name,vertices,f,air if name=='BUBBLE' else water,.20)
            report={'frame':frame,'cache_frame':cache,'vertices':len(v),'triangles':len(faces),'particles':counts,'sim_bounds':[v.min(0).tolist(),v.max(0).tolist()]}
        folder=Path(os.environ['YMY_V83'])/str(bpy.context.scene.render.resolution_x)/'9'
        (folder/f'{frame:04}.metrics.json').write_text(json.dumps(report)+'\n')
        print('V1218',report,flush=True)
    return update
