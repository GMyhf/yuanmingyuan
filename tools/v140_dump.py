"""把冻结快照里的镜头转存成自带贴图的 .blend，供试镜和换机位使用。只在 sulab 项目根目录运行。
python tools/v140_dump.py <镜头:物理卡> ...   输出 out/v140-test/scenes/<镜头>.blend，旧快照不改。"""
import os, shutil, subprocess as sp, sys, time
from pathlib import Path

ROOT = Path('out/v140-test')
# 镜头：冻结代码、修订号、转存帧
SHOTS = {8: ('v1351-garden/code', 1332, 105), 17: ('v1351-snake/code', 1331, 105), 11: ('v1349-motion/code', 1349, 102),
         4: ('v1351-snake/code', 1331, 105), 91: ('v1351-study/code', 1331, 105), 92: ('v1351-study/code', 1331, 60),
         90: ('v1351-garden/code', None, 60)}
CALL = 'bpy.ops.render.render(write_still=True)'
SAVE = '''"""由 v140_dump.py 写入：代替渲染，存盘后退出。"""
import os
from pathlib import Path
import bpy


def save(shot):
    bpy.context.scene['v140_shot'] = int(shot)
    bpy.ops.file.pack_all()
    path = Path('out/v140-test/scenes').absolute() / f'{shot}.blend'
    bpy.ops.wm.save_as_mainfile(filepath=str(path), compress=False)
    print('DUMPED', shot, flush=True)
    os._exit(0)
'''


def environment(shot, revision, card):
    env = dict(os.environ, YMY_V83=str(ROOT / 'dump'), YMY_V4='1', CYCLES_DEVICE='GPU', YMY_AUTO_THREADS='1', CUDA_VISIBLE_DEVICES=card)
    on = lambda text: env.update({k: '1' for k in text.split()})
    if shot in (8, 17, 90):
        on('YMY_V5 YMY_FIXES YMY_V8 YMY_V81 YMY_V82')
        env.update(YMY_V6=str(int(shot != 90)), YMY_V7_SAMPLE=str(int(shot != 90)))
        if shot != 90:
            on('YMY_HAIYAN')
    elif shot in (4, 11):
        on('YMY_FUHAI YMY_V5')
    else:
        on('YMY_V5 YMY_DESK')
    if revision == 1332:
        env['YMY_FLICKER_MODE'] = 'imports'
    elif revision:
        on('YMY_REVIEW')
        env['YMY_REVIEW_ASSETS'] = 'out/v1327/assets'
        if revision >= 1328:
            on('YMY_REVIEW_1328')
            env['YMY_REVIEW_NEW_ASSETS'] = 'out/v1328/assets'
        if revision >= 1329:
            on('YMY_REVIEW_1329')
        if revision >= 1331:
            on('YMY_V1331')
            env['YMY_V1331_ASSETS'] = 'out/v1331/assets'
        if revision >= 1334:
            on('YMY_V1334')
        if revision >= 1337:
            on('YMY_V1335_MATERIALS')
            env.update(YMY_CYCLES_SOURCE='out/v1339-source', YMY_V1337_CASES='out/v1351-film/camera.json')
    return env


def main():
    (ROOT / 'scenes').mkdir(parents=True, exist_ok=True)
    (ROOT / 'log').mkdir(exist_ok=True)
    jobs = []
    for item in sys.argv[1:]:
        shot, card = item.split(':')
        shot = int(shot)
        source, revision, frame = SHOTS[shot]
        assert not (ROOT / 'scenes' / f'{shot}.blend').exists(), shot
        code = ROOT / 'code' / str(shot)
        if code.exists():
            shutil.rmtree(code)              # 只会是本脚本自己上次的副本
        shutil.copytree(Path('out') / source, code, ignore=shutil.ignore_patterns('__pycache__'))
        (code / 'v140_dump.py').write_text(SAVE)
        for name in ('film_v4.py', 'opening_v2.py', 'cycles-study.py'):
            p = code / name
            p.write_text(p.read_text().replace(CALL, f"__import__('v140_dump').save({shot})"))
        if shot == 4:                        # 蓬岛近看时旧树冠是散片，换成第 8、11、13 镜已用的树木资产
            p = code / 'v1331_vegetation.py'
            t = p.read_text()
            assert t.count('shot not in (8,13,11)') == 1 and t.count('150 if shot==8 else 100') == 1
            p.write_text(t.replace('shot not in (8,13,11)', 'shot not in (8,13,11,4)').replace('150 if shot==8 else 100', '150 if shot==8 else 520 if shot==4 else 100'))
        script = 'cycles-study.py' if shot in (91, 92) else 'cycles-render.py'
        log = (ROOT / 'log' / f'dump-{shot}.log').open('w')
        jobs.append((shot, sp.Popen([sys.executable, '-u', str(code / script), str(shot), '1280', '16', str(frame)],
                                    env=environment(shot, revision, card), stdin=sp.DEVNULL, stdout=log, stderr=sp.STDOUT)))
        time.sleep(3)
    for shot, job in jobs:
        job.wait()
        path = ROOT / 'scenes' / f'{shot}.blend'
        print(shot, job.returncode, round(path.stat().st_size / 2**20) if path.exists() else 'MISSING', flush=True)


if __name__ == '__main__':
    main()
