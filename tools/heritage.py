"""Build a local-only reference catalogue. No source pictures in release builds."""
import re,subprocess as sp,concurrent.futures as cf,json,hashlib,html
from pathlib import Path
from PIL import Image
from urllib.parse import unquote
root=Path('out/heritage')
root.mkdir(exist_ok=True,parents=True)
def fetch(url,p):
    if not p.exists():
        sp.run(['curl','-fsSL','--max-time','45','--retry','1',url,'-o',str(p)+'.part'],check=True,stderr=sp.DEVNULL)
        Path(str(p)+'.part').replace(p)
    return p.read_bytes()
jobs={}
for i,s in enumerate(['','_02','_03']):
    u='https://visualizingcultures.mit.edu/garden_perfect_brightness'+s+'/gallery/'
    for f in re.findall('thumbnails/([^"]+)',fetch(u+'index.htm',root/f'mit{i}.htm').decode('latin1')):
        if i==2 and not f.startswith(('ohlmer','ymy72','ymy80','ymy7120','ymy7102')):continue
        jobs[f]=(u+'images/'+f,u+'pages/'+f[:-4]+'.htm','MIT '+str(i+1))
def download(item):
    f,(url,page,group)=item
    try:
        path=root/f
        data=fetch(url,path)
        with Image.open(path) as im:
            im.load();w,h=im.size
            im.thumbnail((480,360));im.convert('RGB').save(root/(f+'.thumb.jpg'),quality=88)
        return dict(file=f,url=url,page=page,group=group,width=w,height=h,sha256=hashlib.sha256(data).hexdigest())
    except Exception as e:print(f,str(e)[:55],flush=True)
with cf.ThreadPoolExecutor(5) as pool:
    rows=[r for r in pool.map(download,jobs.items()) if r]
(root/'mit.json').write_text(json.dumps(rows,indent=2,ensure_ascii=False))
print(len(rows))
