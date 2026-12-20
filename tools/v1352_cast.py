"""Build two independent closeup windows from the approved-for-review crops."""
from pathlib import Path
import json,shutil,sys
from v1352_pass2 import edit,dispatch

final='--final' in sys.argv
root=Path('out/v1352-cast-final' if final else 'out/v1352-cast')
watch=Path(str(root)+'-watch')
sources={'13':Path('out/v1352-motion'),'16':Path('out/v1352-refit')}

def prepare():
    assert not root.exists() and not watch.exists()
    if final:assert Path('out/v1352-cast-watch/done').exists()
    cfg=json.loads((sources['16']/'plan.json').read_text())
    cfg.update(root=str(root),host_order={'sulab':[13,16],'max':[16,13],'studio':[13,16]},
               frame_priority={'sulab':{'13':[156,164,188,196],'16':[168,144,191]}})
    for s,src in sources.items():
        assert (src/'collected').exists()
        old=json.loads((src/'plan.json').read_text())
        for key in ['boxes','plan','shot_revisions']:cfg[key][s]=old[key][s]
        code=root/'code'/s
        cfg['code_roots'][s]=str(code)
        shutil.copytree(src/'code'/s,code,ignore=shutil.ignore_patterns('__pycache__'))
        shutil.copy2('tools/v1352_people.py',code)
        if final:
            edit(code/'v1352_people.py','FINAL=False','FINAL=True')
        rig=code/'v1333_motion.py'
        edit(rig,'        parts=[]','''        from v1352_people import setup,sculpt
        setup(root,shot==16)
        parts=[]''')
        edit(rig,'            parts.append((obj,p,','''            sculpt(obj,p,shot==16,root.scale.x<.99,weights)
            assert np.isfinite(p).all()
            parts.append((obj,p,''')
        compile(rig.read_text(),str(rig),'exec')
    (root/'plan.json').write_text(json.dumps(cfg,indent=2))
    watch.mkdir()
    (watch/'tasks.json').write_text(json.dumps(dict(roots=[str(root)],active_root=str(root),reason_when_unstarted='Checking both actor snapshots before dispatch')))
    return cfg

if __name__=='__main__':
    dispatch(root,watch,prepare())
