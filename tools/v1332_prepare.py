"""Freeze an independent 4K flicker diagnostic; preserve V13.26 inputs and cameras."""
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
import shutil,json,hashlib,subprocess as sp,shlex,sys
r=Path(sys.argv[1]);assert str(r).startswith('out/v1332-');assert not (r/'started').exists() and not (r/'collected').exists()
(r/'code').mkdir(parents=True,exist_ok=True)
for p in Path('out/v1326/code').iterdir():
 if p.is_file():shutil.copy2(p,r/'code'/p.name)
for name in ['cycles-render.py','film_v4.py','v83_queue.py','v1332_flicker.py','v1332_plaque.py','v1332_probe.py']:shutil.copy2(Path('tools')/name,r/'code'/name)
inputs=[*list((r/'code').iterdir()),*list(Path('out/v1332/assets').iterdir())]
(r/'source-hashes.json').write_text(json.dumps({str(p):hashlib.sha256(p.read_bytes()).hexdigest() for p in inputs if p.is_file()},indent=2))
def send(row):
 host,folder,port=row;ssh=['ssh','-oBatchMode=yes','-oConnectTimeout=8']+(['-p',port] if port else [])
 sp.run(ssh+[host,f'mkdir -p {folder}/{r}/code {folder}/out/v1332/assets'],check=True)
 for src,dst in [(str(r/'code')+'/',str(r/'code')+'/'),('out/v1332/assets/','out/v1332/assets/')]:sp.run(['rsync','-a','--timeout=180','-e',shlex.join(ssh),src,f'{host}:{folder}/{dst}'],check=True)
 return host
with ThreadPoolExecutor(2) as ex:
 for host in ex.map(send,[('sulabuser@100.100.56.83','yanhongfei/yuanmingyuan-v2','2200'),('hfyan@100.75.220.69','ymy-cycles.C2DdBL','')]):print('READY',host)
