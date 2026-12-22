"""V14.0 六张 4K 静帧（三个机位 × 两种光线）。
  prepare  三台各自执行：从已冻结快照建 out/v140-still/code，打印哈希
  run      只在 Studio 执行：巡检 + 单一调度队列，汇齐即停
不改旧快照，不补渲正片。"""
import hashlib, json, os, shutil, subprocess as sp, sys
from pathlib import Path

r = Path('out/v140-still')
watch = Path('out/v140-still-watch')
here = Path(__file__).resolve().parent
SOURCES = {'13': 'out/v1362-full/code/13', '16': 'out/v1362-full/code/16', '5': 'out/v1332-motion/code'}
PLAN = dict(root=str(r), width=3840, samples=128, shot_samples={}, flicker_mode='imports',
            shot_revisions={'13': '1333', '16': '1333', '5': '1332'},
            code_roots={s: f'{r}/code/{s}' for s in SOURCES},
            plan={'5': [100, 101], '13': [150, 151], '16': [154, 155]},
            parallel_small_shots=True, spread_shots=True, fail_on_worker_error=True,
            sulab_worker_limit=4, sulab_load_reserve_gib=21,
            host_order={'sulab': [5, 13, 16], 'max': [16, 13, 5], 'studio': [16, 13, 5]})
ANCHOR = "        path=root/f'{f:04}.png'\n"


def prepare():
    r.mkdir()
    for s, src in SOURCES.items():
        code = r / 'code' / s
        shutil.copytree(src, code, ignore=shutil.ignore_patterns('__pycache__'))
        film = code / 'film_v4.py'
        text = film.read_text()
        assert text.count(ANCHOR) == 1, film
        film.write_text(text.replace(ANCHOR, '        from v140_cine import direct\n        direct(scene,cam,sun,shot,f)\n' + ANCHOR))
        shutil.copy2(here / 'v140_cine.py', code)
    (r / 'plan.json').write_text(json.dumps(PLAN, indent=2))
    total = hashlib.sha256()
    for p in sorted(r.rglob('*')):
        if p.is_file():
            total.update(f'{p.relative_to(r)} {hashlib.sha256(p.read_bytes()).hexdigest()}\n'.encode())
    print('SNAPSHOT', total.hexdigest())


def run():
    assert not (r / 'started').exists() and not watch.exists()
    watch.mkdir()
    (watch / 'tasks.json').write_text(json.dumps(dict(roots=[str(r)], active_root=str(r), reason_when_unstarted='preparing')))
    with (watch / 'log').open('w') as log, (r / 'render.log').open('w') as out, (r / 'render.err').open('w') as err:
        monitor = sp.Popen([sys.executable, 'tools/v1351_watch.py'], env={**os.environ, 'YMY_WATCH_ROOT': str(watch)}, stdout=log, stderr=sp.STDOUT)
        try:
            sp.run([sys.executable, '-u', str(here / 'v83_queue.py'), '--review', str(r / 'plan.json')], stdout=out, stderr=err, check=True)
        finally:
            (watch / 'stop').touch()
            monitor.wait()


if __name__ == '__main__':
    {'prepare': prepare, 'run': run}[sys.argv[1]]()
