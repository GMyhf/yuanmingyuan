"""Resume only the V7 frames assigned to this Mac."""
import fcntl, os, subprocess, sys
from pathlib import Path

name = sys.argv[1]
extra = '--haiyan' in sys.argv
assigned = {'max': range(126,182), 'studio': range(182,204)}[name] if extra else range(210)
tail = '--tail' in sys.argv
if tail:
    assert extra
    assigned = range(204,210)
root = Path('out/v7-film/3840')
root.mkdir(parents=True, exist_ok=True)
lock = (root / f'.{name}.lock').open('w')
fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
for shot in ((8,) if extra else {'max': (17,13), 'studio': (92,)}[name]):
    def missing():
        return [str(i) for i in assigned if not (root/str(shot)/f'{i:04}.png').is_file()]
    todo = missing()
    if todo:
        script = 'study' if shot == 92 else 'render'
        env = dict(os.environ, YMY_V4='1', YMY_V5='1', YMY_V6=str(int(shot != 92)),
                   YMY_V7_FILM='1', YMY_V7_SAMPLE=str(int(shot in (8,17))),
                   YMY_FIXES='1', CYCLES_DEVICE='GPU')
        subprocess.run([sys.executable, '-u', f'tools/cycles-{script}.py', str(shot),
                        '3840', '32', *todo], env=env, check=True)
    assert not missing()
(root / (name.upper()+('_TAIL_DONE' if tail else '_8_DONE' if extra else '_DONE'))).touch()
