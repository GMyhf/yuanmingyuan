"""One boatman revision only. Never insert review frames into a film."""
import sys,shutil,json,hashlib,subprocess
from pathlib import Path
from v1352_pass2 import dispatch,edit
still=Path('out/v1355-final')
motion=Path('out/v1355-motion')
def prepare(dynamic):
    r=motion if dynamic else still
    watch=Path(str(r)+'-watch')
    assert not r.exists() and not watch.exists()
    if dynamic:assert (still/'collected').exists() and Path(str(still)+'-watch/done').exists()
    src=still if dynamic else Path('out/v1354-refined')
    code=r/'code/16'
    shutil.copytree(src/'code/16',code,ignore=shutil.ignore_patterns('__pycache__'))
    shutil.copy2(src/'camera.json',r/'camera.json')
    if not dynamic:
        subprocess.run(['out/studio-env/bin/python','tools/v1355_model.py',str(code)],check=True)
        edit(code/'v1333_people.py',"with_name('actors.blend')","with_name('boatman.blend')")
        p=code/'v1352_people.py'
        s=p.read_text()
        a=s.index('        else:',s.index('            color[:,:3]+=cheek'))
        b=s.index('        else:',s.index('            hands(p,color)'))
        p.write_text(s[:a]+'''        if o.get('actor_role')=='grip':
            color[:,:3]*=[.76,.67,.59]
''' + s[b:])
        subprocess.run(['out/studio-env/bin/python','tools/v1352_cast_grip.py','--v1354',str(r)],check=True)
    hashes={str(p.relative_to(r)):hashlib.sha256(p.read_bytes()).hexdigest() for p in [r/'camera.json',*code.rglob('*')] if p.is_file() and '__pycache__' not in p.parts}
    if dynamic:assert hashes==json.loads((still/'snapshot.json').read_text())
    (r/'snapshot.json').write_text(json.dumps(hashes,indent=2))
    cfg=json.loads(Path('out/v1353-still/plan.json').read_text())
    cfg.update(root=str(r),width=1280 if dynamic else 3840,samples=32 if dynamic else 64,shot_samples={},
        shot_revisions={16:'1333'},code_roots={16:str(code)},composition_cases=str(r/'camera.json'),
        plan={16:list(range(144,192)) if dynamic else [94,154,185]},sulab_load_reserve_gib=19,
        host_order={h:[16] for h in cfg['host_order']},startup_estimates_seconds={'sulab':35,'max':50,'studio':70})
    (r/'plan.json').write_text(json.dumps(cfg,indent=2))
    watch.mkdir()
    (watch/'tasks.json').write_text(json.dumps(dict(roots=[str(r)],active_root=str(r),reason_when_unstarted='Boatman asset synchronization')))
    return r,watch,cfg
if __name__=='__main__':dispatch(*prepare('--motion' in sys.argv))
