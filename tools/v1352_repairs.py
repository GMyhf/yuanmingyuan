"""Repair missing shader inputs only; reuse the complete wide camera setup."""
from pathlib import Path
import hashlib,json,shutil,subprocess,sys
from v1352_pass2 import dispatch,edit
from v1352_wide import still as wide, keys, starts

still=Path('out/v1352-repair')
motion=Path('out/v1352-repair-motion')

def patch(code,s):
    script=code/'cycles-render.py'
    if s==13:
        edit(script,'    is_water = name in wet',"""    # Only untextured alpha cards from understory.js, not the grass meshes.
    if shot==13 and name=='us-decal' and vertices[1]==24 and indices[1]==6:
        continue
    is_water = name in wet""")
    else:
        atlas=Path('out/v1352-gate')
        if not atlas.exists():
            subprocess.run(['node','tools/v1332_plaque_assets.mjs',str(atlas),'--gate16'],check=True)
        assert json.loads((atlas/'plaques.json').read_text())['assignments'][0]['text']=='鏡中閣'
        for f in ['plaques.json','plaque-0.png']:shutil.copy2(atlas/f,code)
        mod=code/'v1352_gate.py'
        shutil.copy2('tools/v1332_plaque.py',mod)
        mod.write_text(mod.read_text().replace("Path('out/v1332/assets')","Path(__file__).resolve().parent"))
        edit(script,'        faces = triangles\n',"""        faces = triangles
        if shot==16 and name=='props-plaque-field':
            gate=(np.abs(positions-[809,5.057667,-26.95])<[.79,.27,.04]).all(axis=1)
            if gate.any():
                if gate.all():
                    # Old raised decoration also lost its alpha/UV data.
                    assert len(positions)==16840
                    continue
                from v1352_gate import restore
                target=gate[faces].all(axis=1)
                remaining=restore(positions,faces[target],origin)
                assert target.sum()==10 and not len(remaining)
                faces=faces[~target]
""")
    compile(script.read_text(),str(script),'exec')

def prepare(dynamic):
    r=motion if dynamic else still
    watch=Path(str(r)+'-watch')
    assert not r.exists() and not watch.exists()
    src=still if dynamic else wide
    assert (src/'collected').exists() and Path(str(src)+'-watch/done').exists()
    cfg=json.loads((wide/'plan.json').read_text())
    cfg.update(root=str(r),width=1280 if dynamic else 3840,samples=24 if dynamic else 64,
               parallel_small_shots=True,plan={},code_roots={},shot_revisions={})
    cfg['host_order']={h:[s for s in order if s in (13,16)] for h,order in cfg['host_order'].items()}
    for s in (13,16):
        code=r/'code'/str(s)
        shutil.copytree(src/'code'/str(s),code,ignore=shutil.ignore_patterns('__pycache__'))
        if not dynamic:patch(code,s)
        cfg['plan'][s]=list(range(starts[s],starts[s]+48)) if dynamic else keys[s]
        cfg['code_roots'][s]=str(code)
        cfg['shot_revisions'][s]='1333'
    hashes={str(p.relative_to(r)):hashlib.sha256(p.read_bytes()).hexdigest() for p in sorted((r/'code').rglob('*')) if p.is_file()}
    if dynamic:assert hashes==json.loads((still/'snapshot.json').read_text())
    (r/'snapshot.json').write_text(json.dumps(hashes,indent=2))
    (r/'plan.json').write_text(json.dumps(cfg,indent=2))
    watch.mkdir()
    (watch/'tasks.json').write_text(json.dumps(dict(roots=[str(r)],active_root=str(r),reason_when_unstarted='Checking gate atlas and frozen shot snapshots')))
    return r,watch,cfg

if __name__=='__main__':dispatch(*prepare('--motion' in sys.argv))
