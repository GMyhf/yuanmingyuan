"""Render upcoming shots on Macs while sulab advances in timeline order."""
import os
from pathlib import Path
import subprocess as sp
import sys
import time

studio = sys.argv[1] == 'studio'
host = 'sulabuser@100.100.56.83' if studio else 'sulab'
ssh = ['ssh','-o','BatchMode=yes','-o','ConnectTimeout=10','-p','2200']
remote = 'yanhongfei/yuanmingyuan-v2'
order = [8,17,13,91,92,16,4,5,11]
root = Path('out/v4/3840')
def active():
    return int(sp.check_output(ssh+[host, 'grep "^SHOT " '+remote+'/v4.log | tail -1'],text=True).split()[1])

def transfer(shot):
    folder=root/str(shot)
    dest=remote+'/'+str(folder)
    for attempt in range(5):
        try:
            sp.run(ssh+[host,'mkdir -p '+dest],check=True)
            sp.run(['rsync','-a','--ignore-existing','--exclude=.*','-e',' '.join(ssh),str(folder)+'/',host+':'+dest+'/'],check=True)
            return
        except sp.CalledProcessError:
            if attempt==4: raise
            time.sleep(10)

for shot in ([16,4] if studio else [91,92,5,11]):
    if order.index(active())>=order.index(shot):
        continue
    folder=root/str(shot)
    folder.mkdir(parents=True,exist_ok=True)
    transfer(shot)
    frames=[i for i in range(204 if shot==11 else 210) if not (folder/f'{i:04}.png').is_file()]
    if not frames: continue
    script='study' if shot in (91,92) else 'render'
    cmd=[sys.executable,'tools/cycles-'+script+'.py',str(shot),'3840','32','--queue']
    env=dict(os.environ,CYCLES_DEVICE='GPU',YMY_V4='1')
    with sp.Popen(cmd,env=env,stdin=sp.PIPE,stdout=sp.PIPE,text=True) as p:
        try:
            for i,f in enumerate(frames):
                if i%4==0 and order.index(active())>=order.index(shot):
                    break
                print(f,file=p.stdin,flush=True)
                for line in p.stdout:
                    if line.strip()==f'FRAME_DONE {f}':
                        print('DONE',shot,f,flush=True)
                        break
                else: raise RuntimeError((shot,f))
                if i%4==0: transfer(shot)
        finally:
            p.stdin.close()
            p.wait()
            transfer(shot)
print('FINISHED')
