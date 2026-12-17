"""Frozen desk-continuity review; existing V13.28 assets remain immutable."""
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
import shutil,json,hashlib,subprocess as sp,shlex,sys
r=Path(sys.argv[1] if len(sys.argv)>1 else 'out/v1329')
assert str(r) in ('out/v1329','out/v1329-motion')
assert not (r/'started').exists() and not (r/'collected').exists()
(r/'code').mkdir(parents=True,exist_ok=True)
for p in Path('out/v1328-final/code').iterdir():
 if p.is_file():shutil.copy2(p,r/'code'/p.name)
for name in ('cycles-render.py','cycles-study.py','film_v4.py','v83_queue.py','v1327_scene.py','v1328_scene.py'):shutil.copy2(Path('tools')/name,r/'code'/name)
if not (r/'plan.json').exists():
 (r/'plan.json').write_text(json.dumps({'root':str(r),'revision':'1329','width':3840,'samples':64,'parallel_small_shots':True,'plan':{'92':[36,168]}},indent=2))
inputs=[*list((r/'code').iterdir()),Path('out/v1327/assets/landscape-generated.png'),Path('out/v1328/assets/wood-diffuse.jpg')]
(r/'source-hashes.json').write_text(json.dumps({str(p):hashlib.sha256(p.read_bytes()).hexdigest() for p in inputs if p.is_file()},indent=2))
def deploy(row):
 host,folder,port=row;ssh=['ssh','-oBatchMode=yes','-oConnectTimeout=8']+(['-p',port] if port else [])
 sp.run(ssh+[host,f'mkdir -p {folder}/{r}/code {folder}/out/v1328/assets {folder}/out/v1327/assets'],check=True)
 for src,dst in [(str(r/'code')+'/',str(r/'code')+'/'),('out/v1328/assets/wood-diffuse.jpg','out/v1328/assets/wood-diffuse.jpg'),('out/v1327/assets/landscape-generated.png','out/v1327/assets/landscape-generated.png')]:
  sp.run(['rsync','-a','--timeout=90','-e',shlex.join(ssh),src,f'{host}:{folder}/{dst}'],check=True)
 return host
with ThreadPoolExecutor(2) as ex:
 for h in ex.map(deploy,[('sulabuser@100.100.56.83','yanhongfei/yuanmingyuan-v2','2200'),('hfyan@100.75.220.69','ymy-cycles.C2DdBL','')]):print('READY',h)
