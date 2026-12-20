"""Full framing gate: one frozen scene per shot, separate still and motion jobs."""
from pathlib import Path
import json,re,shutil,sys,hashlib
from v1352_pass2 import dispatch

src={13:'cast-final',16:'cast-final',8:'assets',17:'assets',4:'motion'}
keys={13:[32,96,164],16:[45,94,168],8:[48,120,189],17:[48,126,183],4:[36,84,174]}
starts={13:20,16:74,8:96,17:102,4:60}
still=Path('out/v1352-wide')
motion=Path('out/v1352-wide-motion')

def prepare(dynamic):
    r=motion if dynamic else still
    watch=Path(str(r)+'-watch')
    assert not r.exists() and not watch.exists()
    if dynamic:assert (still/'collected').exists() and Path(str(still)+'-watch/done').exists()
    cfg=dict(root=str(r),width=1280 if dynamic else 3840,samples=24 if dynamic else 64,
             flicker_mode='imports',shot_revisions={},code_roots={},plan={},spread_shots=True,
             parallel_small_shots=dynamic,tail_balance=True,fail_on_worker_error=True,
             sulab_worker_limit=4,sulab_load_reserve_gib=19,
             host_order={'sulab':[13,16,8,17,4],'max':[4,17,16,8,13],'studio':[13,4,8,16,17]})
    for s,name in src.items():
        old=Path('out/v1352-'+name)
        assert (old/'collected').exists()
        code=r/'code'/str(s)
        shutil.copytree((still if dynamic else old)/'code'/str(s),code,ignore=shutil.ignore_patterns('__pycache__'))
        if not dynamic:
            if s==13:
                for f in ('v1331_vegetation.py','v1352_assets.py'):
                    shutil.copy2(Path('out/v1352-assets/code/13')/f,code/f)
                assert 'boughs(scene' in (code/'v1331_vegetation.py').read_text()
                assert 'FINAL=True' in (code/'v1352_people.py').read_text()
            film=code/'film_v4.py'
            text,n=re.subn(r'        scene.render.use_border=True\n(?:        scene.render.[^\n]+\n){3}(?=        bpy.ops.render.render)', '        scene.render.use_border=False\n',film.read_text())
            assert n==1 and 'border_min_' not in text
            compile(text,str(film),'exec')
            film.write_text(text)
        cfg['code_roots'][s]=str(code)
        cfg['shot_revisions'][s]=json.loads((old/'plan.json').read_text())['shot_revisions'][str(s)]
        cfg['plan'][s]=list(range(starts[s],starts[s]+48)) if dynamic else keys[s]
    hashes={str(f.relative_to(r)):hashlib.sha256(f.read_bytes()).hexdigest() for f in (r/'code').rglob('*') if f.suffix in ('.py','.blend')}
    if dynamic:assert hashes==json.loads((still/'snapshot.json').read_text())
    (r/'snapshot.json').write_text(json.dumps(hashes,indent=2))
    (r/'plan.json').write_text(json.dumps(cfg,indent=2))
    watch.mkdir()
    (watch/'tasks.json').write_text(json.dumps(dict(roots=[str(r)],active_root=str(r),reason_when_unstarted='Validating merged full-frame review snapshots before GPU dispatch')))
    return r,watch,cfg

if __name__=='__main__':dispatch(*prepare('--motion' in sys.argv))
