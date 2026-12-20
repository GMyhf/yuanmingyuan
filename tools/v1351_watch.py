"""Independent 20/60-second read-only monitor across preparation and render queues."""
from pathlib import Path
import subprocess as sp,threading,time,json,fcntl,os
root=Path(os.environ.get('YMY_WATCH_ROOT','out/v1351-watch'));assert not (root/'stop').exists();lock=(root/'lock').open('w');fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB);(root/'pid').write_text(str(os.getpid()))
hosts={'sulab':(['ssh','-oBatchMode=yes','-oConnectTimeout=6','sulab','cd yanhongfei/yuanmingyuan-v2 && python3 -'],20),'max':(['ssh','-oBatchMode=yes','-oConnectTimeout=6','hfyan@100.75.220.69','cd ymy-cycles.C2DdBL && python3 -'],60),'studio':(['python3','-'],60)}
script='''import json,subprocess as s,os
from pathlib import Path
cfg=CONFIG
own=[]
roots={code for plan in cfg['plans'].values() for code in plan.get('code_roots',{}).values()}
for line in s.check_output(['ps','-eo','pid,rss,args'],text=True).splitlines():
 p=line.split(None,2)
 if len(p)==3 and '/cycles-' in p[2] and (any(code+'/cycles-' in p[2] for code in roots) or any(name+'/code/cycles-' in p[2] for name in cfg['roots'])) and 'python' in p[2].split()[0].lower():own.append({'pid':int(p[0]),'rss_kib':int(p[1]),'command':p[2]})
frames={}
for name,d in cfg['plans'].items():
 width=d['width'];frames[name]=sum((Path(name)/str(width)/shot/f'{f:04}.png').exists() for shot,fs in d['plan'].items() for f in fs)
result={'own_workers':own,'frames_on_host':frames}
if HOST=='sulab':
 result['gpu']=s.check_output(['nvidia-smi','--query-gpu=uuid,memory.used,utilization.gpu','--format=csv,noheader'],text=True).splitlines();result['compute_pids']=s.check_output(['nvidia-smi','--query-compute-apps=gpu_uuid,pid','--format=csv,noheader'],text=True).splitlines();result['memory']=[x for x in Path('/proc/meminfo').read_text().splitlines() if x.startswith(('MemAvailable:','MemTotal:'))]
else:
 raw=s.check_output(['ioreg','-r','-c','IOAccelerator'],text=True);result['gpu']=[x.strip() for x in raw.splitlines() if 'Device Utilization %' in x]
print(json.dumps(result))
'''
def watch(host,cmd,interval):
 while not (root/'stop').exists():
  start=time.monotonic();cfg=json.loads((root/'tasks.json').read_text());cfg['plans']={name:json.loads((Path(name)/'plan.json').read_text()) for name in cfg['roots'] if (Path(name)/'plan.json').exists()};body=script.replace('CONFIG',repr(cfg)).replace('HOST',repr(host));record={'time':time.strftime('%F %T'),'host':host,'interval_seconds':interval}
  try:
   p=sp.run(cmd,input=body,text=True,capture_output=True,timeout=18);assert p.returncode==0,p.stderr[-500:];record.update(json.loads(p.stdout));record['connected']=True
  except Exception as e:record.update(connected=False,error=str(e),note='Unknown state, never counted as idle.')
  active=Path(cfg['active_root']);record['active_phase']='collected' if (active/'collected').exists() else 'rendering' if (active/'started').exists() else 'preparing';record['reason_when_unstarted']=cfg['reason_when_unstarted']
  temp=root/f'{host}.tmp';temp.write_text(json.dumps(record,indent=2));temp.replace(root/f'{host}.json');print(record['time'],host,record['connected'],record['active_phase'],record.get('frames_on_host',{}),flush=True)
  while time.monotonic()-start<interval and not (root/'stop').exists():time.sleep(min(1,max(0,interval-(time.monotonic()-start))))
threads=[threading.Thread(target=watch,args=(h,*row),daemon=True) for h,row in hosts.items()]
for t in threads:t.start()
while not (root/'stop').exists():time.sleep(1)
for t in threads:t.join(timeout=20)
(root/'done').touch()
