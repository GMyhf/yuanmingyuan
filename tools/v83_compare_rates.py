"""Compare completed steady-state intervals; count worker rates, not file replicas."""
from pathlib import Path
from statistics import mean
from datetime import datetime
from collections import defaultdict

def records(path):
    for row in Path(path).read_text().splitlines():
        a=row.split()
        if len(a)>3 and a[2] in ('start','end','done','sample'):
            yield datetime.fromisoformat(' '.join(a[:2])).timestamp(),a[2:]

production=list(records('out/v83-film/render.log'))
reference=next(records('out/v83-dual.log'))[0]
cards=list(dict.fromkeys(a[1] for t,a in production if a[0]=='start' and a[1].startswith('GPU')))[:3]
def rates(data):
    return [60/mean(data[k]) if data[k] else 0 for k in [*cards,'1','2','3']]

def measure(name):
    test=list(records(f'out/v83-{name}.log'))
    start=test[0][0]
    first={}
    for t,a in test:
        if a[0]=='done':first.setdefault(a[1],t)
    if len(first)<3:
        print(name,'warming up',first)
        return
    warm=max(first.values())
    end=min([t for t,a in test if a[0]=='end'] or [test[-1][0]])
    baseline=defaultdict(list)
    stable=defaultdict(list)
    for t,a in production:
        if a[0]!='done':continue
        d=float(a[4])
        if t<reference:baseline[a[1]].append(d)
        if t-d>=warm-4 and t<=end:stable[a[1]].append(d)
    for t,a in test:
        if a[0]=='done' and first[a[1]]<t<=end:
            stable[a[1]].append(float(a[3]))
    base=rates({k:baseline[k][-10:] for k in cards}|{'1':[],'2':[],'3':[]})
    print(name,'common single baseline (10 frames per card):',round(sum(base),3))
    for i,k in enumerate(cards,1):
        print(i,stable[k],stable[str(i)])
    r=rates(stable)
    if min(r)>0:
        print('GPU rates', [round(a+b,3) for a,b in zip(r,r[3:])], 'total',round(sum(r),3))
        print('Macs',[(k,len(stable[k]),round(mean(stable[k]),2)) for k in ['max','studio'] if stable[k]])
        print('samples',sum(len(stable[k]) for k in cards+['1','2','3']))
        print('peak GPU memory MiB',max(int(v.split(',')[2]) for t,a in test if a[0]=='sample' for v in a[2:5]))
    print('test frames',sum(a[0]=='done' for t,a in test),'end of overlap',datetime.fromtimestamp(end))
for name in ('dual','eight'):measure(name)
