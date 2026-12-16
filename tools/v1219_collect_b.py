"""Collect the acknowledged M4 continuation without launching another worker."""
from pathlib import Path
import subprocess as sp,time,json
root=Path('out/v1219')
ssh=['ssh','-oBatchMode=yes','-oConnectTimeout=6','hfyan@100.75.220.69']
remote='ymy-cycles.C2DdBL/out/v1219/b'
while True:
    result=sp.run(ssh+[f'test -f {remote}/baked.done'],timeout=12)
    if result.returncode==0:break
    if result.returncode!=1:print('M4 state unknown; not treating as idle',result.returncode,flush=True)
    time.sleep(20)
for name in ('geo','simulation.json','bake-metrics.json','baked.done','resume-max.log','resume-max.err','handoff-max.json'):
    sp.run(['rsync','-a','--timeout=90','-e','ssh -oBatchMode=yes -oConnectTimeout=6',f'hfyan@100.75.220.69:{remote}/{name}',str(root/'b')+'/'],check=True)
assert len(list((root/'b/geo').glob('*.npz')))==72
assert 'CHECKPOINT_HASHES_UNCHANGED' in (root/'b/resume-max.log').read_text()
(root/'b/synced.done').write_text('M4 continuation collected; checkpoints 1-11 sulab, 12-27 Studio, 28-72 M4\n')
assert all((root/c/'synced.done').exists() for c in ('a','b','c'))
(root/'trials.collected').touch()
sp.run(['/opt/homebrew/bin/uv','run','--offline','--no-project','--with','numpy','--with','scipy','--with','pillow','python','tools/v1219_analyse.py'],check=True)
p=root/'analysis-b.json';r=json.loads(p.read_text());r['execution']=[{'host':'sulab','frames':[1,11]},{'host':'studio','frames':[12,27]},{'host':'max','frames':[28,72]}];p.write_text(json.dumps(r,indent=2)+'\n')
(root/'analysis.done').touch()
print('All three trials collected and analysed',flush=True)
