"""Non-overlapping Fuhai and zodiac ranges, collected directly by M4 Max."""
import fcntl, os, subprocess, sys
from pathlib import Path

name = sys.argv[1]
shot = int(sys.argv[2]) if len(sys.argv)>2 else 16
frames = {16: {'max': range(140), 'studio': range(140, 210)},
          17: {'max': range(90, 170), 'studio': range(170, 210)}}[shot][name]
root = Path('out/v61/3840')
root.mkdir(parents=True, exist_ok=True)
lock = (root / f'.{name}-{shot}.lock').open('w')
fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
def missing():
    return [str(i) for i in frames if not (root / str(shot) / f'{i:04}.png').exists()]
todo = missing()
if todo:
    subprocess.run([sys.executable, '-u', 'tools/cycles-render.py', str(shot), '3840', '32', *todo],
                   env=dict(os.environ, YMY_V5='1', YMY_V6=str(int(shot == 17)), YMY_V61='1', CYCLES_DEVICE='GPU'), check=True)
assert not missing()
(root / (name.upper() + ('_DONE' if shot == 16 else '_17_DONE'))).touch()
