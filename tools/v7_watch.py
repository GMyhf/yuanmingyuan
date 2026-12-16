"""One launchd tick. Count originals only; check the collector separately."""
import concurrent.futures as cf
import datetime, json, subprocess as sp
from pathlib import Path

state = Path('out/v7-film')
hosts = {
    'sulab': (['-p','2200','sulabuser@100.100.56.83'], 'yanhongfei/yuanmingyuan-v2', 0,126,29),
    'max': (['hfyan@100.75.220.69'], 'ymy-cycles.C2DdBL',126,182,14),
    'studio': ([], '.',182,204,34),
}
probe = r'''
import json, re, subprocess as sp, sys
from pathlib import Path
name, lo, hi = sys.argv[1:]
def read(*args):
    return sp.check_output(args,text=True,timeout=8)
root=Path('out/v7-film/3840/8')
files={int(p.stem):p.stat().st_mtime for p in root.glob('[0-9][0-9][0-9][0-9].png') if p.stat().st_size}
times=sorted(t for i,t in files.items() if int(lo)<=i<int(hi))[-12:]
ps=read('ps','-axo','pid,command')
workers={line.split()[0] for line in ps.splitlines() if 'tools/cycles-render.py 8 3840 32' in line}
if name=='sulab':
    def gpu(kind,fields):
        return [x.split(', ') for x in read('nvidia-smi','--query-'+kind+'='+fields,'--format=csv,noheader,nounits').splitlines()]
    owners=gpu('compute-apps','gpu_uuid,pid')
    busy={uid for uid,pid in owners}
    idle=[i for i,u,m,v in gpu('gpu','index,uuid,memory.used,utilization.gpu') if u not in busy and int(m)<500 and int(v)<5]
    workers &= {pid for u,pid in owners}
    util=None
else:
    util=max(map(int,re.findall(r'"Device Utilization %"=(\d+)',read('/usr/sbin/ioreg','-r','-c','IOAccelerator'))), default=None)
    idle=[name] if not workers and util is not None and util<15 else []
flag={'sulab':'SULAB_DONE','max':'MAX_8_DONE','studio':'STUDIO_8_DONE'}[name]
ready=(root.parent/flag).exists()
tail=sum(i in files for i in range(204,210))
rate=(times[-1]-times[0])/(len(times)-1) if len(times)>1 else None
print(json.dumps(dict(ready=ready,tail=tail,done=sum(int(lo)<=i<int(hi) for i in files), workers=len(workers), idle=idle, util=util, seconds=round(rate,2) if rate else None, synced=len(set(files)&set(range(210))) if name=='max' else None)))
'''
def collect(name):
    host,folder,lo,hi,_=hosts[name]
    cmd=['python3','-',name,str(lo),str(hi)]
    if host:
        cmd=['/usr/bin/ssh','-oBatchMode=yes','-oConnectTimeout=6',*host,'cd '+folder+' && '+' '.join(cmd)]
    return json.loads(sp.check_output(cmd,input=probe,text=True,timeout=22))

def tick():
    if (state/'watch.done').exists():
        return
    stamp=datetime.datetime.now().isoformat(timespec='seconds')
    with cf.ThreadPoolExecutor(3) as pool:
        jobs={n:pool.submit(collect,n) for n in hosts}
        report={n:j.result() for n,j in jobs.items()}
    claim=state/'tail.owner'
    owner=claim.read_text().strip() if claim.exists() else None
    for n,d in report.items():
        _,_,lo,hi,base=hosts[n]
        d['left']=hi-lo-d['done']
        d['eta']=round(d['left']*(d['seconds'] or base))
    free=[n for n,d in report.items() if d['ready'] and d['idle'] and not d['left'] and not d['workers']]
    decision='all assigned; six tail frames reserved'
    if report['max']['synced']==210:
        decision='complete'
        (state/'watch.done').write_text(stamp)
    elif owner:
        decision=f'tail assigned to {owner}: {report[owner]["tail"]}/6; other frames already dispatched'
    elif free:
        # One durable owner, even if SSH breaks after starting the command.
        # Prefer sulab when free, then M4. Studio is the final fallback.
        best=free[0]
        if best=='studio' and 0<report['max']['eta']<95:
            decision='M4 expected sooner including startup'
        else:
            with claim.open('x') as f:
                f.write(best)
            host,folder,*_=hosts[best]
            if best=='sulab':
                cmd='~/.conda/envs/yanhongfei_yuanmingyuan_v2/bin/python -u tools/v4_queue.py --v7 --tail'
            else:
                cmd='/usr/bin/caffeinate -i '+('nice -n 12 out/studio-env/bin/python' if best=='studio' else '.venv/bin/python')+' -u tools/v7_mac.py '+best+' --haiyan --tail'
            script='cd '+folder+' || exit 1\nnohup '+cmd+' >>v7-tail.log 2>&1 </dev/null &\necho $!'
            if host:
                pid=sp.check_output(['/usr/bin/ssh','-oBatchMode=yes','-oConnectTimeout=6',*host,script],text=True,timeout=16)
            else:
                pid=sp.check_output(['/bin/bash','-c',script],text=True)
            decision=f'dispatched 204-209 to {best}, pid {pid.strip()}'
    print(stamp,json.dumps(report),decision,flush=True)

if __name__=='__main__':
    tick()
