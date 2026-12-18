"""Check scene inputs and remote snapshot identity without starting workers."""
import json,hashlib,subprocess
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
review=Path('out/v1351-review')
roots=['v1351-garden','v1351-snake','v1351-actors-final','v1351-boat','v1351-study','v1332-motion','v1349-motion']
files={p for root in roots for p in (Path('out')/root/'code').iterdir() if p.is_file() and p.suffix in ('.py','.json','.blend','.bin')}
for s in [8,13,16,5]:  # Shot 17 uses the shot 8 export.
    files.update(Path(f'out/cycles/{s}.{ext}') for ext in ['json','bin'])
files.update(Path(x) for x in ['out/sky.hdr','out/scroll-v4.png','out/v1339-source/11.json','out/v1339-source/11.bin','out/v1349/assets/motion-cases.json'])
for folder in ['v1331/assets','v1332/assets','v1344/assets-clean','v1345/assets','v1348/assets-final']:
    files.update(p for p in (Path('out')/folder).iterdir() if p.is_file() and p.suffix in ('.blend','.json','.npz','.png'))
def sha(p):
    with p.open('rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()
expect={str(p):sha(p) for p in sorted(files)}
(review/'input-sha256.json').write_text(json.dumps(expect,indent=2))
script="""import hashlib,json
from pathlib import Path
def digest(p):
    h=hashlib.sha256()
    with p.open('rb') as f:
        for buf in iter(lambda:f.read(1024*1024),b''):h.update(buf)
    return h.hexdigest()
expected="""+repr(expect)+"""
print(json.dumps([p for p,h in expected.items() if not Path(p).is_file() or digest(Path(p))!=h]))
"""
def probe(row):
    host,wd=row
    r=subprocess.run(['ssh','-oBatchMode=yes','-oConnectTimeout=8',host,'cd '+wd+' && python3 -'],input=script,text=True,capture_output=True,timeout=120,check=True)
    return host,json.loads(r.stdout)
with ThreadPoolExecutor(2) as pool:
    differences=dict(pool.map(probe,[('sulab','yanhongfei/yuanmingyuan-v2'),('hfyan@100.75.220.69','ymy-cycles.C2DdBL')]))
(review/'host-differences.json').write_text(json.dumps(differences,indent=2))
print(len(expect),{k:(len(v),v[:6]) for k,v in differences.items()})
