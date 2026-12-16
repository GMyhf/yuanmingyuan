from pathlib import Path
import sys, os, time, subprocess as sp, fcntl
root=Path('out/v6-film/3840')
name=sys.argv[1]
lock=(root/'.corridor.lock').open('w')
fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
frames={'extra':range(80,110),'max':range(110,166),'studio':range(166,210)}[name]
host='sulab' if name in ('max','extra') else 'sulabuser@100.100.56.83'
ssh='ssh -o BatchMode=yes -o ConnectTimeout=10'+(' -p 2200' if name=='studio' else '')
dest=host+':yanhongfei/yuanmingyuan-v2/out/v6-film/3840/13/'
folder=root/'13'
folder.mkdir(exist_ok=True)
def sync():
    paths=[str(folder/f'{i:04}.png') for i in frames if (folder/f'{i:04}.png').is_file()]
    return bool(paths) and sp.call(['rsync','-a','--ignore-existing','--timeout=90','-e',ssh,*paths,dest])==0
missing=[str(i) for i in frames if not (folder/f'{i:04}.png').exists()]
if missing:
    p=sp.Popen([sys.executable,'-u','tools/cycles-render.py','13','3840','32',*missing],env=dict(os.environ,YMY_V4='1',YMY_V5='1',YMY_V6='1',YMY_V6_FILM='1',CYCLES_DEVICE='GPU'))
    while p.poll() is None:
        try: p.wait(timeout=35)
        except sp.TimeoutExpired: sync()
    if p.returncode: sys.exit(p.returncode)
while not sync(): time.sleep(30)
print('SYNCED',name,len(frames))
