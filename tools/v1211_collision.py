import bpy,os,json,numpy as np
from pathlib import Path
from dashuifa_v6 import statues
import sys
for ver in ('103','109','11','122','123','126','127','128','129'):
    os.environ['YMY_V'+ver]='1'
root=Path('out/v1211')
root.mkdir(exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
manifest=json.loads(Path('out/cycles/9.json').read_text())
raw=np.memmap('out/cycles/9.bin','u1','r')
def unpack(spec,width,dtype='f4'):
    return np.frombuffer(raw,dtype,spec[1],spec[0]).reshape(-1,width)
statues(manifest,unpack,np.array(manifest['camera'][12:15],dtype='f4'))
import v128_fountain
v128_fountain.rockwork()
import v1211_rock
v1211_rock.carve()
bpy.context.view_layer.update()
parts={}
for o in bpy.context.scene.objects:
    if o.name!='Stag' and not (o.name.startswith('Weathered') and abs(o.location.x)<1.2):continue
    m=o.data
    m.calc_loop_triangles()
    v=np.array([tuple(o.matrix_world@p.co) for p in m.vertices])-[0,42.4,-8.62]
    parts['v'+o.name]=v
    parts['t'+o.name]=np.array([tuple(p.vertices) for p in m.loop_triangles])
    print(o.name,len(v),v.min(0),v.max(0))
assert len(parts)==18,len(parts)
np.savez(root/'collision.npz',**parts)
