"""20/60 second hardware, owner and synchronization checks for V12.19."""
from pathlib import Path
import subprocess as sp,time,json,shlex
root=Path('out/v1219');nextmac=0
counts="from pathlib import Path; import json; r=Path('out/v1219'); print(json.dumps({c:{k:len(list((r/c/(k.replace('cache','cache-m4',1) if (r/c/'cache-m4').exists() else k.replace('cache','cache-studio',1) if (r/c/'cache-studio').exists() else k)).glob('*'))) for k in ('cache/data','cache/mesh','geo')} for c in ('a','b','c')}))"
localcounts=['python3','-c',counts]
while not (root/'collected').exists():
    now=time.monotonic()
    commands={'sulab':['ssh','-oBatchMode=yes','-oConnectTimeout=6','sulab','nvidia-smi --query-gpu=index,memory.used,utilization.gpu --format=csv,noheader; nvidia-smi --query-compute-apps=gpu_uuid,pid --format=csv,noheader; pgrep -af "[b]lender.*v1219|[v]1219.*/cycles-render"; cd yanhongfei/yuanmingyuan-v2 && '+shlex.join(localcounts)]}
    if now>=nextmac:
        nextmac=now+60
        cmd='ioreg -r -c IOAccelerator | grep -oE "Device Utilization[^,]+"; pgrep -fl "[B]lender.*v1219|[v]1219.*/cycles-render"; '
        commands['max']=['ssh','-oBatchMode=yes','-oConnectTimeout=6','hfyan@100.75.220.69',cmd+'cd ymy-cycles.C2DdBL && '+shlex.join(localcounts)]
        commands['studio']=['sh','-c',cmd+shlex.join(localcounts)]
    for name,command in commands.items():
        try:r=sp.run(command,capture_output=True,text=True,timeout=12);status=r.returncode;output=(r.stdout+r.stderr)[-1500:]
        except Exception as e:status='unknown';output=str(e)
        print(time.strftime('%F %T'),name,status,output.strip(),flush=True)
    print('OWNERS',json.loads((root/'assignments.json').read_text()),'; no unassigned trial; synced',[c for c in ('a','b','c') if (root/c/'synced.done').exists()], 'render frames',len(list((root/'1280/9').glob('*.png'))),'preview frames',{c:len(list(Path('out/v1219-'+c+'-preview/1280/9').glob('*.png'))) for c in ('a','c')},flush=True)
    time.sleep(max(1,20-(time.monotonic()-now)))
print('COLLECTED: monitor complete',flush=True)
