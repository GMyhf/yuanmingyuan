"""Freeze and distribute this aerial review; preserve old snapshots."""
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
import shutil,json,hashlib,subprocess as sp,shlex,sys
root=Path(sys.argv[1]);assert str(root).startswith('out/v1334-');assert not (root/'started').exists() and not (root/'collected').exists()
(root/'code').mkdir(parents=True,exist_ok=True)
for p in Path('out/v1331-detail/code').iterdir():
 if p.is_file():shutil.copy2(p,root/'code'/p.name)
for n in ['cycles-render.py','film_v4.py','v83_queue.py','v1334_landscape.py']:shutil.copy2(Path('tools')/n,root/'code'/n)
inputs=[*list((root/'code').iterdir()),*list(Path('out/v1334/assets').iterdir())]
(root/'source-hashes.json').write_text(json.dumps({str(p):hashlib.sha256(p.read_bytes()).hexdigest() for p in inputs if p.is_file()},indent=2))
def send(row):
 host,folder,port=row;ssh=['ssh','-oBatchMode=yes','-oConnectTimeout=8']+(['-p',port] if port else [])
 sp.run(ssh+[host,f'mkdir -p {folder}/{root}/code {folder}/out/v1334/assets'],check=True)
 for src in [str(root/'code')+'/', 'out/v1334/assets/']:
  sp.run(['rsync','-a','--timeout=180','-e',shlex.join(ssh),src,f'{host}:{folder}/{src}'],check=True)
 return host
with ThreadPoolExecutor(2) as pool:
 for host in pool.map(send,[('sulabuser@100.100.56.83','yanhongfei/yuanmingyuan-v2','2200'),('hfyan@100.75.220.69','ymy-cycles.C2DdBL','')]):print('READY',host)
