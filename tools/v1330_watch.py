"""Independent 60-second three-machine checks for nested per-shot production snapshots."""
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
import subprocess as sp,json,time,fcntl,re,datetime
r=Path('/Users/hfyan/git/yuanmingyuan/out/v1330-film');project=r.parents[1]
lock=(r/'watch.lock').open('a');fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
plan=json.loads((r/'plan.json').read_text());wanted={(s,f) for s,fs in plan['plan'].items() for f in fs}
program=r'''from pathlib import Path
import subprocess as sp,json,re,sys
rows=[]
for line in sp.check_output(['ps','-eo','pid=,ppid=,pcpu=,rss=,args='],text=True).splitlines():
    bits=line.split(None,4)
    if len(bits)!=5:continue
    argv=bits[4];prog=argv.split(None,1)[0]
    if 'python' in prog.lower() and 'out/v1330-film/code/' in argv and '/cycles-' in argv:
        rows.append({'pid':int(bits[0]),'ppid':int(bits[1]),'cpu_percent':float(bits[2]),'rss_kib':int(bits[3]),'command':argv})
base=Path('out/v1330-film/3840')
frames={p.name:sorted(int(f.stem) for f in p.glob('*.png') if f.stem.isdigit()) for p in base.iterdir() if p.is_dir()}
if sys.platform=='darwin':
    raw=sp.check_output(['ioreg','-r','-c','IOAccelerator'],text=True)
    gpu={'metal_utilization_percent':list(map(int,re.findall(r'Utilization %"=(\d+)',raw)))}
else:
    gpu={'cards':sp.check_output(['nvidia-smi','--query-gpu=uuid,memory.used,utilization.gpu','--format=csv,noheader,nounits'],text=True).splitlines(),'compute_processes':sp.check_output(['nvidia-smi','--query-compute-apps=gpu_uuid,pid,used_memory','--format=csv,noheader,nounits'],text=True).splitlines(),'meminfo':{k:v.strip() for k,v in (x.split(':',1) for x in Path('/proc/meminfo').read_text().splitlines()) if k in ('MemAvailable','MemTotal')}}
print(json.dumps({'processes':rows,'frames':frames,'gpu':gpu}))
'''
hosts={'sulab':['ssh','-T','-oBatchMode=yes','-oConnectTimeout=8','-p','2200','sulabuser@100.100.56.83','cd yanhongfei/yuanmingyuan-v2 && ~/.conda/envs/yanhongfei_yuanmingyuan_v2/bin/python -'],'max':['ssh','-T','-oBatchMode=yes','-oConnectTimeout=8','hfyan@100.75.220.69','cd ymy-cycles.C2DdBL && .venv/bin/python -'],'studio':['/opt/homebrew/bin/python3','-']}
def check(item):
    name,cmd=item
    try:
        p=sp.run(cmd,input=program,cwd=project,text=True,capture_output=True,timeout=30)
        if p.returncode:raise RuntimeError(p.stderr[-500:])
        return name,{'known':True,**json.loads(p.stdout)}
    except Exception as e:return name,{'known':False,'error':str(e)}
while True:
    start=time.monotonic()
    with ThreadPoolExecutor(3) as ex:data=dict(ex.map(check,hosts.items()))
    union=set()
    for d in data.values():
        if d['known']:union|={(s,f) for s,fs in d['frames'].items() for f in fs}&wanted
    local={(s,f) for s,fs in data.get('studio',{}).get('frames',{}).items() for f in fs}&wanted
    result={'time':datetime.datetime.now().astimezone().isoformat(),'machines':data,'unique_updated_frames_union':len(union),'collected_updated_frames':len(local),'awaiting_sync':len(union-local),'reused_seed_frames':8,'scheduler_reason':'Existing queue dispatches free NVIDIA cards first, with the configured two-worker/RAM limit; no duplicate assignment by this checker.'}
    tmp=r/'watch.json.tmp';tmp.write_text(json.dumps(result,ensure_ascii=False,indent=2));tmp.replace(r/'watch.json')
    with (r/'watch.log').open('a') as f:f.write(json.dumps(result,ensure_ascii=False)+'\n')
    if all(d['known'] and not d['processes'] for d in data.values()) and ((r/'collected').exists() or (r/'failure.json').exists()):
        (r/'watch.done').write_text(result['time']);break
    time.sleep(max(0,60-(time.monotonic()-start)))
