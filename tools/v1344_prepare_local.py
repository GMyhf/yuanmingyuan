from pathlib import Path
import sys,json,hashlib,shutil,subprocess as sp,concurrent.futures,shlex
r=Path(sys.argv[1] if len(sys.argv)>1 else 'out/v1344-local-clean');assert not (r/'started').exists();(r/'code').mkdir(exist_ok=True);shutil.copy2('tools/v1344_local.py',r/'code/cycles-render.py');shutil.copy2('tools/v83_queue.py',r/'code/v83_queue.py');files=[*Path('out/v1344/assets-clean').iterdir(),*list((r/'code').iterdir())];hashes={}
for p in files:
 if p.is_file():
  with p.open('rb') as f:hashes[str(p)]=hashlib.file_digest(f,'sha256').hexdigest()
(r/'source-hashes.json').write_text(json.dumps(hashes,indent=2))
def send(row):
 host,folder,port=row;ssh=['ssh','-oBatchMode=yes','-oConnectTimeout=8']+(['-p',port] if port else [])
 sp.run(ssh+[host,f'mkdir -p {folder}/{r}/code {folder}/out/v1344/assets-clean'],check=True)
 for src in [str(r/'code')+'/','out/v1344/assets-clean/']:sp.run(['rsync','-a','--timeout=180','-e',shlex.join(ssh),src,f'{host}:{folder}/{src}'],check=True)
 print('READY',host,flush=True)
with concurrent.futures.ThreadPoolExecutor(2) as p:list(p.map(send,[('sulabuser@100.100.56.83','yanhongfei/yuanmingyuan-v2','2200'),('hfyan@100.75.220.69','ymy-cycles.C2DdBL','')]))
