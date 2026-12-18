"""Freeze review-only snapshots. Never overwrite a started queue."""
import json,sys,shutil,subprocess,hashlib
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor

name=sys.argv[1]
assert name in ('garden','actors-final','boat','study','snake')
garden=name=='garden'
r=Path('out/v1351-'+name)
r.mkdir()
src=Path('out/v1332-motion' if garden else 'out/v1333-motion')
if name=='study':src=Path('out/v1331-repair-motion')
if name=='snake':src=Path('out/v1331-stills')
code=r/'code'
shutil.copytree(src/'code',code,ignore=shutil.ignore_patterns('__pycache__'))
plan=json.loads((src/'plan.json').read_text())
plan.update(root=str(r),width=3840,samples=64,sulab_worker_limit=4,sulab_load_reserve_gib=18)
def patch(file,before,after):
    p=code/file
    s=p.read_text()
    assert s.count(before)==1,(file,before)
    p.write_text(s.replace(before,after))
if name=='study':
    plan.update(plan={'91':list(range(6,54))+list(range(186,210)),'92':list(range(24))},
                host_order={'sulab':[91,92],'max':[92,91],'studio':[91,92]})
elif name=='snake':
    plan.update(plan={'17':list(range(102,150))},host_order={h:[17] for h in plan['host_order']})
elif garden:
    plan.update(plan={'8':list(range(96,144))+[0]},host_order={h:[8] for h in plan['host_order']})
    for file in ['haiyan_v1.py','v1331_water.py']:
        shutil.copy2(Path('out/v1351-snake/code')/file,code/file)
    shutil.copy2('tools/v1351_garden.py',code)
    patch('haiyan_v1.py',"if self.snake and os.getenv('YMY_V1331'):","if self.snake:")
    patch('film_v4.py',"if os.getenv('YMY_V1331'):\n                from v1331_water","if os.getenv('YMY_FLICKER_MODE'):\n                from v1331_water")
    patch('film_v4.py','        flicker_setup(scene,shot)','        flicker_setup(scene,shot)\n        from v1351_garden import setup as court_setup\n        court_setup(scene)')
else:
    shutil.copy2('out/v1351/assets-boat/actors.blend' if name=='boat' else 'out/v1351/assets-final/actors.blend',code)
    patch('v1333_people.py',"str(ASSETS/'actors.blend')","str(Path(__file__).with_name('actors.blend'))")
    shutil.copy2('tools/v1351_garden.py',code)
    patch('v1331_vegetation.py',"                print('V1331_TREE_BED'", "                from v1351_garden import litter\n                litter(pos,half,h)\n                print('V1331_TREE_BED'")
    patch('v1331_vegetation.py',"soil=material('V1331 planted soil',(.043,.031,.018),.97)","from v1351_garden import surface\n                soil=surface('Mottled soil',(.022,.014,.007),(.104,.071,.032),4)")
    if name=='boat':
        plan['plan'].pop('13')
        plan['host_order']={h:[16] for h in plan['host_order']}
    else:plan['plan']['13'].append(54)
(r/'plan.json').write_text(json.dumps(plan,indent=2))
(r/'hashes.json').write_text(json.dumps({p.name:hashlib.sha256(p.read_bytes()).hexdigest() for p in code.iterdir() if p.is_file()},indent=2))
def send(dest):
    subprocess.run(['rsync','-a',str(r),dest],check=True)
with ThreadPoolExecutor(2) as pool:
    list(pool.map(send,['sulab:yanhongfei/yuanmingyuan-v2/out/','hfyan@100.75.220.69:ymy-cycles.C2DdBL/out/']))
t=Path('out/v1351-watch/tasks.json')
cfg=json.loads(t.read_text())
previous=Path(cfg['active_root'])
if not (previous/'started').exists() or (previous/'collected').exists():cfg.update(active_root=str(r))
if str(r) not in cfg['roots']:cfg['roots'].append(str(r))
t.with_suffix('.tmp').write_text(json.dumps(cfg))
t.with_suffix('.tmp').replace(t)
