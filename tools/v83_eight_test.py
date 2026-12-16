"""Run alongside three existing Cycles workers, using unused pre-roll only."""
import os,sys,subprocess as sp,time,threading,statistics
from pathlib import Path
root=Path('out/v83-eight')
root.mkdir(exist_ok=False)
def query(kind,fields):
    return [r.split(', ') for r in sp.check_output(['nvidia-smi','--query-'+kind+'='+fields,'--format=csv,noheader,nounits'],text=True).splitlines()]
cards={int(i):u for i,u in query('gpu','index,uuid') if int(i) in (1,2,3)}
expected={'1441256','1441257','1441258'}
def owners():
    return {uid:{pid for u,pid in apps if u==uid} for uid in cards.values()} if (apps:=query('compute-apps','gpu_uuid,pid')) else {}
orig=owners()
assert len(cards)==3 and set.union(*orig.values())==expected and all(len(s)==1 for s in orig.values())
def log(*args):print(time.strftime('%F %T'),*args,flush=True)
stop=threading.Event()
def worker(i,uid):
    time.sleep((i-1)*3)
    if stop.is_set() or owners()[uid]!=orig[uid]:return
    env=dict(os.environ,YMY_V83=str(root),YMY_V4='1',YMY_V5='1',YMY_V6='1',YMY_V7_SAMPLE='0',YMY_FIXES='1',YMY_V8='1',YMY_V81='1',YMY_V82='1',CYCLES_DEVICE='GPU',CUDA_VISIBLE_DEVICES=uid)
    p=sp.Popen(['taskset','-c',','.join(map(str,groups[i+2])),sys.executable,'-u','tools/cycles-render.py','9','3840','48','--queue'],env=env,stdin=sp.PIPE,stdout=sp.PIPE,stderr=sp.STDOUT,text=True)
    active[p.pid]=groups[i+2]
    log('start',i,p.pid,groups[i+2])
    try:
        with (root/f'{i}.log').open('w') as f:
            for frame in range(80+i,93,3):
                if stop.is_set() or owners().get(uid,set())-{str(p.pid)}!=orig[uid]:break
                start=time.monotonic()
                p.stdin.write(str(frame)+'\n');p.stdin.flush()
                for line in p.stdout:
                    f.write(line);f.flush()
                    if line.strip()==f'FRAME_DONE {frame}':break
                else:raise RuntimeError(i)
                log('done',i,frame,round(time.monotonic()-start,2))
    finally:
        p.stdin.close()
        p.wait()
        active.pop(p.pid,None)
        log('end',i)
# Three groups per socket; 20 cores plus four SMT siblings per socket.
groups=[]
for n in (0,20):
    for group in (list(range(7))+[47],list(range(7,14))+[54],list(range(14,20))+[40,51]):
        groups.append([v+n for v in group])
assert len(set(sum(groups,[])))==48
active={int(next(iter(orig[uid]))):groups[i-1] for i,uid in cards.items()}
original=dict(active)
def tids(pid):
    return [int(t.name) for t in Path(f'/proc/{pid}/task').glob('[0-9]*')]
def pin(pid,cpus):
    for tid in tids(pid):
        try:
            if os.sched_getaffinity(tid)!=set(cpus):os.sched_setaffinity(tid,cpus)
            assert os.sched_getaffinity(tid)==set(cpus)
        except ProcessLookupError:pass
full=set(range(80))
for pid in original:
    assert b'tools/cycles-render.py\x009\x003840\x0048' in Path(f'/proc/{pid}/cmdline').read_bytes()
    assert all(os.sched_getaffinity(t)==full for t in tids(pid))
import signal
signal.signal(signal.SIGHUP,lambda *a:stop.set())
signal.signal(signal.SIGTERM,lambda *a:stop.set())
threads=[threading.Thread(target=worker,args=x) for x in cards.items()]
try:
    for pid,mask in original.items():
        pin(pid,mask)
        log('pinned',pid,mask)
    for t in threads:t.start()
    while any(t.is_alive() for t in threads):
        try:
            for pid,mask in list(active.items()):pin(pid,mask)
            stats=query('gpu','index,utilization.gpu,memory.used')
            log('sample',*[','.join(r) for r in stats],Path('/proc/loadavg').read_text().split()[0],len(active))
            if any(int(m)>30000 for i,v,m in stats if int(i) in cards):stop.set()
        except Exception as exc:log('stop',exc);stop.set()
        time.sleep(2)
finally:
    stop.set()
    for pid in original:
        pin(pid,full)
        log('restored',pid)
