"""Matched V13.58 native crops, no production writes."""
from pathlib import Path
import json,shutil,subprocess
from v1358 import digest,dispatch,edit

def prepare():
    src=Path('out/v1358-motion')
    r=Path('out/v1359-motion')
    watch=Path(str(r)+'-watch')
    assert not watch.exists() and (src/'collected').exists()
    r.mkdir()
    cfg=json.loads((src/'plan.json').read_text())
    frozen=json.loads((src/'snapshot.json').read_text())
    shutil.copy2(src/'camera.json',r/'camera.json')
    shutil.copytree(src/'code',r/'code',ignore=shutil.ignore_patterns('__pycache__'))
    for p in r.rglob('*'):
        if p.is_file():assert digest(p)==frozen[str(p.relative_to(r))]
    for s in cfg['plan']:
        c=r/'code'/s
        shutil.copy2('tools/v1359_detail.py',c)
        cfg['code_roots'][s]=str(c)
    lib=Path('out/v12/library/chinese_hackberry_bark')
    for asset in json.loads((lib/'verified.json').read_text())['files']:
        name=Path(asset['path']).name
        if name in ('Diffuse.jpg','Displacement.jpg'):
            assert digest(lib/name)==asset['sha256']
            shutil.copy2(lib/name,r/'code/13')
    edit(r/'code/13/v1331_vegetation.py','                tree.rotation_euler.z=.35','''                tree.rotation_euler.z=.35
                from v1359_detail import plant
                plant(tree,h,soil)''')
    edit(r/'code/16/v1333_motion.py',"                elif role in ('foot','leg'):", """                        from v1359_detail import cloth
                        cloth(obj,p,q,role,weights,t)
                elif role in ('foot','leg'):""")
    subprocess.run(['out/studio-env/bin/python','tools/v1352_cast_grip.py','--v1354',str(r)],check=True)
    cfg.update(root=str(r),composition_cases=str(r/'camera.json'))
    (r/'snapshot.json').write_text(json.dumps({str(p.relative_to(r)):digest(p) for p in r.rglob('*') if p.is_file() and '__pycache__' not in p.parts},indent=2))
    (r/'plan.json').write_text(json.dumps(cfg,indent=2))
    watch.mkdir()
    (watch/'tasks.json').write_text(json.dumps(dict(roots=[str(r)],active_root=str(r),reason_when_unstarted='Verify V13.59 matched native crop assets')))
    return r,watch,cfg

if __name__=='__main__':dispatch(*prepare())
