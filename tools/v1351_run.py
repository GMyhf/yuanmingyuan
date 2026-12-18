"""One-shot durable supervisor: render -> assemble -> verify. No publishing."""
from pathlib import Path
import os,sys,json,subprocess as sp,time,fcntl,datetime,html,traceback
ROOT=Path('/Users/hfyan/git/yuanmingyuan');os.chdir(ROOT)
r=Path('out/v1351-film');r.mkdir(exist_ok=True)
lock=(r/'run.lock').open('a');fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
assert (r/'prepared.done').exists()
if (r/'run.started').exists():raise SystemExit('Run already started: verify old workers and sync frames before any recovery')
sp.run([sys.executable,'tools/v1351_film.py','check'],check=True)
(r/'run.started').write_text(datetime.datetime.now().astimezone().isoformat())
(r/'supervisor.pid').write_text(str(os.getpid()))
pre=json.loads((r/'preflight.json').read_text());started=time.time()
def status(stage,detail=''):
    try:progress=json.loads((r/'progress.json').read_text())
    except (OSError,ValueError):progress={}
    completed=1674 if (r/'collected').exists() else progress.get('synced_updated_frames',386)
    new=max(0,completed-386);workers=progress.get('workers',{}) if stage=='rendering' else {}
    data={'stage':stage,'detail':detail,'updated':datetime.datetime.now().astimezone().isoformat(),'new_rendered':new,'new_required':1288,'reviewed_4k_reused':386,'unchanged_source_frames':582,'updated_total':completed,'updated_required':1674,'workers':workers,'elapsed_seconds':round(time.time()-started),'published':False}
    tmp=r/'status.json.tmp';tmp.write_text(json.dumps(data,ensure_ascii=False,indent=2));tmp.replace(r/'status.json')
    names={'rendering':'三机渲染中','assembling':'M4 Max合成与音轨校验','validating':'Studio回传校验','complete':'已完成，未发布','needs-recovery':'需要核对后恢复'}
    cards=''.join(f'<li>{html.escape(k)}：镜头 {w["shot"]}，帧 {w["frame"]}</li>' for k,w in workers.items())
    ready='<p><a href="index.html">查看4K正片及校验</a></p>' if stage=='complete' else ''
    text=f'''<!doctype html><meta charset="utf-8"><meta http-equiv="refresh" content="30"><meta name="viewport" content="width=device-width"><title>V13.51 生产状态</title><style>body{{max-width:1000px;margin:40px auto;padding:24px;font:18px/1.8 system-ui;background:#f2efe6;color:#273d32}}progress{{width:100%;height:28px}}a{{color:#176277}}</style><h1>V13.51 · {names.get(stage,stage)}</h1><p>新增渲染 {new} / 1288；另复用386张已审4K样片及582张既有源帧。</p><progress value="{new}" max="1288"></progress><p>最终3840×2160 · 24fps · 2220帧 · 92.5秒 · 原双音轨。</p><ul>{cards}</ul><p>{html.escape(detail)}</p><p>更新时间：{data['updated']}。sulab每20秒、两Mac每60秒检查，空闲N卡优先；原RAM保护保留。满帧后自动合成、校验和回传；不发布release。</p>{ready}<p><a href="render.log">渲染日志</a> · <a href="status.json">状态JSON</a> · <a href="approval.json">本轮执行授权</a></p>'''
    tmp=r/'status.html.tmp';tmp.write_text(text);tmp.replace(r/'status.html')
    if not (r/'index.html').exists():(r/'index.html').write_text('<!doctype html><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=status.html"><a href="status.html">查看生产进度</a>')
    return data

def execute(stage,cmd,logname,errname=None):
    status(stage);print(datetime.datetime.now().isoformat(),stage,flush=True)
    with (r/logname).open('a') as out:
        err=(r/errname).open('a') if errname else out
        try:
            p=sp.Popen(cmd,stdout=out,stderr=err)
            (r/f'{stage}.pid').write_text(str(p.pid))
            while p.poll() is None:
                status(stage);time.sleep(5)
            if p.returncode:raise RuntimeError(f'{stage} exited {p.returncode}; see {logname}')
        finally:
            if err is not out:err.close()
    status(stage)
try:
    execute('rendering',[sys.executable,'-u','tools/v83_queue.py','--review',str(r/'plan.json')],'render.log','render.err')
    assert (r/'collected').exists()
    (r/'watch/stop').touch()
    execute('assembling',[sys.executable,'-u',str(ROOT/'tools/v1351_assemble.py')],'assemble.log')
    execute('validating',['/opt/homebrew/bin/uv','run','--offline','--no-project','--with','pillow','--with','numpy','python','-u',str(ROOT/'tools/v1351_finish.py')],'finish.log')
    assert (r/'finish.done').exists();status('complete','影片与双音轨已完成校验，未发布。');print('PRODUCTION_COMPLETE',flush=True)
except BaseException as exc:
    status('needs-recovery',str(exc));(r/'failure.json').write_text(json.dumps({'error':str(exc),'time':datetime.datetime.now().astimezone().isoformat(),'automatic_restart':False,'reason':'Verify worker exit and existing files before resuming'},indent=2));traceback.print_exc();raise
