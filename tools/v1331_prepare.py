"""Prepare independent review snapshots; no old production files are modified."""
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
import shutil,json,hashlib,subprocess as sp,shlex,sys
r=Path(sys.argv[1] if len(sys.argv)>1 else 'out/v1331-stills');assert str(r).startswith('out/v1331-')
assert not (r/'started').exists() and not (r/'collected').exists()
(r/'code').mkdir(parents=True,exist_ok=True)
for p in Path('out/v1329/code').iterdir():
 if p.is_file():shutil.copy2(p,r/'code'/p.name)
names=['cycles-render.py','cycles-study.py','film_v4.py','v83_queue.py','haiyan_v1.py','v81_people.py','v83_motion.py','v91_detail.py','v92_models.py','v1327_scene.py','v1328_scene.py','v1331_scene.py','v1331_water.py','v1331_people.py','v1331_vegetation.py','v1331_grip.py']
for name in names:shutil.copy2(Path('tools')/name,r/'code'/name)
if not (r/'plan.json').exists():
 (r/'plan.json').write_text(json.dumps({'root':str(r),'revision':'1331','width':3840,'samples':128,'spread_shots':True,'parallel_small_shots':True,'fail_on_worker_error':True,'plan':{'17':[126],'91':[54,168],'92':[36],'8':[100],'13':[54,180],'16':[168],'5':[94],'11':[150]}},indent=2))
inputs=[*list((r/'code').iterdir()),*list(Path('out/v1331/assets').iterdir())]
(r/'source-hashes.json').write_text(json.dumps({str(p):hashlib.sha256(p.read_bytes()).hexdigest() for p in inputs if p.is_file()},indent=2))
def send(row):
 host,folder,port=row;ssh=['ssh','-oBatchMode=yes','-oConnectTimeout=8']+(['-p',port] if port else [])
 sp.run(ssh+[host,f'mkdir -p {folder}/{r}/code {folder}/out/v1331/assets'],check=True)
 for src,dst in [(str(r/'code')+'/',str(r/'code')+'/'),('out/v1331/assets/','out/v1331/assets/')]:
  sp.run(['rsync','-a','--timeout=180','-e',shlex.join(ssh),src,f'{host}:{folder}/{dst}'],check=True)
 return host
with ThreadPoolExecutor(2) as ex:
 for host in ex.map(send,[('sulabuser@100.100.56.83','yanhongfei/yuanmingyuan-v2','2200'),('hfyan@100.75.220.69','ymy-cycles.C2DdBL','')]):print('READY',host)
