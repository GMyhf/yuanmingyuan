"""Read-only 20/60-second checks until V12.20 frames are collected."""
from pathlib import Path
import subprocess as sp,time,json
root=Path('out/v1220');nextmac=0
while not (root/'complete.done').exists():
    now=time.monotonic()
    plan=json.loads((root/'plan.json').read_text())
    commands={'sulab':['ssh','-oBatchMode=yes','-oConnectTimeout=6','sulab','nvidia-smi --query-gpu=index,memory.used,utilization.gpu --format=csv,noheader; nvidia-smi --query-compute-apps=gpu_uuid,pid --format=csv,noheader; pgrep -af "[v]1220.*/cycles-render|[b]lender.*v1220" || true']}
    if now>=nextmac:
        nextmac=now+60
        c='ioreg -r -c IOAccelerator | grep -oE "Device Utilization[^,]+"; pgrep -fl "[B]lender.*v1220|[v]1220.*/cycles-render" || true'
        commands['max']=['ssh','-oBatchMode=yes','-oConnectTimeout=6','hfyan@100.75.220.69',c]
        commands['studio']=['sh','-c',c]
    for name,command in commands.items():
        try:r=sp.run(command,capture_output=True,text=True,timeout=12);status=r.returncode;output=(r.stdout+r.stderr)[-1000:]
        except Exception as e:status='unknown';output=str(e)
        print(time.strftime('%F %T'),name,status,output.strip(),flush=True)
    print('PLAN',plan,'synced',{'radius12':len(list((root/'1280/9').glob('*.png'))),'radius10':len(list(Path('out/v1220-radius10/1280/9').glob('*.png')))},'mesh exports',{p.parent.name:len(list(p.glob('*.npz'))) for p in (root/'meshes').glob('*/geo')},flush=True)
    time.sleep(max(1,20-(time.monotonic()-now)))
print('V12.20 collection complete; monitor stopped',flush=True)
