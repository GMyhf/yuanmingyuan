"""One owner per independent bake; no automatic retry after lost connections."""
from pathlib import Path
import subprocess as sp,sys,time,json,shlex
from concurrent.futures import ThreadPoolExecutor,as_completed
root=Path('out/v1219')
if (root/'trials.collected').exists():sys.exit(0)
(root/'trials.started').open('x').close()
hosts={'b':('sulabuser@100.100.56.83','yanhongfei/yuanmingyuan-v2','2200','out/v1219/toolchain/blender-4.5.3-linux-x64/blender',12),
       'c':('hfyan@100.75.220.69','ymy-cycles.C2DdBL','', '/Volumes/Blender/Blender.app/Contents/MacOS/Blender',12)}
def run(case):
    cfg=json.loads((root/case/'params.json').read_text())
    if case=='a':
        command=['nice','-n','12','/Volumes/Blender/Blender.app/Contents/MacOS/Blender','-b','-t','10','--python-exit-code','1','-P',str(root/'code/v1219_bake.py'),'--',case]
    else:
        host,folder,port,binary,threads=hosts[case]
        ssh=['ssh','-T','-oBatchMode=yes','-oConnectTimeout=6','-oServerAliveInterval=15','-oServerAliveCountMax=4']+(['-p',port] if port else [])
        sp.run(ssh+[host,f'mkdir -p {folder}/out/v1219/{case}'],check=True)
        sp.run(['rsync','-a','--timeout=90','-e',shlex.join(ssh),str(root/'code'),str(root/case),f'{host}:{folder}/out/v1219/'],check=True)
        worker=['nice','-n','12',binary,'-b','-t',str(threads),'--python-exit-code','1','-P','out/v1219/code/v1219_bake.py','--',case]
        command=ssh+[host,f'cd {folder} && echo V1219_PID $$ && exec '+shlex.join(worker)]
    started=time.time();print('START',case,cfg['host'],time.strftime('%F %T'),flush=True)
    with (root/case/'bake.log').open('x') as out,(root/case/'bake.err').open('x') as err:
        process=sp.Popen(command,stdin=sp.DEVNULL,stdout=out,stderr=err)
        (root/case/'coordinator-pid').write_text(str(process.pid)+'\n')
        code=process.wait()
    if code:raise RuntimeError(f'{case}: exit {code}; inspect host before any retry')
    if case!='a':
        for name in ('geo','simulation.json','bake-metrics.json','baked.done'):
            sp.run(['rsync','-a','--timeout=90','-e',shlex.join(ssh),f'{host}:{folder}/out/v1219/{case}/{name}',str(root/case)+'/'],check=True)
    assert (root/case/'baked.done').exists()
    assert len(list((root/case/'geo').glob('*.npz')))==72
    (root/case/'synced.done').write_text(str(time.time()-started)+'\n')
    print('COLLECTED',case,'72 frames','seconds',round(time.time()-started,1),flush=True)
with ThreadPoolExecutor(3) as ex:
    futures=[ex.submit(run,case) for case in ('a','b','c')]
    failures=[]
    for future in as_completed(futures):
        try:future.result()
        except Exception as e:failures.append(str(e));print('FAILED',e,flush=True)
if failures:raise RuntimeError('; '.join(failures))
(root/'trials.collected').touch()
