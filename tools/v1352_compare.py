"""Assemble same-time A/B comparisons; no production or publication side effects."""
import cv2 as c,numpy as np,json,re,collections
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
from v1352_finish import movie,out
r=Path('out/v1352-detail')
cfg=json.loads((r/'plan.json').read_text())
def audit(root):
    assert (root/'collected').exists()
    expected={(s,f) for s,fs in json.loads((root/'plan.json').read_text())['plan'].items() for f in fs}
    rows=re.findall(r' done (\S+) (\d+) (\d+) ',(root/'render.log').read_text())
    assert len(rows)==len(expected) and {(s,int(f)) for host,s,f in rows}==expected
    return collections.Counter('sulab' if k.startswith('GPU') else k for k,s,f in rows)
def compare(s):
    x,y,w,h=cfg['boxes'][s]
    records=[];pairs=[]
    def frames():
        for f in cfg['plan'][s]:
            p=r/'3840'/s/f'{f:04}.png'
            a=c.imread(str(Path('out/v1351-film/3840')/s/p.name))[y:y+h,x:x+w]
            b=c.imread(str(p));assert a.shape==b.shape==(h,w,3)
            assert b.std()>10
            # A small static crop verifies registration away from moving geometry.
            roi={'13':(0,0,370,240),'16':(0,0,460,230),'8':(0,0,530,220),'17':(0,0,600,240)}[s]
            u,v,W,H=roi
            old=a[v:v+H,u:u+W];new=b[v+4:v+H-4,u+4:u+W-4]
            _,score,_,peak=c.minMaxLoc(c.matchTemplate(old,new,c.TM_CCOEFF_NORMED))
            assert peak==(4,4) and score>.94,(s,f,score,peak)
            records.append([f,round(score,5)])
            pair=np.hstack([a,b])
            if len(records) in (1,24,48):
                pairs.append(c.resize(pair,(840,round(420*h/w)),interpolation=c.INTER_AREA))
            if len(records)==24:c.imwrite(str(out/f'look{s}.png'),pair)
            yield pair
    movie('look'+s,w*2,h,frames())
    c.imwrite(str(out/f'look{s}.jpg'),np.vstack(pairs),[1,95])
    return records
if __name__=='__main__':
    counts={name:audit(Path('out')/('v1352-'+name)) for name in ['motion','detail']}
    print(counts,flush=True)
    with ThreadPoolExecutor(2) as pool:
        data=dict(zip(cfg['plan'],pool.map(compare,cfg['plan'])))
    (out/'detail-checks.json').write_text(json.dumps(dict(hosts=counts,registration=data),indent=2))
