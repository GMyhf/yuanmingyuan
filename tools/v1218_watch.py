"""Read-only pre-bake and render monitor; never dispatch speculative copies."""
import subprocess as sp,time,json
from pathlib import Path
root=Path('out/v1218')
nextmac=0
while not (root/'collected').exists():
    stage='render' if (root/'baked.done').exists() else 'serial FLIP bake: no separable frames yet'
    now=time.monotonic()
    commands={'sulab':['ssh','-oBatchMode=yes','-oConnectTimeout=6','sulab','nvidia-smi --query-gpu=index,memory.used,utilization.gpu --format=csv,noheader; nvidia-smi --query-compute-apps=gpu_uuid,pid --format=csv,noheader; pgrep -af "[c]ycles-render.*v1218" || true']}
    if now>=nextmac:
        nextmac=now+60
        c='ioreg -r -c IOAccelerator | grep -oE "Device Utilization[^,]+"; pgrep -fl "[c]ycles-render|[b]lender|[B]lender" || true'
        commands['max']=['ssh','-oBatchMode=yes','-oConnectTimeout=6','hfyan@100.75.220.69',c]
        commands['studio']=['sh','-c',c]
    for name,command in commands.items():
        try:r=sp.run(command,stdout=sp.PIPE,stderr=sp.STDOUT,text=True,timeout=12);text=r.stdout[-1200:];status=r.returncode
        except Exception as e:status='unknown';text=str(e)
        print(time.strftime('%F %T'),stage,name,status,text.strip(),flush=True)
    print('LOCAL',len(list((root/'1280/9').glob('*.png'))),'of 48; bake geometry',len(list((root/'geo').glob('*.npz'))),flush=True)
    time.sleep(max(1,20-(time.monotonic()-now)))
print('COLLECTED: watcher stopped',flush=True)
