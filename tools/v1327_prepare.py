from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
import shutil,json,subprocess as sp,hashlib,sys
root=Path(sys.argv[1] if len(sys.argv)>1 else 'out/v1327')
assert str(root).startswith('out/v1327')
assert not (root/'collected').exists() and not (root/'started').exists(),'existing run is immutable'
(root/'code').mkdir(parents=True,exist_ok=True)
for p in Path('out/v1326/code').glob('*'):
 if p.is_file():shutil.copy2(p,root/'code'/p.name)
for name in ['cycles-render.py','cycles-study.py','film_v4.py','v83_queue.py','v1327_scene.py']:
 shutil.copy2(Path('tools')/name,root/'code'/name)
(root/'source-hashes.json').write_text(json.dumps({p.name:hashlib.sha256(p.read_bytes()).hexdigest() for p in (root/'code').glob('*') if p.is_file()},indent=2))
if not (root/'plan.json').exists():
 (root/'plan.json').write_text(json.dumps({'root':str(root),'width':3840,'samples':64,'plan':{'11':[150],'4':[168],'91':[168]},'visual_acceptance':'pending'},indent=2))
def send(row):
 host,folder,port=row;ssh=['ssh','-oBatchMode=yes','-oConnectTimeout=8']+(['-p',port] if port else [])
 sp.run(ssh+[host,f'mkdir -p {folder}/{root}/code {folder}/out/v1327/assets'],check=True)
 import shlex
 for src,dst in [(str(root/'code')+'/',str(root/'code')+'/'),('out/v1327/assets/','out/v1327/assets/')]:
  sp.run(['rsync','-a','--timeout=90','-e',shlex.join(ssh),src,f'{host}:{folder}/{dst}'],check=True)
 return host
with ThreadPoolExecutor(2) as ex:
 for h in ex.map(send,[('sulabuser@100.100.56.83','yanhongfei/yuanmingyuan-v2','2200'),('hfyan@100.75.220.69','ymy-cycles.C2DdBL','')]):print('READY',h)
