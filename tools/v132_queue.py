"""三机原场景审查队列；逐图唯一派发，20/60秒核对占用与回传。"""
from pathlib import Path
import subprocess as sp,json,time,queue,threading,shlex,fcntl
import sys
root=Path(sys.argv[1]) if len(sys.argv)>1 else Path('out/v132')
assert str(root) in ('out/v132','out/v133/before','out/v133/after','out/v134/before','out/v134/after','out/v134/detail','out/v135/before','out/v135/after','out/v136/before','out/v136/after','out/v136/final','out/v137/before','out/v137/after','out/v138/before','out/v138/after','out/v139/before','out/v139/after','out/v1310/before','out/v1310/after','out/v1314/before','out/v1314/after','out/v1315/before','out/v1317/before','out/v1317/after','out/v1318/before')
# V13.8 按用户要求三机并行、sulab 优先：不套用 V13.2 起的冷启动抑制，Mac 等 sulab worker 就绪后再补位。
V138=root.parent.name in ('v138','v139','v1310','v1314','v1315','v1317','v1318')
V138_GRACE=240          # sulab worker 未就绪时，Mac 最多等待的秒数
V138_GPU_WORKERS=2      # 同时最多两个 sulab 进程（V12.4 八进程曾出现内存压力）
V138_STUDIO_UTIL=60     # Studio 参与阈值（默认 35）；本轮要求三机都用
T0=time.monotonic();ready=set()
root.mkdir(exist_ok=True)
lock=(root/'queue.lock').open('w');fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
jobs={j['id']:j for j in json.loads((root/'views.json').read_text())}
done={i for i in jobs if (root/f'frames/{i}.png').exists() and (root/f'frames/{i}.json').exists()};pending=[i for i in jobs if i not in done]
hosts={'sulab':('sulabuser@100.100.56.83','yanhongfei/yuanmingyuan-v2','2200'),'max':('hfyan@100.75.220.69','ymy-cycles.C2DdBL',''),'studio':('','.','')}
workers={};events=queue.Queue();roots={};reservations={};owners=json.loads((root/'owners.json').read_text()) if (root/'owners.json').exists() else {};nextgpu=nextmac=0

def log(*a):print(time.strftime('%F %T'),*a,flush=True)
def command(h,text):
 host,folder,port=hosts[h]
 if not host:return ['sh','-c',text]
 return ['ssh','-T','-oBatchMode=yes','-oConnectTimeout=6','-oServerAliveInterval=15','-oServerAliveCountMax=3']+(['-p',port] if port else [])+[host,f'cd {folder} && '+text]
def read(h,text):return sp.check_output(command(h,text),text=True,timeout=15)
def reader(key,p):
 with (root/(key+'.log')).open('a') as out:
  for line in p.stdout:
   out.write(line);out.flush()
   if line.startswith('V132_PID '):roots[key]=int(line.split()[1])
   if line.startswith('READY '):events.put((key,'READY'))
   if line.startswith('FRAME_DONE '):events.put((key,line.split()[1]))
  events.put((key,None))
def launch(key,host,bus=None):
 if key.startswith('GPU-'):
  handle=(Path('out')/(key+'.lock')).open('a')
  try:fcntl.flock(handle,fcntl.LOCK_EX|fcntl.LOCK_NB)
  except BlockingIOError:handle.close();return
  reservations[key]=handle
 env=[]
 if host=='sulab':
  env=['VK_ICD_FILENAMES=/usr/share/vulkan/icd.d/nvidia_icd.json','MESA_VK_DEVICE_SELECT_FORCE_DEFAULT_DEVICE=1','DRI_PRIME=pci-'+bus.lower()[4:].replace(':','_').replace('.','_'),'CHROME=out/v130/toolchain/chrome-headless-shell-linux64/chrome-headless-shell']
  node='/home/sulabuser/.nvm/versions/node/v24.17.0/bin/node'
 else:node='/opt/homebrew/bin/node'
 args=(['nice','-n','12'] if host=='studio' else [])+['env',*env,node,str(root/'project/tools/v132_worker.mjs'),str(root)]
 p=sp.Popen(command(host,'echo V132_PID $$; exec '+shlex.join(args)),stdin=sp.PIPE,stdout=sp.PIPE,stderr=sp.STDOUT,text=True,bufsize=1)
 workers[key]={'process':p,'host':host,'frame':None,'stop':False,'started':time.monotonic()}
 threading.Thread(target=reader,args=(key,p),daemon=True).start();log('START',key,host)
def collect(h,i):
 if h=='studio':return
 host,folder,port=hosts[h];ssh='ssh -oConnectTimeout=6'+(' -p '+port if port else '')
 (root/'frames').mkdir(exist_ok=True)
 for ext in ('png','json'):
  sp.run(['rsync','-a','--timeout=90','-e',ssh,f'{host}:{folder}/{root}/frames/{i}.{ext}',str(root/'frames')+'/'],check=True)

def checkgpu():
 rows=read('sulab','nvidia-smi --query-gpu=uuid,pci.bus_id,memory.used,utilization.gpu --format=csv,noheader,nounits').splitlines()
 apps=read('sulab','nvidia-smi --query-compute-apps=gpu_uuid,pid --format=csv,noheader,nounits').splitlines()
 parents={int(a):int(b) for a,b in [s.split() for s in read('sulab','ps -eo pid=,ppid=').splitlines()]}
 own=set(roots.values())
 def ours(pid):
  seen=set()
  while pid and pid not in seen:
   if pid in own:return True
   seen.add(pid);pid=parents.get(pid,0)
  return False
 log('GPU',rows,'compute processes',apps)
 free=[]
 for row in rows:
  uid,bus,mem,util=row.split(', ');pids=[int(x.split(', ')[1]) for x in apps if x.startswith(uid)]
  external=[p for p in pids if not ours(p)]
  if uid in workers and external:workers[uid]['stop']=True;log('Yield after current frame',uid,external)
  if uid not in workers and not pids and int(mem)<500 and int(util)<5:free.append((uid,bus))
 return free

def checkmac(h):
 data=read(h,"sh -c 'ioreg -r -c IOAccelerator | grep -oE \"Device Utilization[^,]+\"; pgrep -fl \"[v]13[0-9]_worker|[c]ycles-render|[B]lender.*bake\" | grep -v \" ssh \" || true'")
 log(h,data.strip())
 import re
 loads=re.findall(r'Utilization %"=(\d+)',data)
 limit=V138_STUDIO_UTIL if (V138 and h=='studio') else 35
 return bool(loads) and max(map(int,loads))<limit and not re.search(r'v13[0-9]_worker|cycles-render|bake[.]py',data)

try:
 while pending or workers:
  now=time.monotonic();free=[];macs=[]
  if now>=nextgpu:
   nextgpu=now+20
   try:free=checkgpu()
   except Exception as e:log('GPU status UNKNOWN',repr(e))
   log('STATE','completed/synced',len(done),'pending',pending,'assigned',{k:v['frame'] for k,v in workers.items()})
  if now>=nextmac:
   nextmac=now+60
   for h in ('max','studio'):
    try:
     if checkmac(h) and h not in workers:macs.append(h)
    except Exception as e:log(h,'UNKNOWN',repr(e))
  if V138 and macs:
   gpu=[k for k in workers if k.startswith('GPU-')]
   # free 非空 = 本轮就要起 sulab worker；只按 workers 判断会让首轮抢跑（Mac 先把待算帧清空）
   if (gpu or free) and not any(k in ready for k in gpu) and now-T0<V138_GRACE:
    log('sulab first: hold',macs,'until a sulab worker reports READY');macs=[]
  if not V138 and len(pending)<=2 and not workers and 'max' in macs and done:
   log('TAIL REVIEW: M4 observed build 23s vs sulab 105s; assign remaining independent review to M4');free=[];macs=['max']
  if not V138 and 'max' in workers and pending and sum(2 if jobs[i].get('tour') else 7 for i in pending) < 180:
   if free:log('skip late sulab cold start: estimated warm M4 work',sum(2 if jobs[i].get('tour') else 7 for i in pending),'seconds < observed sulab build ~185s')
   free=[]
  if not V138 and not workers and pending and 'max' in macs and sum(2 if jobs[i].get("tour") else 7 for i in pending)<180 and root.parent.name in ('v133','v134','v135','v136','v137'):
   log('Review batch: observed sulab build 185–200s vs M4 ~21s; estimated workload below cold start. Skip unhelpful GPU cold start; keep all three machine checks.');free=[]
  for key,bus in free:
   if not pending:break
   if workers and len(pending)<=2:log(key,'skip startup: only',len(pending),'unclaimed views');continue
   if V138 and sum(1 for k in workers if k.startswith('GPU-'))>=V138_GPU_WORKERS:log(key,'v138 cap: keep at most',V138_GPU_WORKERS,'sulab workers');continue
   launch(key,'sulab',bus)
  for h in macs:
   if not pending:break
   if workers and len(pending)<=1:log(h,'skip startup: one unclaimed view');continue
   launch(h,h)
  for key,w in list(workers.items()):
   p=w['process']
   if w['frame'] is not None or p.stdin.closed:continue
   if w['stop'] or not pending:p.stdin.close();continue
   i=pending.pop(0);w['frame']=i;owners[i]=key
   (root/'owners.json').write_text(json.dumps(owners,indent=2))
   p.stdin.write(json.dumps(jobs[i])+'\n');p.stdin.flush();log('ASSIGN',i,key)
  try:key,i=events.get(timeout=.5)
  except queue.Empty:continue
  w=workers[key]
  if i=='READY':ready.add(key);log('READY',key);nextmac=0;continue
  if i is None:
   if w['frame'] is not None:raise RuntimeError(f'Worker {key} lost assigned {w["frame"]}; inspect remote before retry')
   w['process'].wait();del workers[key];roots.pop(key,None)
   if key in reservations:reservations.pop(key).close()
   continue
  assert i==w['frame'];collect(w['host'],i)
  assert (root/f'frames/{i}.png').exists() and (root/f'frames/{i}.json').exists()
  done.add(i);w['frame']=None
  (root/'owners.json').write_text(json.dumps(owners,indent=2)+'\n');log('DONE',i,key,'unique/synced',len(done),'/',len(jobs))
 assert done==set(jobs)
 (root/'collected').touch();log('COLLECTED',len(done))
finally:
 for handle in reservations.values():handle.close()
