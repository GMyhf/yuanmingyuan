"""Bounded V13.52 look tests, independent of the two defect tests."""
from pathlib import Path
import json,shutil,subprocess as sp,hashlib
from concurrent.futures import ThreadPoolExecutor
r=Path('out/v1352-detail');r.mkdir()
def patch(p,a,b):
    s=p.read_text();assert s.count(a)==1,(p,a);p.write_text(s.replace(a,b))
boxes={13:(2560,0,1280,1920),16:(0,768,1280,1280),8:(2816,896,1024,1024),17:(1536,384,1280,1024)}
starts={13:20,16:144,8:96,17:102}
for s,name in [(13,'actors-final'),(16,'boat'),(8,'garden'),(17,'snake')]:
    code=r/'code'/str(s)
    shutil.copytree(Path('out/v1351-'+name)/'code',code,ignore=shutil.ignore_patterns('__pycache__'))
    x,y,w,h=boxes[s]
    film=code/'film_v4.py'
    patch(film,'        bpy.ops.render.render(write_still=True)',f'''        scene.render.use_border=True
        scene.render.use_crop_to_border=True
        scene.render.border_min_x={x+.25}/3840;scene.render.border_max_x={x+w+.25 if x+w<3840 else 3840}/3840
        scene.render.border_min_y={2160-y-h+.25}/2160;scene.render.border_max_y={2160-y+.25 if y else 2160}/2160
        bpy.ops.render.render(write_still=True)''')
    if s==13:
        for file in ['v1333_motion.py','v1352_robe.py']:shutil.copy2('out/v1352-motion/code/13/'+file,code)
        patch(code/'v1331_vegetation.py','                from v1351_garden import litter','''                # Keep the root fixed; bend the entire stem and crown coherently.
                o.data=o.data.copy()
                co=np.empty((len(o.data.vertices),3),'f')
                o.data.vertices.foreach_get('co',co.ravel())
                z=np.maximum(0,(co[:,2]-lo[2])*scale-.15*scale)
                swell=1+.18*np.exp(-z/.34)-.085*np.minimum(z/4,1)
                co[:,:2]*=swell[:,None]
                bend=.21*np.sin(z*.88)+.042*z
                theta=o.rotation_euler.z
                co[:,0]+=np.cos(theta)*bend/o.scale.x
                co[:,1]-=np.sin(theta)*bend/o.scale.y
                co[:,1]+=.15*np.sin(.65*z)/o.scale.y
                o.data.vertices.foreach_set('co',co.ravel());o.data.update()
                print('V1352_TRUNK',pos,flush=True)
                from v1351_garden import litter''')
    if s==16:
        patch(code/'v1333_motion.py','                        if weights is not None:q=q*',"""                        # Transfer body weight into the push; do not move feet, hands or pole.
                        load=np.sin(t*2.32-.62)
                        bend=np.clip((z-.20)/.65,0,1)
                        bend=bend*bend*(3-2*bend)
                        q[:,1]+=.052*load*bend
                        q[:,2]-=.029*(.5+.5*load)*bend
                        q[:,0]+=.016*np.cos(t*2.32-.62)*bend
                        if weights is not None:q=q*""")
    if s in (8,17):
        patch(film,"bs.inputs['Transmission Weight'].default_value=.66","bs.inputs['Transmission Weight'].default_value=.85")
        patch(film,'        verts=p[:,:,None,:]+radius[:,:,None,:]*ring',"""        # Coherent flowing ripples; preserve mouth, apex and impact centreline.
        envelope=np.sin(np.pi*t)
        radius*=.87*(1+.085*np.sin(phase*1.67+.6)*envelope)
        ring*=1+(.035+.135*envelope[:,:,None,:])*np.sin(3*angle[:,None]+phase[:,:,None,:]*1.43)
        verts=p[:,:,None,:]+radius[:,:,None,:]*ring""")
    if s==8:
        g=code/'v1351_garden.py'
        patch(g,'keep=rng.random(len(x))<.6+.26*np.sin(x*2+y)*np.cos(y*.94)','''patchiness=np.sin(x*.95+np.cos(y*1.3))+np.cos(1.51*y-.68*x)+.47*np.sin(4*x+3*y)
        keep=rng.random(len(x))<np.clip(.52+.29*patchiness,.08,.96)''')
        patch(g,'h=rng.uniform(.06,.25,len(root))*(.84+.25*np.sin(root[:,0]*3+root[:,1]))','''h=rng.uniform(.055,.205,len(root))*np.repeat(np.clip(.87+.24*patchiness[keep],.45,1.48),6)''')
        patch(g,'w*=.016','w*=.010')
        patch(g,'tip=root+d*h[:,None]*.69','tip=root+d*h[:,None]*.87')
        patch(g,'tip[:,2]+=h','tip[:,2]+=h*.89')
plan=dict(root=str(r),width=3840,samples=64,shot_revisions={13:'1333',16:'1333',8:'1332',17:'1331'},flicker_mode='imports',code_roots={s:str(r/'code'/str(s)) for s in boxes},plan={s:list(range(f,f+48)) for s,f in starts.items()},boxes=boxes,spread_shots=True,parallel_small_shots=True,tail_balance=True,fail_on_worker_error=True,sulab_worker_limit=4,sulab_load_reserve_gib=19,host_order={'sulab':[13,16,8,17],'max':[17,8,13,16],'studio':[13,16,8,17]})
(r/'plan.json').write_text(json.dumps(plan,indent=2))
from v1352_sync import sync
sync(r,boxes)
