"""Freeze reviewed shot11 code/source without changing legacy exports."""
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
import sys,shutil,json,hashlib,subprocess as sp,shlex
root=Path(sys.argv[1]);assert str(root).startswith('out/v1348-');assert not (root/'started').exists() and not (root/'collected').exists();plan=json.loads((root/'plan.json').read_text());source=Path(plan['cycles_source']);assert (source/'11.json').exists()
(root/'code').mkdir(exist_ok=True)
if plan.get('code_from'):
 for p in Path(plan['code_from']).iterdir():
  if p.is_file():shutil.copy2(p,root/'code'/p.name)
else:
 for p in Path('out/v1335-final/code').iterdir():
  if p.is_file():shutil.copy2(p,root/'code'/p.name)
 for n in ['cycles-render.py','film_v4.py','v83_queue.py','v1337_scene.py','v1338_landscape.py','v1339_shore.py','v1344_trees.py','v1345_integration.py','v1348_bank.py','render_tail_estimate.py']+(['v1335_materials.py'] if plan.get('source_materials') else []):shutil.copy2(Path('tools')/n,root/'code'/n)
reference=Path('out/v1339-stills/3840/11/0153.v1337.json')
inputs=[reference,*list((root/'code').iterdir()),*list(source.iterdir()),*list(Path('out/v1344/assets-clean').iterdir()),*list(Path('out/v1345/assets').iterdir()),*list(Path('out/v1348/assets-final').iterdir())];hashes={}
for p in inputs:
 if p.is_file():
  with p.open('rb') as f:hashes[str(p)]=hashlib.file_digest(f,'sha256').hexdigest()
(root/'source-hashes.json').write_text(json.dumps(hashes,indent=2))
def send(row):
 host,folder,port=row;ssh=['ssh','-oBatchMode=yes','-oConnectTimeout=8']+(['-p',port] if port else [])
 cmd=f'mkdir -p {folder}/{root}/code {folder}/{source} {folder}/out/v1344/assets-clean {folder}/out/v1345/assets {folder}/out/v1348/assets-final {folder}/out/v1339-stills/3840/11; if test ! -f {folder}/{source}/11.bin; then cp {folder}/out/v1335-export/materials/11.bin {folder}/{source}/11.bin; fi'
 sp.run(ssh+[host,cmd],check=True)
 for src in [str(root/'code')+'/',str(source)+'/','out/v1344/assets-clean/','out/v1345/assets/','out/v1348/assets-final/']:
  sp.run(['rsync','-a','--inplace','--timeout=180','-e',shlex.join(ssh),src,f'{host}:{folder}/{src}'],check=True)
 sp.run(['rsync','-a','--checksum','-e',shlex.join(ssh),str(reference),f'{host}:{folder}/{reference}'],check=True)
 return host
with ThreadPoolExecutor(2) as pool:
 for host in pool.map(send,[('sulabuser@100.100.56.83','yanhongfei/yuanmingyuan-v2','2200'),('hfyan@100.75.220.69','ymy-cycles.C2DdBL','')]):print('READY',host,flush=True)
