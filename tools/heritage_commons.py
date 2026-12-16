from pathlib import Path
import re,html,hashlib,subprocess as sp,json,concurrent.futures as cf
from urllib.parse import unquote,quote
from PIL import Image
root=Path('out/heritage')
root.mkdir(exist_ok=True,parents=True)
cats={'Maps_of_the_Old_Summer_Palace':18,'Maps_of_the_Xiyang_Lou':12,'Haiyantang':21,'Dashuifa_and_Yuanyingguan':35,'Old_Summer_Palace_bronze_heads':20,'Xiyang_Lou':6,'Lakes_in_Old_Summer_Palace':18,'Xiyang_Lou_in_art':25,'Forty_Scenes_of_the_Yuanmingyuan':50,'History_of_the_Xiyang_Lou':20,'Xieqiqu':12,'Fuhai':10}
import sys
extra='--extra' in sys.argv
if extra:
 cats={'Maps_of_the_Old_Summer_Palace':16,'Old_Summer_Palace_bronze_heads':20,'Xiyang_Lou':6,'Lakes_in_Old_Summer_Palace':20,'Fangwaiguan':9,'Huanghuazhen':9,'Wuzhuting':6,'Xianfashan':6,'Yangquelong':7,'Outflow_Remains_of_the_Xiyang_Lou':5}
def get(url,p):
 if not p.exists():
  sp.run(['curl','-fsSL','--max-time','9','-A','YMY-reference-library/1.0 (local historical study)',url,'-o',str(p)+'.part'],check=True,stderr=sp.DEVNULL)
  Path(str(p)+'.part').replace(p)
 return p.read_bytes()
jobs={}
for cat,limit in cats.items():
 try:s=get('https://commons.wikimedia.org/wiki/Category:'+cat,root/(cat+'.html')).decode()
 except Exception:continue
 fs=list(dict.fromkeys(unquote(html.unescape(v)) for v in re.findall('href="/wiki/File:([^"]+)',s) if v.lower().endswith(('.jpg','.jpeg','.png'))))
 for f in fs[:limit]:
  if re.search('Man_eating|portrait_of|selfie',f,re.I):continue
  jobs.setdefault(f,cat)
 print(cat,len(fs),flush=True)
def fetch(item):
 f,cat=item
 k=hashlib.md5(f.encode()).hexdigest()
 name='w'+k[:14]+Path(f).suffix.lower()
 path=root/name
 url='https://upload.wikimedia.org/wikipedia/commons/'+k[0]+'/'+k[:2]+'/'+quote(f)
 try:
  d=get(url,path)
  with Image.open(path) as im:
   w,h=im.size
   if min(w,h)<450:return
   im.thumbnail((480,360));im.convert('RGB').save(root/(name+'.thumb.jpg'),quality=88)
  return dict(file=name,title=f,url=url,page='https://commons.wikimedia.org/wiki/File:'+quote(f),group=cat,width=w,height=h,sha256=hashlib.sha256(d).hexdigest())
 except Exception:return
with cf.ThreadPoolExecutor(4) as ex:
 rows=[]
 for r in ex.map(fetch,jobs.items()):
  if r:rows.append(r);(root/('extra.json' if extra else 'commons.json')).write_text(json.dumps(rows,ensure_ascii=False,indent=2))
print('downloaded',len(rows))
