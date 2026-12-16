"""V12.21 一次性协调：已完成的控制组先渲染，不占正在求解的 Mac。"""
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
import subprocess as sp,time,json,shlex,hashlib
root=Path('out/v1221')
if (root/'complete.done').exists():raise SystemExit
(root/'run.started').open('x').close()
def stage(text):
    plan=json.loads((root/'plan.json').read_text());plan['stage']=text
    tmp=root/'plan.tmp';tmp.write_text(json.dumps(plan,indent=2)+'\n');tmp.replace(root/'plan.json')
    print(time.strftime('%F %T'),text,flush=True)
def wait(case):
    while not (root/case/'synced.done').exists():
        # 不自动重试失败的原生求解。
        if 'FAILED' in (root/'trials.log').read_text():raise RuntimeError('Solve failed; inspect host before retry')
        time.sleep(10)
    assert len(list((root/case/'geo').glob('*.npz')))==72

def sync(host,folder,port,case):
    ssh=['ssh','-oBatchMode=yes','-oConnectTimeout=6']+(['-p',port] if port else [])
    target='out/v1221-control' if case=='control' else 'out/v1221'
    sp.run(ssh+[host,f'mkdir -p {folder}/{target} {folder}/out/v1221/{case}'],check=True)
    sp.run(['rsync','-a','--exclude=__pycache__','--timeout=90','-e',shlex.join(ssh),target+'/code',f'{host}:{folder}/{target}/'],check=True)
    # 仅发布渲染需要的导出，不同步或更改原始缓存。
    for name in ('geo','simulation.json'):
        sp.run(['rsync','-a','--timeout=90','-e',shlex.join(ssh),str(root/case/name),f'{host}:{folder}/out/v1221/{case}/'],check=True)

def render(case):
    target=Path('out/v1221-control') if case=='control' else root
    if (target/'collected').exists():return
    stage('sync and render '+case)
    with ThreadPoolExecutor(2) as ex:
        jobs=[ex.submit(sync,'sulabuser@100.100.56.83','yanhongfei/yuanmingyuan-v2','2200',case),ex.submit(sync,'hfyan@100.75.220.69','ymy-cycles.C2DdBL','',case)]
        for job in jobs:job.result()
    (target/'render.started').open('x').close()
    with (target/'render.log').open('a') as out,(target/'render.err').open('a') as err:
        sp.run(['/usr/bin/python3','-u','tools/v83_queue.py','--v1221-control' if case=='control' else '--v1221'],stdout=out,stderr=err,check=True)
    assert (target/'collected').exists()

wait('control');render('control');stage('control 48 collected; waiting for combo solve')
wait('combo');stage('analyse both complete caches')
sp.run(['uv','run','--offline','--no-project','--with','numpy','--with','pillow','--with','scipy','python','tools/v1221_analyse.py'],check=True)
manifest={'solver_version':'4.5.18','renderer_version':'5.2.5','cases':{},'render_source_sha256':{p.name:hashlib.sha256(p.read_bytes()).hexdigest() for p in (root/'code').glob('*.py')}}
for case in ('control','combo'):
    folder=root/case
    manifest['cases'][case]={'parameters':json.loads((folder/'params.json').read_text()),'collision_sha256':hashlib.sha256((folder/'collision.npz').read_bytes()).hexdigest(),'geometry_sha256':{p.name:hashlib.sha256(p.read_bytes()).hexdigest() for p in sorted((folder/'geo').glob('*.npz'))}}
(root/'manifest.json').write_text(json.dumps(manifest,indent=2)+'\n')
render('combo');stage('all 96 source frames collected; package and visual review pending')
sp.run(['uv','run','--offline','--no-project','--with','numpy','--with','pillow','python','tools/v1221_finish.py'],check=True)
(root/'packaged.done').touch()
