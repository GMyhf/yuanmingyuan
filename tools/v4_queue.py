"""Run a single resumable V4 queue on sulab. Recheck shared GPUs during each shot."""
import fcntl
import os
from pathlib import Path
import queue
import subprocess as sp
import sys
import time
from concurrent.futures import ThreadPoolExecutor, wait
from threading import Event

v7 = '--v7' in sys.argv
tail = v7 and '--tail' in sys.argv
v61 = '--v61' in sys.argv
v6 = v7 or v61 or '--v6' in sys.argv
v5 = v6 or '--v5' in sys.argv
root = Path('out/v7-film/3840' if v7 else 'out/v61/3840' if v61 else 'out/v6-film/3840' if v6 else 'out/v5-film/3840' if v5 else 'out/v4/3840')
def frames(shot):
    if tail: return range(204,210)
    if v7 and shot == 8: return range(126)
    if v61 and shot == 17: return range(90)
    if shot==90: return range(144)
    if shot==9: return range(108,336)
    return range(204 if shot==11 else 210)
root.mkdir(parents=True, exist_ok=True)
lock = (root/'.queue.lock').open('w')
fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
interval = 20


def devices():
    def query(kind, fields):
        cmd = ['nvidia-smi', '--query-'+kind+'='+fields, '--format=csv,noheader,nounits']
        return [line.split(', ') for line in sp.check_output(cmd, text=True, timeout=8).splitlines() if line]
    rows = query('gpu', 'uuid,memory.used,utilization.gpu')
    owners = {}
    for uid, pid in query('compute-apps', 'gpu_uuid,pid'):
        owners.setdefault(uid, set()).add(int(pid))
    free = {uid for uid, mem, util in rows if int(mem)<500 and int(util)<5 and uid not in owners}
    return free, owners


def worker(uid, shot, tasks, stop, pids):
    script = 'study' if shot in (91,92) else 'render'
    cmd = [sys.executable, 'tools/cycles-'+script+'.py', str(shot), '3840', '32', '--queue']
    env = dict(os.environ, YMY_V61=str(int(v61)), CUDA_VISIBLE_DEVICES=uid, CYCLES_DEVICE='GPU', YMY_V4='1', YMY_V5='1' if v5 else '0', YMY_V6=str(int(v6)), YMY_V6_FILM=str(int(v6)), OMP_NUM_THREADS='4')
    if v7:
        env.update(YMY_V7_FILM='1', YMY_FIXES='1', YMY_V7_SAMPLE=str(int(shot in (8,17))),
                   YMY_V6=str(int(shot in (8,9,13,17))))
    with sp.Popen(cmd, env=env, stdin=sp.PIPE, stdout=sp.PIPE, text=True) as p:
        pids[uid] = p.pid
        try:
            while not stop.is_set():
                try:
                    f = tasks.get_nowait()
                except queue.Empty:
                    break
                try:
                    print(f, file=p.stdin, flush=True)
                    for line in p.stdout:
                        if line.strip()==f'FRAME_DONE {f}':
                            print(uid[:12], shot, f, flush=True)
                            break
                    else:
                        raise RuntimeError(f'worker exited at {shot}/{f}')
                except Exception:
                    tasks.put(f)
                    raise
        finally:
            p.stdin.close()
            p.wait()


def run(shot):
    tasks = queue.Queue()
    for f in frames(shot):
        if not (root/str(shot)/f'{f:04}.png').exists():
            tasks.put(f)
    if tasks.empty():
        return
    jobs, pids, cooldown = {}, {}, {}
    print('SHOT', shot, tasks.qsize())
    with ThreadPoolExecutor(4) as pool:
        while jobs or not tasks.empty():
            for uid, (job, stop) in list(jobs.items()):
                if job.done():
                    del jobs[uid]
                    if job.exception():
                        print('RETRY', uid, job.exception())
                        cooldown[uid] = time.monotonic()+120
            if not jobs and tasks.empty():
                break
            try:
                free, owners = devices()
            except (sp.SubprocessError, ValueError, OSError) as exc:
                print('GPU poll failed', exc)
                time.sleep(interval)
                continue
            for uid, (_, stop) in jobs.items():
                if owners.get(uid,set()) - {pids.get(uid)} and not stop.is_set():
                    print('YIELD after frame', uid)
                    stop.set()
            for uid in sorted(free - jobs.keys()):
                if tasks.empty() or time.monotonic()<cooldown.get(uid,0):
                    continue
                stop = Event()
                print('JOIN', uid)
                jobs[uid] = pool.submit(worker, uid, shot, tasks, stop, pids), stop
            if jobs:
                wait([job for job,_ in jobs.values()], timeout=interval, return_when='FIRST_COMPLETED')
            else:
                time.sleep(interval)


for shot in ((8,) if tail else (9,5,8) if v7 else (8,17) if v61 else (8,17,13) if v6 else (8,17,13,90,9,5,11) if v5 else (8,17,13,91,92,16,4,5,11)):
    run(shot)
    if not all((root/str(shot)/f'{f:04}.png').exists() for f in frames(shot)):
        raise RuntimeError(shot)
(root/('SULAB_TAIL_DONE' if tail else 'SULAB_DONE' if v5 else 'COMPLETE')).touch()
