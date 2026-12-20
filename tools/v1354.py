"""One boatman revision only. Never insert review frames into a film."""
import sys,shutil,json,hashlib,subprocess
from pathlib import Path
from v1352_pass2 import dispatch,edit
still=Path('out/v1354-refined' if '--refined' in sys.argv or '--motion' in sys.argv else 'out/v1354-still')
motion=Path('out/v1354-motion')

def prepare(dynamic):
    r=motion if dynamic else still
    watch=Path(str(r)+'-watch')
    assert not r.exists() and not watch.exists()
    if dynamic:assert (still/'collected').exists() and Path(str(still)+'-watch/done').exists()
    src=still if dynamic else Path('out/v1353-still')
    code=r/'code/16'
    shutil.copytree(src/'code/16',code,ignore=shutil.ignore_patterns('__pycache__'))
    shutil.copy2(src/'camera.json',r/'camera.json')
    if not dynamic:
        shutil.copy2('tools/v1354_boat.py',code)
        p=code/'v1352_people.py'
        edit(p,'    x,y,z=p.T.copy()',"""    from v1354_boat import hands,age,drape
    rest=p.copy()
    x,y,z=rest.T""")
        edit(p,'        fingers(p)\n        return','        return')
        edit(p,'        attr=o.data.color_attributes.new',"""        if o.get('actor_role')=='grip':
            fingers(p)
            hands(p,color)
        else:
            age(p,rest,color)
            x,y,z=p.T.copy()
        attr=o.data.color_attributes.new""")
        edit(p,'            # Ease the upper sleeve','            drape(p,rest)\n            # Ease the upper sleeve')
        edit(p,'angle=(-.39 if boat','angle=(-.52 if boat')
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
