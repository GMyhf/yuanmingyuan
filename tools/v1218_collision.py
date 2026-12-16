"""Export the reviewed hero hound, mouth fittings and world-space nozzle frame."""
import sys,os,json
from pathlib import Path
import bpy,numpy as np
sys.path.insert(0,str(Path('out/v1217-final/code').resolve()))
from dashuifa_v6 import statues
for ver in ('103','109','11','122','123','126','127','128','129','1214','1215','1216'):
    os.environ['YMY_V'+ver]='1'
root=Path('out/v1218');root.mkdir(exist_ok=True)
assert not (root/'collision.npz').exists(),'Keep the existing collision export'
bpy.ops.wm.read_factory_settings(use_empty=True)
manifest=json.loads(Path('out/cycles/9.json').read_text())
raw=np.memmap('out/cycles/9.bin','u1','r')
def unpack(spec,width,dtype='f4'):
    return np.frombuffer(raw,dtype,spec[1],spec[0]).reshape(-1,width)
statues(manifest,unpack,np.array(manifest['camera'][12:15],dtype='f4'))
from v1215_face import heads
from opening_v3 import mouths
hounds=[h for h in heads if not h[0]]
i=min(range(len(hounds)),key=lambda k:abs(hounds[k][1][0]+4.42))
_,o,b=hounds[i]
source=o+np.array([0,-.022,.052])@b
tip=np.asarray(mouths[i]);forward=(tip-source);forward/=np.linalg.norm(forward)
dog=[ob for ob in bpy.context.scene.objects if ob.name.startswith('Hound')][i]
bpy.context.view_layer.update()
parts={};names=[]
for ob in bpy.context.scene.objects:
    if ob.type!='MESH':continue
    p=np.array([tuple(ob.matrix_world@v.co) for v in ob.data.vertices])
    if ob!=dog:
        if not ob.name.startswith('Chased relief'):continue
        if np.linalg.norm(p.mean(0)-tip)>.12:continue
    ob.data.calc_loop_triangles()
    n=len(names);names.append(ob.name)
    parts[f'v{n}']=(p-source).astype('f')
    parts[f't{n}']=np.array([tuple(t.vertices) for t in ob.data.loop_triangles],'i')
    print(ob.name,len(p),p.min(0)-source,p.max(0)-source,flush=True)
np.savez_compressed(root/'collision.npz',**parts)
meta={'hound_index':i,'hound_object':dog.name,'origin':source.tolist(),'head_origin':o.tolist(),'head_basis':b.tolist(),'tip':(tip-source).tolist(),'forward':forward.tolist(),'objects':names}
(root/'mouth.json').write_text(json.dumps(meta,indent=2)+'\n')
print(json.dumps(meta,indent=2),flush=True)
