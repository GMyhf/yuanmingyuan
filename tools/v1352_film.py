"""One-shot production supervisor for the reviewed full-frame V13.52 cut."""
from pathlib import Path
import hashlib,json,os,shutil,subprocess as sp,sys,threading,time
from v1352_pass2 import dispatch
from v1352_wide import keys,still
r=Path('out/v1352-film')
watch=Path('out/v1352-film-watch')
old=Path('out/v1351-film')
review=Path('out/v1352-repair-review')
def read(p):return json.loads(p.read_text())
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def write(p,data):
    tmp=p.with_suffix('.tmp')
    tmp.write_text(json.dumps(data,indent=2,ensure_ascii=False))
    tmp.replace(p)

def prepare():
    assert not r.exists() and not watch.exists()
    r.mkdir()
    plan=read(still/'plan.json')
    plan.update(root=str(r),production=True,parallel_small_shots=True)
    seeds=[];hashes={}
    for s,frames in keys.items():
        src=Path('out/v1352-repair') if s in (13,16) else still
        assert (src/'collected').exists() and Path(str(src)+'-motion/collected').exists()
        assert read(src/'snapshot.json')==read(Path(str(src)+'-motion/snapshot.json'))
        cfg=read(src/'plan.json')
        assert cfg['width']==3840 and cfg['samples']==64 and cfg['plan'][str(s)]==frames
        code=r/'code'/str(s)
        shutil.copytree(src/'code'/str(s),code,ignore=shutil.ignore_patterns('__pycache__'))
        for f,h in read(src/'snapshot.json').items():
            if f.startswith(f'code/{s}/'):hashes[f]=h
        plan['code_roots'][str(s)]=str(code)
        plan['plan'][str(s)]=list(range(210))
        dest=r/'3840'/str(s);dest.mkdir(parents=True)
        for f in frames:
            p=src/'3840'/str(s)/f'{f:04}.png'
            shutil.copy2(p,dest/p.name)
            seeds.append(dict(shot=s,frame=f,source=str(p),sha256=sha(p)))
    reuse={p:h for name in ('assembly-inputs.json','reuse-sha256.json') for p,h in read(old/name).items() if int(Path(p).parent.name) not in keys}
    assert len(reuse)==1206 and all(Path(p).is_file() for p in reuse)
    write(r/'reuse-sha256.json',reuse)
    write(r/'plan.json',plan)
    write(r/'seed-reuse.json',seeds)
    write(r/'snapshot.json',hashes)
    write(r/'approval.json',dict(visual_review='passed',decision='六段全幅及两处修订复核通过，按用户要求执行补渲合成验收，未授权自动发布',review=str(review),sheet=sha(review/'gate.jpg'),clip=sha(review/'V13.52-wide.mp4'),plan=sha(r/'plan.json'),snapshot=sha(r/'snapshot.json'),seeds=sha(r/'seed-reuse.json')))
    watch.mkdir()
    write(watch/'tasks.json',dict(roots=[str(r)],active_root=str(r),reason_when_unstarted='Synchronizing production snapshots and approved 4K frames'))
    check()
    return plan

def check():
    a=read(r/'approval.json')
    assert a['visual_review']=='passed' and a['sheet']==sha(review/'gate.jpg') and a['clip']==sha(review/'V13.52-wide.mp4')
    for key,name in [('plan','plan'),('snapshot','snapshot'),('seeds','seed-reuse')]:assert a[key]==sha(r/(name+'.json'))
    for f,h in read(r/'snapshot.json').items():assert sha(r/f)==h,f
    for row in read(r/'seed-reuse.json'):
        p=Path(row['source'])
        assert sha(r/'3840'/p.parent.name/p.name)==row['sha256']
    assert not (r/'collected').exists()

def status(stage):
    progress=read(r/'progress.json') if (r/'progress.json').exists() else {}
    n=1035 if (r/'collected').exists() else progress.get('synced_updated_frames',15)-15
    msg=f'V13.52 · {stage} · 新增已汇集 {n} / 1035'
    p=r/'status.tmp'
    p.write_text(f'<!doctype html><meta charset="utf-8"><meta http-equiv="refresh" content="20"><title>V13.52</title><style>body{{font:20px system-ui;margin:8%;background:#10201e;color:#f3e9d4}}progress{{width:100%}}a{{color:#bae0d1}}</style><h1>{msg}</h1><progress max="1035" value="{n}"></progress><p>复用 15 张已审静帧和 1,206 张原帧。目标 4K · 24fps · 2,220 帧 · 双音轨。</p><p>{time.strftime("%F %T")}　<a href="render.log">队列日志</a>　<a href="../v1352-repair-review/index.html">审片</a></p>'+('<a href="index.html">查看成片</a>' if (r/'finish.done').exists() else ''))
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
        sp.run(['uv','run','--offline','--no-project','--with','numpy','--with','pillow','--with','opencv-python-headless','python','-u','tools/v1352_master.py'],stdout=log,stderr=sp.STDOUT,check=True)
    assert (r/'finish.done').exists()
    status('验收完成，未发布')

if __name__=='__main__':
    if sys.argv[1:] == ['check']:check()
    elif sys.argv[1:]==['run']:
        try:run()
        except BaseException:
            if r.exists() and not (r/'finish.done').exists():status('执行异常，请检查日志')
            raise
