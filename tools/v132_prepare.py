from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
import subprocess as sp,shlex
import sys
root=sys.argv[1] if len(sys.argv)>1 else 'out/v132'
assert root in ('out/v132','out/v133/before','out/v133/after','out/v134/before','out/v134/after','out/v134/detail','out/v135/before','out/v135/after','out/v136/before','out/v136/after','out/v136/final','out/v137/before','out/v137/after','out/v138/before','out/v138/after','out/v139/before','out/v139/after','out/v1310/before','out/v1310/after','out/v1314/before','out/v1314/after','out/v1315/before','out/v1317/before','out/v1317/after','out/v1318/before')
hosts=[('sulabuser@100.100.56.83','yanhongfei/yuanmingyuan-v2','2200'),('hfyan@100.75.220.69','ymy-cycles.C2DdBL','')]
def deploy(row):
 host,folder,port=row;ssh=['ssh','-oBatchMode=yes','-oConnectTimeout=6']+(['-p',port] if port else [])
 sp.run(ssh+[host,f'mkdir -p {folder}/{root}/project/node_modules {folder}/{root}/project/generated {folder}/{root}/toolchain'],check=True)
 sp.run(['rsync','-a','--exclude=__pycache__','--exclude=node_modules','--exclude=generated','--timeout=90','-e',shlex.join(ssh),f'{root}/project/',f'{host}:{folder}/{root}/project/'],check=True)
 for name in ('node_modules','generated'):
  sp.run(['rsync','-a','--timeout=90','-e',shlex.join(ssh),name+'/',f'{host}:{folder}/{root}/project/{name}/'],check=True)
 if port and root=="out/v132":
  sp.run(['rsync','-a','--timeout=90','-e',shlex.join(ssh),'out/v130/toolchain/chrome-headless-shell-linux64.zip',f'{host}:{folder}/out/v132/toolchain/'],check=True)
  sp.run(ssh+[host,f'cd {folder}/out/v132/toolchain && unzip -q -o chrome-headless-shell-linux64.zip && chmod +x chrome-headless-shell-linux64/chrome-headless-shell && ./chrome-headless-shell-linux64/chrome-headless-shell --version'],check=True)
 print(host,'dependencies ready',flush=True)
with ThreadPoolExecutor(2) as ex:
 for future in [ex.submit(deploy,h) for h in hosts]:future.result()
