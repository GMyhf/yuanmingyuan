"""Open the sightline above the plaque and temper sunlit hands."""
from pathlib import Path
import json,shutil,subprocess
from v1358 import dispatch,edit,digest
src=Path('out/v1358-still')
r=Path('out/v1358-refit')
watch=Path(str(r)+'-watch')
assert (src/'collected').exists() and not watch.exists()
r.mkdir()
cfg=json.loads((src/'plan.json').read_text())
shutil.copytree(src/'code',r/'code',ignore=shutil.ignore_patterns('__pycache__'))
shutil.copy2(src/'camera.json',r/'camera.json')
frozen=json.loads((src/'snapshot.json').read_text())
for p in r.rglob('*'):
    if p.is_file():assert digest(p)==frozen[str(p.relative_to(r))]
edit(r/'code/13/v1331_vegetation.py','                tree.scale=(1.08,)*3','''                # Keep the roots planted. Raise the fork and bias growth away from the corridor.
                co=np.empty((len(tree.data.vertices),3),'f')
                tree.data.vertices.foreach_get('co',co.ravel())
                u=np.clip((co[:,2]-.06)/1.32,0,1)
                u=u*u*(3-2*u)
                co[:,2]+=1.16*u
                co[:,1]+=.42*u
                tree.data.vertices.foreach_set('co',co.ravel())
                tree.data.update()
                tree.scale=(.87,.87,1.08)''')
edit(r/'code/16/v1352_people.py',"        tree.links.new(node.outputs['Color'],tree.nodes['Skin variation'].inputs[1])","""        mix=tree.nodes['Skin variation']
        tree.links.new(node.outputs['Color'],mix.inputs[1])
        tint=tree.nodes.new('ShaderNodeMixRGB')
        tint.blend_type='MULTIPLY'
        tint.inputs[0].default_value=1.
        tint.inputs[2].default_value=(.42,.32,.24,1.) if o.get('actor_role')=='grip' else (.72,.61,.49,1.)
        tree.links.new(mix.inputs[2].links[0].from_socket,tint.inputs[1])
        tree.links.new(tint.outputs[0],mix.inputs[2])""")
cfg.update(root=str(r),composition_cases=str(r/'camera.json'),code_roots={s:str(r/'code'/s) for s in cfg['plan']})
subprocess.run(['out/studio-env/bin/python','tools/v1352_cast_grip.py','--v1354',str(r)],check=True)
(r/'snapshot.json').write_text(json.dumps({str(p.relative_to(r)):digest(p) for p in r.rglob('*') if p.is_file() and '__pycache__' not in p.parts},indent=2))
(r/'plan.json').write_text(json.dumps(cfg,indent=2))
watch.mkdir()
(watch/'tasks.json').write_text(json.dumps(dict(roots=[str(r)],active_root=str(r),reason_when_unstarted='Verify raised crown and skin materials')))
dispatch(r,watch,cfg)
