"""Windows 低负荷运行入口。只启动海晏堂和水岸的脚本，不改全局电源选项。

python tools/haiyan_quiet.py tools/v180_courtyard.py out/local 640 16 10 72
python tools/haiyan_quiet.py tools/garden_study.py --blend out/study/water.blend
"""
import ctypes as C
import os
from pathlib import Path
import subprocess
import sys
import time


def main(argv):
    root=Path(__file__).resolve().parent
    supported=('v180_courtyard.py','garden_study.py','garden_check.py','check_haiyan.py',
               'garden_append_test.py','haiyan_detail.py')
    if not argv or Path(argv[0]).resolve() not in {root/p for p in supported}:
        raise SystemExit('请在仓库根目录传入 tools/ 下的脚本名和参数。支持 '+', '.join(supported))
    if sys.platform!='win32':
        raise SystemExit('此启动器只用于 Windows。本体脚本也可以直接使用。')
    k=C.windll.kernel32
    proc=k.GetCurrentProcess()
    if not k.SetPriorityClass(proc,0x4000) or not k.SetProcessAffinityMask(proc,3):
        raise OSError('未能设置低优先级和双核限制，未启动渲染')

    def resources():
        power=(C.c_ubyte*12)()
        if not k.GetSystemPowerStatus(C.byref(power)):
            raise OSError('无法读取电源状态')
        memory=(C.c_uint64*8)()
        memory[0]=64
        if not k.GlobalMemoryStatusEx(C.byref(memory)):
            raise OSError('无法读取内存余量')
        return power[0],power[2],memory[2]/(1024**3)

    ac,battery,ram=resources()
    if ram<16 or (ac==0 and battery<40):
        raise SystemExit('可用内存小于 16 GiB，或电池供电且电量不足 40%。本次未启动。')
    env=os.environ.copy()
    env.update(OPENBLAS_NUM_THREADS='1',OMP_NUM_THREADS='1',PYTHONDONTWRITEBYTECODE='1',SHOT10_CPU='2')
    env.setdefault('HY10_LOCAL','1')
    print('CPU × 2 / 可用内存 %.2f GiB'%ram,flush=True)
    child=subprocess.Popen([sys.executable,'-Bu',*argv],env=env,creationflags=subprocess.BELOW_NORMAL_PRIORITY_CLASS)
    low=ram
    count=0
    try:
        while child.poll() is None:
            ac,battery,ram=resources()
            low=min(low,ram)
            count=count+1 if ram<4.5 or (ac==0 and battery<=25) else 0
            if count>=2:
                raise SystemExit('内存或电量偏低，已停止这一次任务。')
            time.sleep(2)
    finally:
        if child.poll() is None:
            child.terminate()
            child.wait()
        print('运行期间最低可用内存 %.2f GiB'%low,flush=True)
    return child.returncode


if __name__=='__main__':
    sys.exit(main(sys.argv[1:]))
