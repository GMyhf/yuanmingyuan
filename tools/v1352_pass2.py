"""Build a new crop-only queue from the frozen first look tests."""
from pathlib import Path
import json, shutil, subprocess, os, sys
from v1352_sync import sync

src=Path('out/v1352-detail')
refit='--refit' in sys.argv
r=Path('out/v1352-refit' if refit else 'out/v1352-assets')
watch=Path(str(r)+'-watch')

def edit(file,old,new):
    s=file.read_text()
    assert s.count(old)==1,(file,old)
    file.write_text(s.replace(old,new))

def prepare():
    assert (src/'collected').exists() and not watch.exists()
    r.mkdir()
    cfg=json.loads((src/'plan.json').read_text())
    cfg['root']=str(r)
    if refit:
        assert (Path('out/v1352-assets-watch')/'done').exists()
        for k in ('plan','boxes','code_roots','shot_revisions'):
            cfg[k]={'16':cfg[k]['16']}
        cfg['host_order']={host:[16] for host in cfg['host_order']}
    for shot in cfg['plan']:
        code=r/'code'/shot
        shutil.copytree(src/'code'/shot,code,ignore=shutil.ignore_patterns('__pycache__'))
        cfg['code_roots'][shot]=str(code)
        shutil.copy2('tools/v1352_assets.py',code)
        if shot=='13':
            edit(code/'v1331_vegetation.py','                litter(pos,half,h)','''                litter(pos,half,h)
                from v1352_assets import boughs
                boughs(scene,pos,h,theta)''')
        if shot=='16':
            edit(code/'v1333_motion.py','            parts.append((obj,p,', f'''            from v1352_assets import tailor
            tailor(obj,p,weights,refit={refit})
            parts.append((obj,p,''')
        if shot=='8':
            g=code/'v1351_garden.py'
            edit(g,'        x=rng.uniform(43.22','''        from v1352_assets import understory
        understory(side,height,add,leaves)
        x=rng.uniform(43.22''')
            edit(g,'(.053,.071,.024),(.19,.222,.062),.83','(.025,.033,.012),(.095,.116,.029),1.35')
        if shot in ('8','17'):
            edit(code/'film_v4.py','        verts=p[:,:,None,:]+radius[:,:,None,:]*ring','''        # Necking travels with the stream, without changing the launch angle.
        v=t[2]
        breakup=np.clip((v-.085)/.42,0,1)
        wave=phase[2]*1.77+.78*np.sin(phase[2]*.71)
        radius[2]*=1-breakup*(.32+.64*(.5+.5*np.cos(wave))**3)
        verts=p[:,:,None,:]+radius[:,:,None,:]*ring''')
            edit(code/'haiyan_v1.py','        for store in (lig, drp, leap, haze):','''        if arc.snake:
            lig['spread']*=1.35
            lig['el']*=.79
            drp['spread']*=1.24
            drp['r']*=1.14
        for store in (lig, drp, leap, haze):''')
        for f in code.glob('*.py'):
            compile(f.read_text(),str(f),'exec')
    (r/'plan.json').write_text(json.dumps(cfg,indent=2))
    watch.mkdir()
    (watch/'tasks.json').write_text(json.dumps(dict(roots=[str(r)],active_root=str(r),reason_when_unstarted='Synchronizing frozen geometry and validating assets before dispatch')))
    return cfg

def dispatch(r,watch,cfg):
    with (watch/'log').open('w') as log:
        monitor=subprocess.Popen([sys.executable,'tools/v1351_watch.py'],env={**os.environ,'YMY_WATCH_ROOT':str(watch)},stdout=log,stderr=subprocess.STDOUT)
        try:
            sync(r,list(map(int,cfg['plan'])))
            assert monitor.poll() is None
            with (r/'render.log').open('w') as output,(r/'render.err').open('w') as err:
                subprocess.run([sys.executable,'-u','tools/v83_queue.py','--review',str(r/'plan.json')],stdout=output,stderr=err,check=True)
            assert (r/'collected').exists()
        finally:
            (watch/'stop').touch()
            monitor.wait()

if __name__=='__main__':
    dispatch(r,watch,prepare())
