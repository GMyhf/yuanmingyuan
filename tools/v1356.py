"""Isolated 4K cast tests for shots 13 and 16. No film replacement."""
from pathlib import Path
import hashlib,json,shutil,subprocess,sys
from v1352_pass2 import dispatch,edit

def prepare(motion):
    still=Path('out/v1356-still')
    r=Path('out/v1356-motion') if motion else still
    watch=Path(str(r)+'-watch')
    if motion:
        assert (still/'collected').exists() and Path(str(still)+'-watch/done').exists()
    assert not watch.exists()
    r.mkdir()
    cfg=json.loads(Path('out/v1353-still/plan.json').read_text())
    shutil.copy2('out/v1353-still/camera.json',r/'camera.json')
    roots={}
    for s,base in [(13,'v1353-still'),(16,'v1355-final')]:
        code=r/'code'/str(s)
        roots[s]=str(code)
        shutil.copytree((still if motion else Path('out')/base)/'code'/str(s),code,ignore=shutil.ignore_patterns('__pycache__'))
        if not motion:
            shutil.copy2('tools/v1356_people.py',code)
            rig=code/'v1333_motion.py'
            edit(rig,'            assert np.isfinite(p).all()', '''            from v1356_people import fit,walk
            fit(obj,p,shot,root.scale.x<.99)
            assert np.isfinite(p).all()''')
            if s==13:
                edit(rig,'                if shot==13 and role==\'leg\':',"""                if role not in ('foot','leg'):
                    walk(q,phase,second)
                if shot==13 and role=='leg':""")
            compile(rig.read_text(),str(rig),'exec')
    subprocess.run(['out/studio-env/bin/python','tools/v1352_cast_grip.py','--v1354',str(r)],check=True)
    hashes={str(p.relative_to(r)):hashlib.sha256(p.read_bytes()).hexdigest() for p in [r/'camera.json',*(r/'code').rglob('*')] if p.is_file() and '__pycache__' not in p.parts}
    if motion:assert hashes==json.loads((still/'snapshot.json').read_text())
    (r/'snapshot.json').write_text(json.dumps(hashes,indent=2))
    cfg.update(root=str(r),shot_samples={},shot_revisions={13:'1333',16:'1333'},code_roots=roots,
        composition_cases=str(r/'camera.json'),plan={13:[156,182,205],16:[94,154,185]},
        host_order={'sulab':[16,13],'max':[13,16],'studio':[16,13]})
    if motion:
        # Review rejected the horizontal back ridges and the lowered chin.
        # Keep the first stills intact; freeze the corrected native crop pass separately.
        for s in roots:
            model=Path(roots[s])/'v1356_people.py'
            edit(model,'w = ease((1.444-z)/.047)','w = ease((1.431-z)/.035)*ease((.215-y)/.043)')
            edit(model,'        p[:,1] += .009*back*np.sin(49*z+14*abs(x)+second)','')
            hashes[str(model.relative_to(r))]=hashlib.sha256(model.read_bytes()).hexdigest()
        subprocess.run(['out/studio-env/bin/python','tools/v1352_cast_grip.py','--v1354',str(r)],check=True)
        cfg.update(plan={13:list(range(156,204)),16:list(range(144,192))},
                   boxes={13:[1408,768,1024,640],16:[128,896,1152,1024]})
        for s,(x,y,w,h) in cfg['boxes'].items():
            film=Path(roots[s])/'film_v4.py'
            edit(film,'        scene.render.use_border=False',f'''        scene.render.use_border=True
        scene.render.use_crop_to_border=True
        scene.render.border_min_x={x+.25}/3840
        scene.render.border_max_x={x+w+.25}/3840
        scene.render.border_min_y={2160-y-h+.25}/2160
        scene.render.border_max_y={2160-y+.25}/2160''')
            compile(film.read_text(),str(film),'exec')
            hashes[str(film.relative_to(r))]=hashlib.sha256(film.read_bytes()).hexdigest()
        (r/'snapshot.json').write_text(json.dumps(hashes,indent=2))
    (r/'plan.json').write_text(json.dumps(cfg,indent=2))
    watch.mkdir()
    (watch/'tasks.json').write_text(json.dumps(dict(roots=[str(r)],active_root=str(r),reason_when_unstarted='Verifying cast snapshot and camera on all hosts')))
    return r,watch,cfg

if __name__=='__main__':
    dispatch(*prepare('--motion' in sys.argv))
