"""Freeze this review revision and deploy only its declared inputs."""
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
import hashlib,json,shutil,subprocess as sp,sys,shlex
r=Path(sys.argv[1] if len(sys.argv)>1 else 'out/v1328')
assert str(r) in ('out/v1328','out/v1328-final','out/v1328-motion')
assert not (r/'started').exists() and not (r/'collected').exists()
(r/'code').mkdir(parents=True,exist_ok=True)
for p in Path('out/v1327-final/code').glob('*'):
 if p.is_file():shutil.copy2(p,r/'code'/p.name)
for name in ['v83_queue.py','cycles-render.py','cycles-study.py','film_v4.py','v1327_scene.py','v1328_scene.py']:shutil.copy2(Path('tools')/name,r/'code'/name)
if not (r/'plan.json').exists():
 (r/'plan.json').write_text(json.dumps({'root':str(r),'revision':'1328','width':3840,'samples':64,'plan':{'11':[150],'91':[54,168]},'human_visual_acceptance':'pending'},indent=2))
manifest={str(p):hashlib.sha256(p.read_bytes()).hexdigest() for d in [r/'code',Path('out/v1328/assets')] for p in d.iterdir() if p.is_file()}
(r/'source-hashes.json').write_text(json.dumps(manifest,indent=2))
def deploy(row):
 host,folder,port=row;ssh=['ssh','-oBatchMode=yes','-oConnectTimeout=8']+(['-p',port] if port else [])
 sp.run(ssh+[host,f'mkdir -p {folder}/{r}/code {folder}/out/v1328/assets {folder}/out/v1327/assets'],check=True)
 for src,dst in [(str(r/'code')+'/',str(r/'code')+'/'),('out/v1328/assets/','out/v1328/assets/'),('out/v1327/assets/landscape-generated.png','out/v1327/assets/landscape-generated.png')]:
  sp.run(['rsync','-a','--timeout=120','-e',shlex.join(ssh),src,f'{host}:{folder}/{dst}'],check=True)
 return host
with ThreadPoolExecutor(2) as ex:
 for host in ex.map(deploy,[('sulabuser@100.100.56.83','yanhongfei/yuanmingyuan-v2','2200'),('hfyan@100.75.220.69','ymy-cycles.C2DdBL','')]):print('READY',host)
