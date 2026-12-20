from concurrent.futures import ThreadPoolExecutor
import subprocess as sp,hashlib
from pathlib import Path

def sync(r,boxes):
    def send(pair):
        host,wd=pair
        sp.run(['ssh',host,'test ! -e '+wd+'/'+str(r)],check=True)
        sp.run(['rsync','-a',str(r),host+':'+wd+'/out/'],check=True)
        checks={str(p):hashlib.sha256(p.read_bytes()).hexdigest() for p in [*r.rglob('*.py'),*r.rglob('*.blend'),*r.rglob('*.png'),*r.rglob('plaques.json'),*r.rglob('camera.json'),*[Path('out/cycles')/f'{s}.{ext}' for s in set(8 if x==17 else x for x in boxes if x not in (91,92)) for ext in ('json','bin')]]}
        program="import hashlib,pathlib\nfor p,h in "+repr(checks)+".items():assert hashlib.sha256(pathlib.Path(p).read_bytes()).hexdigest()==h,p"
        sp.run(['ssh',host,'cd '+wd+' && python3 -'],input=program,text=True,check=True)
        print(host,len(checks),flush=True)
    with ThreadPoolExecutor(2) as pool:list(pool.map(send,[('sulab','yanhongfei/yuanmingyuan-v2'),('hfyan@100.75.220.69','ymy-cycles.C2DdBL')]))
    (r/'prepared.done').touch()
