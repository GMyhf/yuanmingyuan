"""Use steady intervals, excluding startup and wind-down, from both live logs."""
from pathlib import Path
from statistics import mean
from datetime import datetime
from collections import defaultdict
def records(path):
    for line in Path(path).read_text().splitlines():
        a=line.split()
        if len(a)>3 and a[2] in ('start','end','done','sample'):
            yield datetime.fromisoformat(' '.join(a[:2])).timestamp(),a[2:]
test=list(records('out/v83-dual.log'))
prod=list(records('out/v83-film/render.log'))
start=test[0][0]
warm=max(t for t,a in test if a[0]=='done' and int(a[2])<96)
end=min([t for t,a in test if a[0]=='end'] or [test[-1][0]])
uids=list(dict.fromkeys(a[1] for t,a in prod if a[0]=='start' and a[1].startswith('GPU')))[:3]
pre=defaultdict(list)
steady=defaultdict(list)
for t,a in prod:
    if a[0]!='done':continue
    d=float(a[4])
    if t<start:pre[a[1]].append(d)
    if t-d>=warm-4 and t<=end:steady[a[1]].append(d)
for t,a in test:
    if a[0]=='done' and int(a[2])>=96 and t<=end:
        steady[a[1]].append(float(a[3]))
single=double=0
for i,uid in enumerate(uids,1):
    baseline=pre[uid][-10:]
    single+=60/mean(baseline)
    print(i,round(mean(baseline),2),steady[uid],steady[str(i)])
    for k in (uid,str(i)):
        if steady[k]:double+=60/mean(steady[k])
print('steady intervals',sum(len(steady[k]) for k in uids+['1','2','3']))
print('single, double, percent change',single,double,100*(double/single-1))
for k in ['max','studio']:print(k,mean(pre[k][-10:]),steady[k])
print('test frames',sum(a[0]=='done' for t,a in test),'end of overlap',datetime.fromtimestamp(end))
