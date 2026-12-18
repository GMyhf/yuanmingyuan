"""Prepare approved film inputs once, or validate the frozen queue before dispatch."""
import hashlib,json,sys,shutil,subprocess as sp
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
r=Path('out/v1351-film')
v=Path('out/v1351-review')
old=Path('out/v1330-film')
def read(p):return json.loads(p.read_text())
def save(p,x):p.write_text(json.dumps(x,indent=2,ensure_ascii=False))
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
shots=read(v/'review-only.json')['proposed_shots']
assert read(r/'approval.json')['accepted']==list(map(int,shots))==[8,17,13,91,92,16,5,11]
plan=dict(root=str(r),production=True,approval_root=str(r),width=3840,samples=64,shot_samples={},shot_revisions={},plan={},code_roots={},flicker_mode='imports',cycles_source='out/v1339-source',source_materials=True,composition_cases=str(r/'camera.json'),sulab_worker_limit=4,sulab_load_reserve_gib=30,spread_shots=True,tail_balance=True,release_authorized=False,host_order=dict(sulab=[8,13,16,5,17,11,91,92],max=[11,13,16,5,8,17,91,92],studio=[92,91,17,5,16,13,8,11]))
seeds=[]
inputs=read(v/'input-sha256.json')
for s,a in shots.items():
    src=Path(a['root']);cfg=read(src/'plan.json')
    assert sorted(cfg['plan'][s])==a['frames'] and cfg['samples']==a['samples']
    plan['shot_samples'][s]=a['samples']
    plan['shot_revisions'][s]=cfg['revision']
    plan['code_roots'][s]=str(src/'code')
    plan['plan'][s]=sorted(a['frames']+a['missing'])
    assert plan['plan'][s]==list(range(204 if s=='11' else 210))
    for f in a['frames']:
        p=src/'3840'/s/f'{f:04}.png'
        seeds.append(dict(shot=int(s),frame=f,source=str(p)))
assert len(seeds)==386 and sum(map(len,plan['plan'].values()))==1674
assert plan['shot_samples']=={'8':64,'17':64,'13':64,'16':64,'91':64,'92':64,'5':48,'11':96}
hashes=read(v/'candidate-hashes.json')
if sys.argv[1]=='prepare':
    assert not (r/'started').exists()
    shutil.copyfile(v/'proposed-camera.json',r/'camera.json')
    shutil.copytree(old/'assembly',r/'assembly')
    shutil.copyfile(old/'audio-reference.json',r/'audio-reference.json')
    save(r/'plan.json',plan);save(r/'selected-cut-plan.json',shots)
    save(r/'seed-reuse.json',seeds)
    reuse={p:h for p,h in (read(old/'frame-sha256.json')|read(old/'reuse-sha256.json')).items() if Path(p).parent.name in ('4','9','90')}
    assert len(reuse)==582
    save(r/'reuse-sha256.json',reuse)
    for row in seeds:
        p=Path(row['source']);dest=r/'3840'/p.parent.name/p.name
        dest.parent.mkdir(exist_ok=True,parents=True)
        shutil.copyfile(p,dest)
    assert all(sha(Path(p))==h for p,h in inputs.items())
    inputs[str(r/'camera.json')]=sha(r/'camera.json')
    script="""import hashlib,json
from pathlib import Path
expected="""+repr(inputs)+"""
print(json.dumps([p for p,h in expected.items() if not Path(p).is_file() or hashlib.sha256(Path(p).read_bytes()).hexdigest()!=h]))
"""
    def probe(pair):
        host,wd=pair
        sp.run(['rsync','-aR',str(r/'camera.json'),str(r/'plan.json'),host+':'+wd+'/'],check=True)
        bad=json.loads(sp.check_output(['ssh',host,'cd '+wd+' && python3 -'],input=script,text=True,timeout=180))
        assert not bad,(host,bad[:5])
        return host
    with ThreadPoolExecutor(2) as pool:
        checked=list(pool.map(probe,[('sulab','yanhongfei/yuanmingyuan-v2'),('hfyan@100.75.220.69','ymy-cycles.C2DdBL')]))
    save(r/'preflight.json',dict(hosts=checked,hashes=len(inputs),camera=sha(r/'camera.json'),plan=sha(r/'plan.json'),approval=sha(r/'approval.json')))
    (r/'prepared.done').touch()
assert (r/'prepared.done').exists() and read(r/'plan.json')==plan
for key,h in read(r/'preflight.json').items():
    if key in ('camera','plan','approval'):assert sha(r/(key+'.json'))==h
for row in seeds:
    p=Path(row['source']);assert sha(r/'3840'/p.parent.name/p.name)==hashes[str(p)]
print('Approved 8 shots: 386 verified seeds, 1288 missing at preparation, 582 unchanged.')
