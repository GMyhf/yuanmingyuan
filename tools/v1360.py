"""Boatman-only costume review, same camera and crop as V13.59."""
import json,shutil,subprocess,sys
from pathlib import Path
from v1358 import digest,dispatch,edit

def prepare():
    src=Path('out/v1359-motion')
    final='--final' in sys.argv
    r=Path('out/v1360-final' if final else 'out/v1360-motion')
    if final:assert Path('out/v1360-motion/collected').exists()
    watch=Path(str(r)+'-watch')
    assert (src/'collected').exists() and not watch.exists()
    r.mkdir()
    c=r/'code/16'
    shutil.copytree(src/'code/16',c,ignore=shutil.ignore_patterns('__pycache__'))
    shutil.copy2(src/'camera.json',r/'camera.json')
    frozen=json.loads((src/'snapshot.json').read_text())
    for p in r.rglob('*'):
        if p.is_file():assert digest(p)==frozen[str(p.relative_to(r))]
    shutil.copy2('tools/v1360_costume.py',c)
    if final:
        costume=c/'v1360_costume.py'
        edit(costume,'(.023,.054,.083),(.092,.164,.205)','(.034,.074,.110),(.048,.099,.142)')
        edit(costume,'(.013,.026,.045),(.049,.085,.107)','(.019,.040,.061),(.028,.055,.080)')
        edit(costume,'(.012,.016,.021),(.052,.060,.066)','(.016,.023,.034),(.025,.032,.043)')
        edit(costume,'gather=.105','gather=.042')
        edit(costume,'42 if n.inputs','72 if n.inputs')
        edit(costume,'default_value=.0012','default_value=.00055')
        edit(costume,'-.155+crease','-.115+.68*crease')
    rig=c/'v1333_motion.py'
    edit(rig,'        setup(root,shot==16)','''        setup(root,shot==16)
        import v1360_costume as costume
        costume.setup(root)''')
    edit(rig,'            assert np.isfinite(p).all()','''            costume.fit(obj,p,weights)
            assert np.isfinite(p).all()''')
    subprocess.run(['out/studio-env/bin/python','tools/v1352_cast_grip.py','--v1354',str(r)],check=True)
    cfg=json.loads((src/'plan.json').read_text())
    cfg.update(root=str(r),composition_cases=str(r/'camera.json'),code_roots={16:str(c)},
               plan={16:cfg['plan']['16']},boxes={16:cfg['boxes']['16']},shot_revisions={16:'1333'},
               host_order={h:[16] for h in cfg['host_order']})
    (r/'snapshot.json').write_text(json.dumps({str(p.relative_to(r)):digest(p) for p in r.rglob('*') if p.is_file() and '__pycache__' not in p.parts},indent=2))
    (r/'plan.json').write_text(json.dumps(cfg,indent=2))
    watch.mkdir()
    (watch/'tasks.json').write_text(json.dumps(dict(roots=[str(r)],active_root=str(r),reason_when_unstarted='Verify V13.60 boatman snapshot')))
    return r,watch,cfg

if __name__=='__main__':dispatch(*prepare())
