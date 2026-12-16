"""Four fixed single-frame assignments; no pending frames to migrate."""
import subprocess as sp, time
from pathlib import Path
root=Path('out/v81/3840')
for tick in range(120):
    if all((root/name).is_file() for name in ['17/0126.png','92/0168.png','13/0156.png','16/0060.png']):
        break
    print(time.ctime(), '17 + 13 Max; 92 Studio; 16 sulab; all frames assigned; no duplicate claims',flush=True)
    for host,cmd in [(['ssh','-p','2200','sulabuser@100.100.56.83'],'cd yanhongfei/yuanmingyuan-v2; find out/v81/3840 -name "*.png"; nvidia-smi --query-gpu=index,utilization.gpu,memory.used --format=csv; nvidia-smi --query-compute-apps=gpu_uuid,pid --format=csv')]+([] if tick%3 else [
        (['ssh','hfyan@100.75.220.69'],'cd ymy-cycles.C2DdBL; '),([], '')]):
        if 'nvidia' not in cmd:
            cmd+='ioreg -r -c IOAccelerator | grep -oE \'"Device Utilization %"=[0-9]+\'; pgrep -fl "^.*python.*tools/cycles-[rs].*py [0-9]" | cut -c1-125; find out/v81/3840 -name "[0-9]*.png"'
        try: sp.run((host or ['sh','-c'])+[cmd],timeout=7,check=True)
        except sp.SubprocessError: print('unknown',host,flush=True)
    time.sleep(20)
