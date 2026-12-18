"""Freeze actor-review scenes and distribute existing immutable assets."""
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
import shutil,json,hashlib,subprocess as sp,shlex,sys
root=Path(sys.argv[1]);assert str(root).startswith('out/v1333-');assert not (root/'started').exists() and not (root/'collected').exists()
(root/'code').mkdir(parents=True,exist_ok=True)
for p in Path('out/v1331-repair-motion/code').iterdir():
 if p.is_file():shutil.copy2(p,root/'code'/p.name)
for n in ['v81_people.py','v83_motion.py','v83_queue.py','v1333_people.py','v1333_motion.py','fuhai_v1.py']:shutil.copy2(Path('tools')/n,root/'code'/n)
inputs=[*list((root/'code').iterdir()),*list(Path('out/v1333/assets-v3').iterdir())]
(root/'source-hashes.json').write_text(json.dumps({str(p):hashlib.sha256(p.read_bytes()).hexdigest() for p in inputs if p.is_file()},indent=2))
def send(row):
 host,folder,port=row;ssh=['ssh','-oBatchMode=yes','-oConnectTimeout=8']+(['-p',port] if port else [])
 sp.run(ssh+[host,f'mkdir -p {folder}/{root}/code {folder}/out/v1333/assets-v3'],check=True)
 for src,dst in [(str(root/'code')+'/',str(root/'code')+'/'),('out/v1333/assets-v3/','out/v1333/assets-v3/')]:sp.run(['rsync','-a','--timeout=180','-e',shlex.join(ssh),src,f'{host}:{folder}/{dst}'],check=True)
 return host
with ThreadPoolExecutor(2) as pool:
 for host in pool.map(send,[('sulabuser@100.100.56.83','yanhongfei/yuanmingyuan-v2','2200'),('hfyan@100.75.220.69','ymy-cycles.C2DdBL','')]):print('READY',host)
