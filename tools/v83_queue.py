"""Studio owns all unclaimed frames. One in-flight frame per worker, no speculative copies."""
import subprocess as sp,sys,time,os,re,threading,queue,fcntl,shlex,json,statistics
from pathlib import Path
boat='--v91-boat' in sys.argv
desk='--desk' in sys.argv
review=json.loads(Path(sys.argv[sys.argv.index('--review')+1]).read_text()) if '--review' in sys.argv else None
film2='--film2' in sys.argv or review is not None
fuhai='--fuhai' in sys.argv
haiyanmotion='--haiyan-motion' in sys.argv
haiyan=haiyanmotion or '--haiyan' in sys.argv
final101='--v101-final' in sys.argv
v104='--v104' in sys.argv
motion112='--v112-motion' in sys.argv
stag122='--v122-stag' in sys.argv
muzzle='--v1215-muzzle' in sys.argv
control1221='--v1221-control' in sys.argv
v1221=control1221 or '--v1221' in sys.argv
narrow1220='--v1220-radius10' in sys.argv
v1220=narrow1220 or '--v1220' in sys.argv
previewc1219='--v1219-c-preview' in sys.argv
preview1219=previewc1219 or '--v1219-preview' in sys.argv
v1219=v1221 or v1220 or preview1219 or '--v1219' in sys.argv
still1218='--v1218-still' in sys.argv
v1218=v1219 or still1218 or '--v1218' in sys.argv
still1217='--v1217-still' in sys.argv
final1217='--v1217-final' in sys.argv
v1217=v1218 or still1217 or final1217 or '--v1217' in sys.argv
final1216='--v1216-final' in sys.argv
v1216=v1217 or final1216 or '--v1216' in sys.argv
v1215=v1216 or muzzle or '--v1215' in sys.argv
v1214=v1215 or '--v1214' in sys.argv
v1213=v1214 or '--v1213' in sys.argv
v1212=v1213 or '--v1212' in sys.argv
v1211=v1212 or '--v1211' in sys.argv
v1210=v1211 or '--v1210' in sys.argv
v129=v1210 or '--v129' in sys.argv
contact='--v129-water' in sys.argv
v128=contact or v129 or '--v128' in sys.argv
v127=v128 or '--v127' in sys.argv
v126=(v128 and not v129) or '--v126' in sys.argv
v125=v127 or v126 or '--v125' in sys.argv
v124=v125 or '--v124' in sys.argv
v123=v124 or '--v123' in sys.argv
v122=v123 or stag122 or '--v122' in sys.argv
v121=v122 or '--v121' in sys.argv
v112=v121 or motion112 or '--v112' in sys.argv
motion111=motion112 or '--v111-motion' in sys.argv
lawn='--v111-lawn' in sys.argv
v111=v112 or lawn or motion111 or '--v111' in sys.argv
motion11=motion111 or '--v11-motion' in sys.argv
plants11='--v11-plants' in sys.argv
v11=v111 or plants11 or motion11 or '--v11' in sys.argv
motion109=motion11 or '--v109-motion' in sys.argv
v109=v11 or motion109 or '--v109' in sys.argv
motion108=motion109 or '--v108-motion' in sys.argv
v108=v109 or motion108 or '--v108' in sys.argv
motion107=motion108 or '--v107-motion' in sys.argv
v107=v108 or motion107 or '--v107' in sys.argv
motion106=motion107 or '--v106-motion' in sys.argv
v106=v107 or motion106 or '--v106' in sys.argv
motion105=motion106 or '--v105-motion' in sys.argv
v105=v106 or motion105 or '--v105' in sys.argv
motion103=motion105 or '--v103-motion' in sys.argv
v103=v105 or motion103 or '--v103' in sys.argv
motion102=motion103 or '--v102-motion' in sys.argv
v102=v103 or motion102 or '--v102' in sys.argv
v101=v104 or v102 or final101 or '--v101' in sys.argv
v10=v101 or '--v10' in sys.argv
v92=v10 or '--v92' in sys.argv
v91=v92 or boat or '--v91' in sys.argv
v9=v91 or '--v9' in sys.argv
film=v9 or '--film' in sys.argv or film2
root=Path(os.environ.get('YMY_FILM2_ROOT','out/v1326') if film2 else os.environ.get('YMY_DESK_ROOT','out/v1325') if desk else os.environ.get('YMY_FUHAI_ROOT','out/v1321') if fuhai else 'out/v1320' if haiyanmotion else 'out/v1319' if haiyan else 'out/v1221-control' if control1221 else 'out/v1221' if v1221 else 'out/v1220-radius10' if narrow1220 else 'out/v1220' if v1220 else 'out/v1219-c-preview' if previewc1219 else 'out/v1219-a-preview' if preview1219 else 'out/v1219' if v1219 else 'out/v1218-still' if still1218 else 'out/v1218' if v1218 else 'out/v1217-still' if still1217 else 'out/v1217-final' if final1217 else 'out/v1217' if v1217 else 'out/v1216-final' if final1216 else 'out/v1216' if v1216 else 'out/v1215-muzzle' if muzzle else 'out/v1215' if v1215 else 'out/v1214' if v1214 else 'out/v1213' if v1213 else 'out/v1212' if v1212 else 'out/v1211' if v1211 else 'out/v1210' if v1210 else 'out/v129-water' if contact else 'out/v129' if v129 else 'out/v128' if v128 else 'out/v127' if v127 else 'out/v126' if v126 else 'out/v125' if v125 else 'out/v124' if v124 else 'out/v123' if v123 else 'out/v122-stag' if stag122 else 'out/v122' if v122 else 'out/v121' if v121 else 'out/v112-motion' if motion112 else 'out/v112' if v112 else 'out/v111-lawn' if lawn else 'out/v111-motion' if motion111 else 'out/v111' if v111 else 'out/v11-plants' if plants11 else 'out/v11-motion' if motion11 else 'out/v11' if v11 else 'out/v109-motion' if motion109 else 'out/v109' if v109 else 'out/v108-motion' if motion108 else 'out/v108' if v108 else 'out/v107-motion' if motion107 else 'out/v107' if v107 else 'out/v106-motion' if motion106 else 'out/v106' if v106 else 'out/v105-motion' if motion105 else 'out/v105' if v105 else 'out/v104' if v104 else 'out/v103-motion' if motion103 else 'out/v103' if v103 else 'out/v102-motion' if motion102 else 'out/v102' if v102 else 'out/v101-final' if final101 else 'out/v101' if v101 else 'out/v10' if v10 else 'out/v92' if v92 else 'out/v91-boat' if boat else 'out/v91' if v91 else 'out/v9' if v9 else 'out/v83-film' if film else 'out/v83-reach' if '--reach' in sys.argv else 'out/v83-motion')
width=3840 if film2 else 3840 if desk else 3840 if fuhai else 1280 if haiyanmotion else 3840 if haiyan else 3840 if still1218 else 1280 if v1217 and not still1217 else 3840 if v125 else 1280 if v124 or v104 or motion102 else 3840 if film else 1280
plan={9:range(108,336),8:range(210),17:range(210),13:range(210),16:range(210),92:range(210),5:range(210)} if film else {13:range(120,192),16:range(24,96)}
if film2:plan={8:range(210),17:range(210),13:range(210),16:range(210),5:range(210),4:range(210),11:range(204),91:range(210),92:range(210)}
elif desk:plan={91:[54,105,168],92:[36,105,168]}
elif fuhai:plan={13:[54,105,168]}
elif haiyanmotion:plan={17:range(63,111)}
elif haiyan:plan={8:[118,168],17:[63,126,189]}
elif v1220:plan={9:[307,323,339]}
elif v1219:plan={9:[330,345] if preview1219 else range(300,348)}
elif v1218:plan={9:[345] if still1218 else range(300,348)}
elif v1217:plan={9:[345] if still1217 else range(300,348)}
elif v1216:plan={9:[345,346,300]}
elif muzzle:plan={9:[345]}
elif v1215:plan={9:[300,344,345,346]}
elif v1214:plan={9:[300,346,347,395]}
elif v1213:plan={9:range(300,396)}
elif v1212:plan={9:[300,348,395]}
elif v1211:plan={9:range(300,396)}
elif v1210:plan={9:range(300,348)}
elif contact:plan={9:[348,395]}
elif v129:plan={9:range(300,444)}
elif v126:plan={9:[300,348,395]}
elif v124:plan={9:range(300,396)}
elif stag122:plan={9:[108]}
elif v104:plan={9:range(1,65)}
elif motion102:plan={9:range(300,348)}
elif lawn:plan={9:[108]}
elif plants11:plan={9:[180]}
elif v101:plan={9:[108,180,264]}
elif v10:plan={9:[264],8:[144],92:[168],5:[162]}
elif v92:plan={13:[156],92:[168],16:[54],5:[162]}
elif boat:plan={16:[54]}
elif v9:plan={9:[264],17:[126],13:[156],92:[168],16:[54],5:[162]}
elif '--reach' in sys.argv:plan={16:range(24,96)}
if review:
    root=Path(review['root'])
    assert str(root).startswith(('out/v1327','out/v1328','out/v1329','out/v1330-film','out/v1331','out/v1332','out/v1333','out/v1334','out/v1335','out/v1336','out/v1337','out/v1338','out/v1339','out/v1340','out/v1341','out/v1342','out/v1343','out/v1344','out/v1345','out/v1346','out/v1347','out/v1348','out/v1349','out/v1350','out/v1351-','out/v1352-','out/v1353-','out/v1354-','out/v1355-','out/v1356-','out/v1357-','out/v1358-','out/v1359-','out/v1360-','out/v1362-full','out/v140-'))
    if review.get('production'):
        if root==Path('out/v1362-full'):
            assert review==json.loads((root/'plan.json').read_text())
            sp.run([sys.executable,'tools/v1362_film.py','check'],check=True)
        elif root==Path('out/v1355-film'):
            assert review==json.loads((root/'plan.json').read_text())
            sp.run([sys.executable,'tools/v1355_film.py','check'],check=True)
        elif root==Path('out/v1352-film'):
            assert review==json.loads((root/'plan.json').read_text())
            sp.run([sys.executable,'tools/v1352_film.py','check'],check=True)
        elif root==Path('out/v1351-film'):
            assert review==json.loads((root/'plan.json').read_text())
            sp.run([sys.executable,'tools/v1351_film.py','check'],check=True)
        else:
            sp.run([sys.executable,'tools/v1327_gate.py',review['approval_root']],check=True)
    width=int(review['width'])
    plan={int(k):v for k,v in review['plan'].items()}
base=root/str(width)
base.mkdir(parents=True,exist_ok=True)
lock=(root/'lock').open('w')
fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
if review:(root/'started').touch()
hosts={'sulab':('sulabuser@100.100.56.83','yanhongfei/yuanmingyuan-v2','~/.conda/envs/yanhongfei_yuanmingyuan_v2/bin/python'),
       'max':('hfyan@100.75.220.69','ymy-cycles.C2DdBL','.venv/bin/python'),
       'studio':('','.','nice -n 12 out/studio-env/bin/python')}
def command(h,c):
    host,folder,_=hosts[h]
    if not host:return ['sh','-c','exec '+c]
    return ['ssh','-T','-oBatchMode=yes','-oConnectTimeout=6','-oServerAliveInterval=10','-oServerAliveCountMax=3']+(['-p','2200'] if h=='sulab' else [])+[host,'cd '+folder+' && exec '+c]
def read(h,c):
    return sp.check_output(command(h,c),timeout=12,text=True)
def log(*msg):print(time.strftime('%F %T'),*msg,flush=True)
def scan():
    return {(s,f) for s,frames in plan.items() for f in frames if (base/str(s)/f'{f:04}.png').is_file()}
def sync(h):
    host,folder,_=hosts[h]
    return sp.call(['rsync','-a','--exclude=.*','--timeout=90','-e','ssh -oConnectTimeout=6'+(' -p 2200' if h=='sulab' else ''),f'{host}:{folder}/{base}/',str(base)+'/'])==0
def collect():
    while True:
        for h in ('max','sulab'):
            if not sync(h):log('sync failed',h)
        time.sleep(16 if film else 5)
events=queue.Queue()
workers={}
served={}
startup_seconds={}
frame_seconds={}
remote_pids={}
# CUDA contexts appear only after scene construction. Reserve the physical card
# on the shared Studio coordinator before launching either of its two slots.
reservations={}
def reserve(key):
    card=key.split('.')[0]
    if card in reservations:return True
    handle=(Path('out')/(card+'.lock')).open('a')
    try:fcntl.flock(handle,fcntl.LOCK_EX|fcntl.LOCK_NB)
    except BlockingIOError:
        handle.close()
        return False
    reservations[card]=handle
    return True
def reader(key,p):
    with (root/(key+'.log')).open('a') as file:
        for line in p.stdout:
            file.write(line);file.flush()
            if line.startswith('V83_PID '):remote_pids[key]=line.split()[1]
            if line.startswith('FRAME_DONE '):events.put((key,p,int(line.split()[1])))
        events.put((key,p,None))
def launch(key,h,s):
    env=f'env YMY_V83={root} YMY_V4=1 YMY_V5=1 YMY_V6={int(s in (8,9,13,17))} YMY_V7_SAMPLE={int(s in (8,17))} YMY_FIXES=1 YMY_V8=1 YMY_V81=1 YMY_V82=1 CYCLES_DEVICE=GPU'
    if h=='sulab':env+=' YMY_AUTO_THREADS=1 CUDA_VISIBLE_DEVICES='+key.split('.')[0]
    if haiyan:env+=' YMY_HAIYAN=1'
    if fuhai:env+=' YMY_FUHAI=1'
    if fuhai and s in (4,11):
        env='env YMY_V83='+str(root)+' YMY_V4=1 YMY_FUHAI=1 CYCLES_DEVICE=GPU'+(' YMY_AUTO_THREADS=1 CUDA_VISIBLE_DEVICES='+key.split('.')[0] if h=='sulab' else '')
    if desk:
        env='env YMY_V83='+str(root)+' YMY_V4=1 YMY_V5=1 YMY_DESK=1 CYCLES_DEVICE=GPU'+(' YMY_AUTO_THREADS=1 CUDA_VISIBLE_DEVICES='+key.split('.')[0] if h=='sulab' else '')
    if film2:
        extra=(' YMY_AUTO_THREADS=1 CUDA_VISIBLE_DEVICES='+key.split('.')[0]) if h=='sulab' else ''
        if s in (8,17):
            env+=' YMY_HAIYAN=1'
        elif s in (13,16,5):
            env+=' YMY_FUHAI=1'
        elif s in (4,11):
            env='env YMY_V83='+str(root)+' YMY_V4=1 YMY_FUHAI=1 CYCLES_DEVICE=GPU'+extra
        elif s in (91,92):
            env='env YMY_V83='+str(root)+' YMY_V4=1 YMY_V5=1 YMY_DESK=1 CYCLES_DEVICE=GPU'+extra
    if review:
        if review.get('shot_revisions',{}).get(str(s),review.get('revision'))!='1332':env+=' YMY_REVIEW=1 YMY_REVIEW_ASSETS=out/v1327/assets'
        if s in (4,11):env+=' YMY_V5=1'
        revision=review.get('shot_revisions',{}).get(str(s),review.get('revision'))
        if revision in ('1328','1329','1331','1333','1334','1335','1336','1337','1338','1339','1340','1341','1342','1343','1344','1345','1346','1347','1348','1349','1350'):env+=' YMY_REVIEW_1328=1 YMY_REVIEW_NEW_ASSETS=out/v1328/assets'
        if revision in ('1329','1331','1333','1334','1335','1336','1337','1338','1339','1340','1341','1342','1343','1344','1345','1346','1347','1348','1349','1350'):env+=' YMY_REVIEW_1329=1'
        if revision in ('1331','1333','1334','1335','1336','1337','1338','1339','1340','1341','1342','1343','1344','1345','1346','1347','1348','1349','1350'):env+=' YMY_V1331=1 YMY_V1331_ASSETS=out/v1331/assets'
        if revision in ('1334','1335','1336','1337','1338','1339','1340','1341','1342','1343','1344','1345','1346','1347','1348','1349','1350'):env+=' YMY_V1334=1'
        if revision in ('1335','1336','1337','1338','1339','1340','1341','1342','1343','1344','1345','1346','1347','1348','1349','1350'):
            env+=' YMY_CYCLES_SOURCE='+shlex.quote(review['cycles_source'])
            if review.get('source_materials'):env+=' YMY_V1335_MATERIALS=1'
        if revision in ('1337','1338','1339','1340','1341','1342','1343','1344','1345','1346','1347','1348','1349','1350'):env+=' YMY_V1337_CASES='+shlex.quote(review['composition_cases'])
        if revision=='1333':env+=' YMY_V1333=1 YMY_V1333_ASSETS=out/v1333/assets-v3'
        if revision=='1332':
            mode=review['flicker_mode'];assert mode in ('imports','imports-sampling')
            env+=' YMY_FLICKER_MODE='+mode
    script='v104' if v104 else 'study' if (s==92 or (desk and s==91) or (film2 and s==91)) else 'render'
    if v9:env+=' YMY_V9=1'
    if plants11:env+=' YMY_V11_PLANTS=1'
    if v1221:env+=' YMY_FLOW_ROOT=out/v1221/'+('control' if control1221 else 'combo')
    elif v1220:env+=' YMY_FLOW_ROOT=out/v1220/meshes/'+('radius-10' if narrow1220 else 'radius-12')
    elif v1219:env+=' YMY_FLOW_ROOT=out/v1219/'+('c' if previewc1219 else 'a' if preview1219 else 'selected')
    if v1218:env+=' YMY_V1218=1'
    if v1217:env+=' YMY_V1217=1'
    if v1216:env+=' YMY_V1216=1'
    if v1215:env+=' YMY_V1215=1'
    if v1214:env+=' YMY_V1214=1'
    if v1213:env+=' YMY_V1213=1'
    if v1212:env+=' YMY_V1212=1'
    if v1211:env+=' YMY_V1211=1'
    if v1210:env+=' YMY_V1210=1'
    if contact:env+=' YMY_CONTACT=1'
    if v129:env+=' YMY_V129=1'
    if v128:env+=' YMY_V128=1'
    if v127:env+=' YMY_V127=1'
    if v126 or v127:env+=' YMY_V126=1'
    if v125:env+=' YMY_V125=1'
    if v124:env+=' YMY_V124=1'
    if v123:env+=' YMY_V123=1'
    if v122:env+=' YMY_V122=1'
    if v121:env+=' YMY_V121=1'
    if v112:env+=' YMY_V112=1 YMY_LAWN=1'
    if lawn:env+=' YMY_LAWN=1'
    if v111:env+=' YMY_V111=1'
    if v11:env+=' YMY_V11=1'
    if v109:env+=' YMY_V109=1'
    if v108:env+=' YMY_V108=1'
    if v107:env+=' YMY_V107=1'
    if v106:env+=' YMY_V106=1'
    if v105:env+=' YMY_V105=1'
    if v103:env+=' YMY_V103=1'
    if v102:env+=' YMY_V102=1'
    if motion102:env+=' YMY_V102_MOTION=1'
    if v101:env+=' YMY_V101=1'
    if v10:env+=' YMY_V10=1'
    if v92:env+=' YMY_V92=1'
    if v91:env+=' YMY_V91=1'
    src=str(root/'code') if (v9 or haiyan or fuhai or desk or film2) else 'tools'
    if review:src=review.get('code_roots',{}).get(str(s),src)
    cmd=f'{env} {hosts[h][2]} -u {src}/cycles-{script}.py {s} {width} {48 if film2 else 64 if desk else 64 if fuhai else 20 if haiyanmotion else 64 if haiyan else 64 if still1217 or still1218 else 32 if v1217 else 64 if v1214 else 20 if v1213 else 64 if v1212 else 128 if v126 else 20 if v125 else 12 if v124 else 20 if v104 else 10 if motion102 else 64 if v9 else 48 if film else 6} --queue'
    if review:
        spp=review.get('shot_samples',{}).get(str(s),review["samples"])
        cmd=cmd.replace(f' {width} 48 --queue',f' {width} {int(spp)} --queue')
    if h=='max' and review and review.get('production'):
        cmd='/usr/bin/caffeinate -i '+cmd
    if h=='sulab' or (review and review.get('production')):
        cmd='sh -c '+shlex.quote('echo V83_PID $$; exec '+cmd)
    p=sp.Popen(command(h,cmd),stdin=sp.PIPE,stdout=sp.PIPE,stderr=sp.STDOUT,text=True,bufsize=1)
    threading.Thread(target=reader,args=(key,p),daemon=True).start()
    workers[key]=[p,s,None,False,0]
    served[key]=0
    log('start',key,s)
def gpu():
    rows=read('sulab','nvidia-smi --query-gpu=uuid,memory.used,utilization.gpu --format=csv,noheader,nounits').splitlines()
    apps=read('sulab','nvidia-smi --query-compute-apps=gpu_uuid,pid --format=csv,noheader,nounits').splitlines()
    ours={pid for key,pid in remote_pids.items() if key.startswith('GPU-')}
    log('gpu',rows,apps,'render pids',sorted(ours))
    available=[]
    for row in rows:
        uid,mem,util=row.split(', ')
        pids={x.split(', ')[1] for x in apps if x.startswith(uid)}
        slots=[uid,uid+'.2'] if (film and not film2) else [uid]
        active=[k for k in slots if k in workers]
        if pids-ours:
            for k in active:workers[k][3]=True
        elif active:
            if not any(workers[k][3] for k in active) and int(mem)<22000:
                available.extend(k for k in slots if k not in workers)
        elif not pids and int(mem)<500 and int(util)<5:
            available.extend(slots)
    # Give each free physical device a first job before filling second slots.
    ordered=sorted(available,key=lambda slot:slot.endswith('.2'))
    limit=int(review.get('sulab_worker_limit',2)) if review else 2
    assert 1<=limit<=4
    trace_ram=bool(review and review.get('sulab_worker_limit'))
    if film2 and len([k for k in workers if k.startswith('GPU-')])>=limit and not trace_ram:return []
    if not (v124 or film2) or (not ordered and not trace_ram):return ordered
    # Reserve the unallocated portion of each loading worker's peak RSS.
    # MemAvailable already excludes resident pages. Leave room for the host.
    info=read('sulab','cat /proc/meminfo')
    free=int(re.search(r'MemAvailable:\s+(\d+)',info)[1])/2**20
    active=[k for k in workers if k.startswith('GPU-')]
    ids=[remote_pids[k] for k in active if k in remote_pids]
    resident={}
    if ids:
        for line in read('sulab','sh -c '+shlex.quote('ps -o pid=,rss= -p '+','.join(ids)+' || test $? -eq 1')).splitlines():
            pid,rss=line.split()
            resident[pid]=int(rss)/2**20
    # V13.26：film2 单进程常驻约 4–8 GiB；sulab 同机常有他人 VLLM 任务。16:30 发生 OOM（kernel 杀 17.6 GB python）：
    # film2 每卡仅1进程、全机最多2个，预留27 GiB/新进程、主机留24 GiB。
    floor=float(review.get('sulab_load_reserve_gib',27)) if review else 27.
    if root==Path('out/v1351-film') and not any(workers[k][1]==11 for k in active):
        # The first four distinct long shots precede the heavy aerial in N-card order.
        if sum(sum(a==s for a,b in pending)>=12 and not any(w[1]==s for w in workers.values())
               for s in (8,13,16,5,17))>=4-len(active):
            floor=18.
    assert floor>=16.
    keep=24. if film2 else 10.
    peak=max([floor,*resident.values()])
    reserve_gib=sum(max(0,peak-resident.get(remote_pids.get(k),0)) for k in active)
    capacity=max(0,int((free-keep-reserve_gib)//peak))
    if capacity<len(ordered):log('RAM guard: available GiB',round(free,1),'new slots',capacity)
    if review and review.get('sulab_worker_limit'):log('RAM budget',round(free,1),'resident GiB',{k:round(v,1) for k,v in resident.items()},'reserve per worker',peak,'worker limit',limit)
    if film2:capacity=min(capacity,max(0,limit-len(active)))
    return ordered[:capacity]
def mac(h):
    if v1221:
        baking=read(h, "sh -c 'pgrep -fl \"^[^ ]*/[B]lender .*v1221_bake.py\" || true'")
        if baking.strip():
            log(h,'V12.21 native solve active; render waits for memory/CPU release',baking.strip())
            return False
    raw=read(h,r"""sh -c 'ioreg -r -c IOAccelerator | grep -oE "\"Device Utilization %\"=[0-9]+"; pgrep -fl "^[^ ]*[Pp]ython.*(tools|out/[^ ]+/code)/cycles-" || true'""")
    values=re.findall(r'Utilization %"=(\d+)',raw)
    log(h,raw.strip()[:280])
    return bool(values) and max(map(int,values))<35 and '/cycles-' not in raw
allframes={(s,f) for s,fs in plan.items() for f in fs}
for h in ('max','sulab'):
    try:
        read(h,f'mkdir -p {base}')
        if not sync(h):log('initial sync failed',h)
    except Exception as e:
        log('host unreachable at start',h,e)
done=scan()
pending=allframes-done
threading.Thread(target=collect,daemon=True).start()
nextgpu=nextmac=0
nextstatus=0
idle=[]
macs=[]

while pending or workers:
    for card in list(reservations):
        if not any(k.split('.')[0]==card for k in workers):
            reservations.pop(card).close()
    now=time.monotonic()
    if review and now>=nextstatus:
        nextstatus=now+15
        payload={'time':time.strftime('%F %T'),'completed_updated_frames':len(done),'synced_updated_frames':len(scan()),'total_updated_frames':len(allframes),'unclaimed':len(pending),'workers':{k:{'host':k if k in hosts else 'sulab','pid':remote_pids.get(k),'shot':w[1],'frame':w[2],'yield_after_frame':w[3]} for k,w in workers.items()}}
        temp=root/'progress.json.tmp';temp.write_text(json.dumps(payload,indent=2));temp.replace(root/'progress.json')
    if now>=nextgpu:
        nextgpu=now+20
        try:idle=gpu()
        except Exception as e:idle=[];log('unknown GPU',e)
        if v91 and not pending:log('all remaining frames already assigned; no additional work')
        log('completed',len(done),'synced',len(scan()),'unclaimed',len(pending),'busy',[(k,v[1:4]) for k,v in workers.items()])
    if now>=nextmac:
        nextmac=now+60
        macs=[]
        for h in ('max','studio'):
            try:
                if mac(h) and h not in workers:macs.append(h)
            except Exception as e:log('unknown Mac',h,e)
    for key in idle + macs:
        if not pending or key in workers:continue
        if v1213 and not v1214 and key=="studio" and len(pending)<10 and len(workers)>=4:continue
        if v101 and sum(w[2] is None and not w[3] and not w[0].stdin.closed
                        for w in workers.values())>=len(pending):break
        h=key if key in hosts else 'sulab'
        if review and h not in review.get('allowed_hosts',list(hosts)):continue
        order=({'studio':[92,13,16,17,8,9,5],'max':[13,16,17,8,9,5,92]}.get(h,[9,17,8,5,16,13,92]) if film else ([13,16] if h!='sulab' else [16,13]))
        if film2:order=list(review.get('host_order',{}).get(h,list(plan))) if review else [8,17,13,16,5,4,11,91,92]
        elif desk:order=[92,91]
        elif fuhai:order=[13]
        elif haiyanmotion:order=[17]
        elif haiyan:order=([8,17] if h=='sulab' else [17,8])
        if 13 in plan and not film and h=='sulab' and sum(v[1]==16 for v in workers.values())>=2:order=[13,16]
        if v9:
            order={'studio':[92,9,17,13,16,5],'max':[16,13,17,9,5,92]}.get(h,[5,17,9,13,16,92])
            if v10:order={'studio':[92,9,8,5],'max':[8,9,5,92]}.get(h,[5,9,8,92])
            order=[9] if v101 else [s for s in order if not any(v[1]==s for v in workers.values())]
            if not any(a in order for a,b in pending):continue
        if review:
            order=[a for a in order if (review.get('parallel_small_shots') and sum(x==a for x,y in pending)>sum(w[1]==a and w[2] is None for w in workers.values())) or sum(x==a for x,y in pending)>=5 or not any(w[1]==a for w in workers.values())]
            if not any(a in order for a,b in pending):continue
        if review and review.get('spread_shots'):
            order.sort(key=lambda a:sum(w[1]==a for w in workers.values()))
        remaining={s:sum(a==s for a,b in pending) for s in order}
        s=next(s for s in order if remaining[s])
        if film:
            # Avoid loading a nearly complete scene when a longer shot is queued.
            s=next((a for a in order if remaining[a]>=6),s)
            if h=='sulab' and any(remaining[a]>=12 for a in order):
                s=next(a for a in order if remaining[a]>=12)

        if not v101 and not (review and review.get('parallel_small_shots')) and sum(a==s for a,b in pending)<(5 if film else 9) and any(v[1]==s for v in workers.values()):
            log(key,'skip tail, startup more expensive');continue
        # V11 heavy scene: sulab cold starts took 120s vs 2s/frame on warm Metal.
        if not (v1214 or v126 or (v1212 and not v1213)) and (motion111 or v124) and h=='sulab' and 'max' in workers and len(pending)<(12 if v125 else 36):
            log(key,'skip late load: M4 remaining estimate below sulab startup')
            continue
        if review and (startup_seconds.get((h,s)) or review.get('startup_estimates_seconds',{}).get(h)):
            # Measured first-frame cost includes scene loading. Do not reserve a
            # tail frame for a cold worker when warm peers can finish sooner.
            warm=[(k,w) for k,w in workers.items() if w[1]==s and served.get(k,0)>1 and not w[3] and not w[0].stdin.closed]
            rate=sum(1/statistics.median(frame_seconds[(k if k in hosts else 'sulab',s)][-8:]) for k,w in warm if frame_seconds.get((k if k in hosts else 'sulab',s)))
            remaining=sum(a==s for a,b in pending)+sum(w[1]==s and w[2] is not None for w in workers.values())
            cold=statistics.median(startup_seconds[(h,s)]) if startup_seconds.get((h,s)) else float(review['startup_estimates_seconds'][h])
            if rate and cold>=remaining/rate:
                log(key,'skip measured cold start',s,'startup seconds',round(cold,1),'warm finish seconds',round(remaining/rate,1))
                continue
        if h=='sulab' and not reserve(key):
            log(key,'reserved by another queue')
            continue
        launch(key,h,s)
    idle=[];macs=[]
    for k,w in list(workers.items()):
        p,s,f,stop,_=w
        if f is not None or p.stdin.closed:continue
        todo=sorted(b for a,b in pending if a==s)
        if review and review.get('frame_priority'):
            host=k if k in hosts else 'sulab'
            preferred=review['frame_priority'].get(host,{}).get(str(s),[])
            todo.sort(key=lambda n:(0,preferred.index(n)) if n in preferred else (1,n))
        if v1216 and not v1217:todo.sort(key=lambda n:(n!=345,n))
        if v1213 and not v1214 and todo:
            todo.sort(key=lambda n:(n<348,n))
            if k=='studio' and len(todo)<10 and sum(not a[3] and not a[0].stdin.closed for a in workers.values())>=5:
                log('Studio skip tail: warm peers finish before another Studio frame')
                stop=True
        if review and review.get('tail_balance') and todo and len(todo)<12 and not stop:
            from render_tail_estimate import completion_seconds
            host=k if k in hosts else 'sulab';own=frame_seconds.get((host,s),[]);peers=[]
            for other,ow in workers.items():
                if other==k or ow[1]!=s or ow[3] or ow[0].stdin.closed:continue
                samples=frame_seconds.get((other if other in hosts else 'sulab',s),[])
                if not samples:continue
                speed=statistics.median(samples[-8:]);delay=max(0,speed-(time.monotonic()-ow[4])) if ow[2] is not None else 0
                peers.append((delay,speed))
            eta=completion_seconds(peers,len(todo))
            if own and eta is not None and statistics.median(own[-8:])>eta*1.10:
                log('tail release idle worker',k,'next frame seconds',round(statistics.median(own[-8:]),1),'warm peers finish seconds',round(eta,1),'unclaimed',len(todo));stop=True;w[3]=True
        if stop or not todo:
            p.stdin.close();continue
        f=todo[0]
        pending.remove((s,f));w[2]=f;w[4]=time.monotonic()
        p.stdin.write(str(f)+'\n');p.stdin.flush()
    try:k,p,f=events.get(timeout=.5)
    except queue.Empty:continue
    w=workers[k]
    if f is None:
        if review and (review.get('production') or review.get('fail_on_worker_error')) and w[2] is not None:
            # An SSH failure does not prove the remote worker stopped. Preserve
            # ownership and stop dispatch; a recovery must first verify all PIDs.
            incident={'time':time.strftime('%F %T'),'worker':k,'shot':w[1],'frame':w[2],'pid':remote_pids.get(k),'reason':'Worker stream closed before frame completion; no automatic reassignment','workers':{key:{'pid':remote_pids.get(key),'shot':ww[1],'frame':ww[2]} for key,ww in workers.items()}}
            (root/'recovery-required.json').write_text(json.dumps(incident,indent=2))
            for ww in workers.values():
                try:ww[0].stdin.close()
                except (OSError,ValueError):pass
            raise SystemExit('Production queue stopped safely; verify old worker exit and sync files before resuming')
        remote_pids.pop(k,None)
        del workers[k]
        served.pop(k,None)
        if w[2] is not None:
            log('lost worker; requeue frame',k,w[1:3])
            pending.add((w[1],w[2]))
        nextgpu=nextmac=0
        continue
    assert f==w[2]
    elapsed=time.monotonic()-w[4]
    hk=(k if k in hosts else 'sulab',w[1])
    (startup_seconds if served.get(k,0)==0 else frame_seconds).setdefault(hk,[]).append(elapsed)
    served[k]=served.get(k,0)+1
    done.add((w[1],f));w[2]=None
    log('done',k,w[1],f,round(time.monotonic()-w[4],2),len(done),'/',len(allframes))
while scan()!=allframes:
    log('sync',len(scan()),len(allframes));time.sleep(4)
log('COLLECTED',len(allframes))
(root/'collected').touch()
