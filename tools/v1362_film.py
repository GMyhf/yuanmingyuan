"""One-shot production for the two shots accepted in v1361-review."""
from pathlib import Path
import shutil,subprocess as sp,sys,threading,time
from v1352_film import read,write,sha
from v1352_pass2 import dispatch
r=Path('out/v1362-full')
watch=Path('out/v1362-full-watch')
old=Path('out/v1355-film')
review=Path('out/v1361-review')

def prepare():
    assert not r.exists() and not watch.exists()
    d=read(review/'decision.json')
    assert d['proposed']=={'13':'v1359-flare','16':'v1360-final'} and d['new_full_frames']==420
    assert d['base']==str(old/'yuanmingyuan-v1355-4k.mp4')
    plan=read(Path('out/v1360-final/plan.json'))
    del plan['boxes']
    plan.update(root=str(r),production=True,plan={},code_roots={},shot_samples={},shot_revisions={},
                composition_cases=str(r/'camera.json'),sulab_load_reserve_gib=21,
                host_order={'sulab':[13,16],'max':[16,13],'studio':[13,16]},
                startup_estimates_seconds={'sulab':60,'max':45,'studio':75})
    seeds=[];hashes={}
    for s,folder in d['proposed'].items():
        src=Path('out')/folder
        cfg=read(src/'plan.json')
        assert (src/'collected').exists() and cfg['width']==3840 and cfg['samples']==64
        code=r/'code'/s
        shutil.copytree(src/'code'/s,code,ignore=shutil.ignore_patterns('__pycache__'))
        shutil.copy2(src/'camera.json',r/'camera.json')
        for k,h in read(src/'snapshot.json').items():
            if k.startswith('code/'+s+'/') or k=='camera.json':
                assert hashes.get(k,h)==h==sha(r/k)
                hashes[k]=h
        film=code/'film_v4.py'
        lines=film.read_text().splitlines(keepends=True)
        start=lines.index('        scene.render.use_border=True\n')
        fields=['use_border','use_crop_to_border','border_min_x','border_max_x','border_min_y','border_max_y']
        assert all(lines[start+i].startswith('        scene.render.'+field+'=') for i,field in enumerate(fields))
        assert lines[start+6].strip()=='bpy.ops.render.render(write_still=True)'
        lines[start:start+6]=['        scene.render.use_border=False\n','        scene.render.use_crop_to_border=False\n']
        film.write_text(''.join(lines))
        hashes[str(film.relative_to(r))]=sha(film)
        plan['code_roots'][s]=str(code)
        plan['shot_revisions'][s]=cfg['shot_revisions'][s]
        plan['plan'][s]=list(range(210))
        dest=r/'3840'/s;dest.mkdir(parents=True)
    reuse={p:h for p,h in read(old/'frame-sha256.json').items() if Path(p).parent.name not in plan['plan']}
    assert len(reuse)==1836 and all(Path(p).is_file() for p in reuse)
    for name,obj in [('reuse-sha256',reuse),('plan',plan),('snapshot',hashes),('seed-reuse',seeds)]:write(r/(name+'.json'),obj)
    write(r/'approval.json',dict(accepted=[13,16],release=False,files={str(p):sha(p) for p in [*r.glob('*.json'),review/'decision.json',review/'13.mp4',review/'16.mp4']}))
    watch.mkdir()
    write(watch/'tasks.json',dict(roots=[str(r)],active_root=str(r),reason_when_unstarted='Syncing approved shots 13 and 16'))
    check()
    return plan

def check():
    a=read(r/'approval.json')
    assert a['accepted']==[13,16] and not a['release']
    for f,h in a['files'].items():assert sha(Path(f))==h,f
    for f,h in read(r/'snapshot.json').items():assert sha(r/f)==h,f
    assert not read(r/'seed-reuse.json')
    assert not read(r/'plan.json').get('boxes')
    assert not (r/'collected').exists()

def status(stage):
    progress=read(r/'progress.json') if (r/'progress.json').exists() else {}
    n=420 if (r/'collected').exists() else progress.get('synced_updated_frames',0)
    msg=f'V13.62 · {stage} · 新增已汇集 {n} / 420'
    p=r/'status.tmp'
    p.write_text(f'<!doctype html><meta charset="utf-8"><meta http-equiv="refresh" content="20"><title>V13.62</title><style>body{{font:20px system-ui;margin:8%;background:#10201e;color:#f3e9d4}}progress{{width:100%}}a{{color:#bae0d1}}</style><h1>{msg}</h1><progress max="420" value="{n}"></progress><p>复用 1,836 张原帧。目标 4K · 24fps · 2,220 帧 · 双音轨。</p><p>{time.strftime("%F %T")}　<a href="render.log">队列日志</a>　<a href="../v1361-review/index.html">审片</a></p>'+('<a href="index.html">查看成片</a>' if (r/'finish.done').exists() else ''))
    p.replace(r/'status.html')

def run():
    plan=prepare()
    stop=threading.Event()
    def update():
        while not stop.wait(10):status('三机补渲')
    status('同步场景')
    t=threading.Thread(target=update,daemon=True);t.start()
    try:dispatch(r,watch,plan)
    finally:stop.set();t.join()
    assert (r/'collected').exists()
    status('合成与全片校验')
    with (r/'assemble.log').open('a') as log:
        sp.run(['uv','run','--offline','--no-project','--with','numpy','--with','pillow','--with','opencv-python-headless','python','-u','tools/v1352_master.py','--v1362'],stdout=log,stderr=sp.STDOUT,check=True)
    assert (r/'finish.done').exists()
    status('技术校验完成，待视觉复审')

if __name__=='__main__':
    if sys.argv[1:] == ['check']:check()
    elif sys.argv[1:]==['run']:
        try:run()
        except BaseException:
            if r.exists() and not (r/'finish.done').exists():status('执行异常，请检查日志')
            raise
