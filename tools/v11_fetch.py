from pathlib import Path
import json,hashlib,subprocess as sp,concurrent.futures
root=Path('out/v11/assets')
root.mkdir(exist_ok=True,parents=True)
def get(url):
    return sp.check_output(['curl','-fLsS','--retry','2','--max-time','50','-A','Yuanmingyuan-Cycles/11',url])
def api(name):
    return json.loads(get('https://api.polyhaven.com/files/'+name))
shrub=api('shrub_02')['blend']['2k']['blend']
rock=api('rock_face_03')
files={'shrub.blend':shrub,**shrub['include']}
for key in ['Diffuse','Displacement','Rough']:
    files[key+'.jpg']=rock[key]['4k']['jpg']
marble=api('marble_rock_01')
for key in ['Diffuse','Displacement','Rough']:
    files['marble_'+key+'.jpg']=marble[key]['4k']['jpg']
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
