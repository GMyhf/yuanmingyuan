"""Recover a missing immutable camera reference only after verifying all old workers exited."""
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
import subprocess as sp,json,hashlib,shlex
r=Path('out/v1346-motion');ref=Path('out/v1339-stills/3840/11/0153.v1337.json');digest=hashlib.sha256(ref.read_bytes()).hexdigest();hosts={'sulab':('sulabuser@100.100.56.83','yanhongfei/yuanmingyuan-v2','2200'),'max':('hfyan@100.75.220.69','ymy-cycles.C2DdBL',''),'studio':('','.','')}
body="""from pathlib import Path
import subprocess,json,hashlib
active=[]
for line in subprocess.check_output(['ps','-eo','pid,args'],text=True).splitlines():
 p=line.split(None,1)
 if len(p)==2 and 'python' in p[1].split()[0].lower() and 'out/v1346-motion/code/cycles-render.py' in p[1]:active.append(line)
root=Path('out/v1346-motion/3840/11');ref=Path('out/v1339-stills/3840/11/0153.v1337.json')
print(json.dumps({'active':active,'frames':{p.name:hashlib.sha256(p.read_bytes()).hexdigest() for p in root.glob('*.png')},'reference_sha':hashlib.sha256(ref.read_bytes()).hexdigest() if ref.exists() else None}))
"""
def scan(item):
 h,(host,folder,port)=item;ssh=['ssh','-oBatchMode=yes','-oConnectTimeout=8']+(['-p',port] if port else []);cmd=ssh+[host,f'cd {folder} && python3 -'] if host else ['python3','-'];p=sp.run(cmd,input=body,text=True,capture_output=True,timeout=25,check=True);d=json.loads(p.stdout);assert not d['active'],(h,d['active']);assert d['reference_sha'] in (None,digest),(h,'reference changed');return h,d
with ThreadPoolExecutor(3) as pool:states=dict(pool.map(scan,hosts.items()))
seen={}
for h,d in states.items():
 for name,sha in d['frames'].items():assert name not in seen or seen[name]==sha,(name,'conflicting frame');seen[name]=sha
for h in ('sulab','max'):
 host,folder,port=hosts[h];ssh=['ssh','-oBatchMode=yes','-oConnectTimeout=8']+(['-p',port] if port else []);sp.run(ssh+[host,f'mkdir -p {folder}/{ref.parent} {folder}/{r}/3840/11'],check=True);sp.run(['rsync','-a','--checksum','-e',shlex.join(ssh),str(ref),f'{host}:{folder}/{ref}'],check=True);sp.run(['rsync','-a','--exclude=.*','--timeout=120','-e',shlex.join(ssh),f'{host}:{folder}/{r}/3840/',str(r/'3840')+'/'],check=True)
with ThreadPoolExecutor(3) as pool:after=dict(pool.map(scan,hosts.items()))
assert all(d['reference_sha']==digest for d in after.values());manifest=r/'source-hashes.json';old=hashlib.sha256(manifest.read_bytes()).hexdigest();d=json.loads(manifest.read_text());d[str(ref)]=digest;manifest.write_text(json.dumps(d,indent=2));(r/'input-recovery.json').write_text(json.dumps({'before':states,'after':after,'added_reference':str(ref),'sha256':digest,'original_manifest_sha':old,'render_parameters_or_code_changed':False,'frames_preserved':len(seen)},indent=2))
for old,new in [('render.log','attempt1-render.log'),('render.err','attempt1-render.err'),('recovery-required.json','attempt1-recovery-required.json')]:
 p=r/old
 if p.exists():assert not (r/new).exists();p.rename(r/new)
print('RECOVERY_READY',len(seen),'completed frames preserved; immutable reference verified on all 3 hosts')
