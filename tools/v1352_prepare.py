"""Freeze two local 4K pixel windows only. No changes to production scenes."""
import json,shutil,subprocess as sp,hashlib
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
r=Path('out/v1352-motion');r.mkdir()
def patch(p,a,b):
    s=p.read_text();assert s.count(a)==1,a;p.write_text(s.replace(a,b))
boxes={13:(1536,768,768,768),4:(1216,1024,1280,1024)}
for s,src in [(13,'out/v1351-actors-final/code'),(4,'out/v1330-film/code/4')]:
    code=r/'code'/str(s)
    shutil.copytree(src,code,ignore=shutil.ignore_patterns('__pycache__'))
    x,y,w,h=boxes[s]
    patch(code/'film_v4.py','        bpy.ops.render.render(write_still=True)',f'''        scene.render.use_border=True
        scene.render.use_crop_to_border=True
        scene.render.border_min_x={x}/3840;scene.render.border_max_x={x+w}/3840
        scene.render.border_min_y={2160-y-h}/2160;scene.render.border_max_y={2160-y}/2160
        bpy.ops.render.render(write_still=True)''')
    if s==13:
        shutil.copy2('tools/v1352_robe.py',code)
        before="                    if role=='coat':q[:,1]+=.022*np.sin(phase+z*2.0)*np.tanh(p[:,0]*12)*np.clip((1-z)/.65,0,1)"
        patch(code/'v1333_motion.py',before,"""                    if role=='coat' or obj.name.startswith('Actor fitted hem'):
                        from v1352_robe import follow
                        follow(q,phase)
                if shot==13 and role=='leg':
                    from v1352_robe import fit_trousers
                    fit_trousers(q,phase)""")
    else:
        patch(code/'cycles-render.py','    is_water = name in wet',"""    if shot==4 and name=='custom' and vertices==[175131352,24]:
        cp=unpack(vertices,6)
        assert indices[1]==6 and instances[1]==190 and np.allclose(cp[:,1],0)
        assert np.allclose(cp[:,3:],[.12,.26,.27])
        print('V1352_SKIP_ROOT_QUADS',instances[1]//19,flush=True)
        continue
    is_water = name in wet""")
plan=dict(root=str(r),width=3840,samples=64,shot_revisions={'13':'1333','4':'1327'},code_roots={str(s):str(r/'code'/str(s)) for s in boxes},plan={'13':list(range(150,198)),'4':list(range(60,108))},boxes=boxes,spread_shots=True,parallel_small_shots=True,tail_balance=True,fail_on_worker_error=True,sulab_worker_limit=4,sulab_load_reserve_gib=19,host_order={'sulab':[13,4],'max':[4,13],'studio':[13,4]},frame_priority={'sulab':{'13':[156,164,188,196],'4':[84,72,96]}})
(r/'plan.json').write_text(json.dumps(plan,indent=2))
from v1352_sync import sync
sync(r,boxes)
