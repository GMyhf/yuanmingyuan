from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
import subprocess as sp,shlex
hosts=[('sulabuser@100.100.56.83','yanhongfei/yuanmingyuan-v2','2200'),('hfyan@100.75.220.69','ymy-cycles.C2DdBL','')]
def deploy(row):
 host,folder,port=row;ssh=['ssh','-oBatchMode=yes','-oConnectTimeout=6']+(['-p',port] if port else [])
 sp.run(ssh+[host,f'mkdir -p {folder}/out/v130/project/node_modules {folder}/out/v130/project/generated {folder}/out/v130/toolchain'],check=True)
 sp.run(['rsync','-a','--exclude=__pycache__','--exclude=node_modules','--exclude=generated','--timeout=90','-e',shlex.join(ssh),'out/v130/project/',f'{host}:{folder}/out/v130/project/'],check=True)
 for name in ('node_modules','generated'):
  sp.run(['rsync','-a','--timeout=90','-e',shlex.join(ssh),name+'/',f'{host}:{folder}/out/v130/project/{name}/'],check=True)
 if port:
  sp.run(['rsync','-a','--timeout=90','-e',shlex.join(ssh),'out/v130/toolchain/chrome-headless-shell-linux64.zip',f'{host}:{folder}/out/v130/toolchain/'],check=True)
  sp.run(ssh+[host,f'cd {folder}/out/v130/toolchain && unzip -q -o chrome-headless-shell-linux64.zip && chmod +x chrome-headless-shell-linux64/chrome-headless-shell && ./chrome-headless-shell-linux64/chrome-headless-shell --version'],check=True)
 print(host,'dependencies ready',flush=True)
with ThreadPoolExecutor(2) as ex:
 for future in [ex.submit(deploy,h) for h in hosts]:future.result()
