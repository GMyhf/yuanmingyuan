from pathlib import Path
import json,hashlib,subprocess as sp,concurrent.futures
root=Path('out/v111/assets')
root.mkdir(exist_ok=True,parents=True)
def get(url):
    return sp.check_output(['curl','-fLsS','--retry','2','--max-time','180','-A','Yuanmingyuan-Cycles/11',url])
def api(name):
    return json.loads(get('https://api.polyhaven.com/files/'+name))
files={}
for name in ['shrub_04','fir_tree_01','grass_bermuda_01']:
    data=api(name)['blend']['2k']['blend']
    files.update({name+'.blend':data,**data['include']})
grass=api('grass_ground')
for key in ['Diffuse','Displacement']:
    files[key+'.jpg']=grass[key]['2k']['jpg']
def fetch(item):
    name,data=item
    path=root/name
    path.parent.mkdir(exist_ok=True,parents=True)
    raw=path.read_bytes() if path.exists() else get(data['url'])
    assert hashlib.md5(raw).hexdigest()==data['md5'],name
    path.write_bytes(raw)
    print(name,len(raw),flush=True)
with concurrent.futures.ThreadPoolExecutor(6) as pool:list(pool.map(fetch,files.items()))
(root/'sources.json').write_text(json.dumps(files,indent=2))
