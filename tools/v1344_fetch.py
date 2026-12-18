"""Download independent source assets with API hashes; no generation API."""
from pathlib import Path
import json,hashlib,subprocess as sp,concurrent.futures
catalog=Path('out/v1344/catalog');root=Path('out/v1344/downloads');models=json.loads((catalog/'models.json').read_text());tasks=[];manifest={}
for name in ('island_tree_01','island_tree_02','jacaranda_tree'):
 data=json.loads((catalog/f'{name}-files.json').read_text());resolution='1k' if '1k' in data['blend'] else '2k';entry=data['blend'][resolution]['blend'];files={'source.blend':entry,**entry.get('include',{})}
 manifest[name]={'resolution':resolution,'metadata':models[name],'files':files,'license_record':'out/v1344/catalog/license.html','asset_page':'https://polyhaven.com/a/'+name}
 for filename,record in files.items():
  assert '..' not in Path(filename).parts and not Path(filename).is_absolute();tasks.append((name,filename,record))
def fetch(t):
 name,filename,record=t;p=root/name/filename;p.parent.mkdir(parents=True,exist_ok=True)
 if p.exists() and hashlib.md5(p.read_bytes()).hexdigest()==record['md5']:return
 temp=p.with_name(p.name+'.part');sp.run(['curl','-fLsS','--retry','2','--max-time','300','-A','YuanmingyuanAssetReview/13.44',record['url'],'-o',str(temp)],check=True)
 assert hashlib.md5(temp.read_bytes()).hexdigest()==record['md5'],str(p);temp.replace(p)
 if filename=='source.blend':print('VERIFIED_BLEND',name,p.stat().st_size,flush=True)
with concurrent.futures.ThreadPoolExecutor(6) as pool:list(pool.map(fetch,tasks))
root.mkdir(exist_ok=True);(root/'manifest.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2));print('ALL_VERIFIED',len(tasks),flush=True)
