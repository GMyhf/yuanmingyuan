"""V14.0 三段 5 秒 1080p 动态。prepare 三台各自执行；run 只在 Studio 执行。
boat-prepare / boat-run：舟行橹板与水线泡沫修正后的单镜补渲，独立目录 out/v140-boat。"""
import hashlib, json, shutil, sys
from pathlib import Path
import v140_still as base

SRC = Path('out/v140-still')
r = base.r = Path('out/v140-motion')
base.watch = Path('out/v140-motion-watch')
FRAMES = list(range(90, 210))
OLD = '        from v140_cine import direct\n        direct(scene,cam,sun,shot,f)\n'
NEW = '        from v140_motion import animate,restore\n        animate(scene,cam,sun,shot,f)\n'
DONE = "        print('FRAME_DONE',f,flush=True)\n"


def prepare():
    r.mkdir()
    for s in ('5', '13', '16'):
        code = r / 'code' / s
        shutil.copytree(SRC / 'code' / s, code, ignore=shutil.ignore_patterns('__pycache__'))
        film = code / 'film_v4.py'
        text = film.read_text()
        assert text.count(OLD) == text.count(DONE) == 1, film
        film.write_text(text.replace(OLD, NEW).replace(DONE, '        restore()\n' + DONE))
        for name in ('v140_cine.py', 'v140_motion.py'):
            shutil.copy2(base.here / name, code)
    plan = json.loads((SRC / 'plan.json').read_text())
    # 方壶 worker 实测约 24 GiB，另两镜约 15 GiB；四卡并发按 22 GiB 预留
    plan.update(root=str(r), width=1920, samples=192, sulab_load_reserve_gib=22, plan={s: FRAMES for s in ('5', '13', '16')},
                code_roots={s: f'{r}/code/{s}' for s in ('5', '13', '16')})
    (r / 'plan.json').write_text(json.dumps(plan, indent=2))
    total = hashlib.sha256()
    for p in sorted(r.rglob('*')):
        if p.is_file():
            total.update(f'{p.relative_to(r)} {hashlib.sha256(p.read_bytes()).hexdigest()}\n'.encode())
    print('SNAPSHOT', total.hexdigest())


def boat_prepare(src=Path('out/v140-motion')):
    r = base.r
    r.mkdir()
    code = r / 'code' / '16'
    shutil.copytree(src / 'code' / '16', code, ignore=shutil.ignore_patterns('__pycache__'))
    for name in ('v140_cine.py', 'v140_motion.py'):
        shutil.copy2(base.here / name, code)
    # 水线轮廓的前两点取自翘出水面的橹板角，泡沫会被拉离船身
    line = code / 'fuhai_boatline.json'
    data = json.loads(line.read_text())
    assert data['hull'][:2] == [[-7.15, 6.774], [-7.141, 6.758]]
    data['hull'] = data['hull'][2:]
    line.write_text(json.dumps(data))
    plan = json.loads((src / 'plan.json').read_text())
    plan.update(root=str(r), plan={'16': FRAMES}, code_roots={'16': str(code)}, shot_revisions={'16': '1333'},
                sulab_load_reserve_gib=16, host_order={h: [16] for h in ('sulab', 'max', 'studio')})
    (r / 'plan.json').write_text(json.dumps(plan, indent=2))
    total = hashlib.sha256()
    for p in sorted(r.rglob('*')):
        if p.is_file():
            total.update(f'{p.relative_to(r)} {hashlib.sha256(p.read_bytes()).hexdigest()}\n'.encode())
    print('SNAPSHOT', total.hexdigest())


if __name__ == '__main__':
    if sys.argv[1].startswith('boat-'):
        base.r, base.watch = Path('out/v140-boat'), Path('out/v140-boat-watch')
    {'prepare': prepare, 'run': base.run, 'boat-prepare': boat_prepare, 'boat-run': base.run}[sys.argv[1]]()
