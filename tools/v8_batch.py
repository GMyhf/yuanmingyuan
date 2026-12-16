"""Five independent native 4K renders. Only claim an idle GPU."""
from pathlib import Path
import subprocess as sp, sys, os, time, fcntl
root=Path('out/v8')
root.mkdir(parents=True,exist_ok=True)
role=sys.argv[1]
lock=(root/(role+'.lock')).open('w')
fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
frames={9:264,17:126,13:156,92:168,5:162}
pending=[s for s in {'sulab':[9,17,5],'max':[13],'studio':[92]}[role] if not (root/'3840'/str(s)/f'{frames[s]:04}.png').exists()]
jobs={}
def idle():
    if role!='sulab': return [role]
    def query(k,f):
        return [l.split(', ') for l in sp.check_output(['nvidia-smi','--query-'+k+'='+f,'--format=csv,noheader,nounits'],text=True).splitlines()]
    used={u for u,p in query('compute-apps','gpu_uuid,pid')}
    return [u for u,m,v in query('gpu','uuid,memory.used,utilization.gpu') if u not in used and int(m)<500 and int(v)<5]
failed=[]
while pending or jobs:
    for uid,(s,p) in list(jobs.items()):
        if p.poll() is not None:
            print('exit',s,p.returncode)
            if p.returncode: failed.append(s)
            del jobs[uid]
    if pending or jobs:
        for uid in idle():
            if uid in jobs or not pending: continue
            s=pending.pop(0)
            env=dict(os.environ,YMY_V4='1',YMY_V5='1',YMY_V6=str(int(s in (9,13,17))),YMY_V7_SAMPLE=str(int(s==17)),YMY_FIXES='1',YMY_V8='1',CYCLES_DEVICE='GPU')
            if role=='sulab': env['CUDA_VISIBLE_DEVICES']=uid
            script='study' if s==92 else 'render'
            print('start',uid,s)
            jobs[uid]=(s,sp.Popen([sys.executable,'-u','tools/cycles-'+script+'.py',str(s),'3840','48',str(frames[s])],env=env))
        time.sleep(20 if pending else 3)
if failed: raise RuntimeError(failed)
