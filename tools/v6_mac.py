"""Dedicated non-overlapping Mac shots. M4 pulls Studio results before encoding."""
from pathlib import Path
import sys,os,subprocess,fcntl

root=Path('out/v6-film/3840')
root.mkdir(parents=True,exist_ok=True)
name=sys.argv[1]
lock=(root/f'.{name}.lock').open('w')
fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
for shot in {'studio':[9],'max':[4]}[name]:
    missing=[str(i) for i in (range(108,336) if shot==9 else range(210)) if not (root/str(shot)/f'{i:04}.png').exists()]
    if missing:
        script='study' if shot in (91,92) else 'render'
        subprocess.run([sys.executable,'tools/cycles-'+script+'.py',str(shot),'3840','32',*missing],
                       env=dict(os.environ,YMY_V5='1',YMY_V6='1',YMY_V6_FILM='1',YMY_V4='1',CYCLES_DEVICE='GPU'),check=True)
    assert all((root/str(shot)/f'{i:04}.png').exists() for i in (range(108,336) if shot==9 else range(210)))
(root/(name.upper()+'_DONE')).touch()
