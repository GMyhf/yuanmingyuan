"""V14 试镜静帧调度，只在 Mac Studio 运行：每个工位一次领一镜，出帧立即汇总到本机。
sulab 每 20 秒复查，只用没有计算进程的空闲卡，有空卡时先派给它；连接失败不当作空闲。
python tools/v140_test_queue.py <输出名>   代码取 out/v140-test/<输出名>/code，三机须先同步且哈希一致。"""
import json, shlex, subprocess as sp, sys, threading, time
from pathlib import Path

NAME = sys.argv[1]
ROOT = Path('out/v140-test') / NAME
FRAMES = ROOT / 'frames'
HOSTS = {
    'sulab': (['ssh', '-n', '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=8', '-p', '2200', 'sulabuser@100.100.56.83'], 'yanhongfei/yuanmingyuan-v2',
              '~/.conda/envs/yanhongfei_yuanmingyuan_v2/bin/python'),
    'max': (['ssh', '-n', '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=8', 'hfyan@100.75.220.69'], 'ymy-cycles.C2DdBL', '/usr/bin/caffeinate -i .venv/bin/python'),
    'studio': (None, '.', '/usr/bin/caffeinate -i nice -n 12 out/studio-env/bin/python'),
}
# 重的在前；Studio 渲带水体积的镜头很慢，从尾部轻镜头领起
ORDER = [20, 18, 5, 22, 23, 11, 12, 10, 19, 6, 21, 14, 16, 15, 24, 1, 3, 2]
WIDTH, SAMPLES = 1920, 192
CARDS = ("busy=$(nvidia-smi --query-compute-apps=gpu_uuid --format=csv,noheader) || exit 9; "
         "nvidia-smi --query-gpu=index,uuid,memory.used,utilization.gpu --format=csv,noheader,nounits | while IFS=', ' read i u m g; do "
         "[ $m -lt 500 ] && [ $g -lt 10 ] && ! grep -q $u <<< \"$busy\" && echo card $i; done; echo mem $(awk '/MemAvailable/{print int($2/1048576)}' /proc/meminfo)")
lock = threading.Lock()
todo = [n for n in ORDER if not (FRAMES / f'{n:02}.png').exists()]
state = {'done': {}, 'running': {}, 'sulab': '', 'errors': []}


def log(*a):
    with lock:
        state['left'] = len(todo)
        (ROOT / 'state.json').write_text(json.dumps(state, ensure_ascii=False, indent=1))
    print(time.strftime('%T'), *a, flush=True)


def run(host, slot, n):
    ssh, base, py = HOSTS[host]
    out = f'out/v140-test/{NAME}/{"frames" if host == "studio" else "local"}'
    card = f'CUDA_VISIBLE_DEVICES={slot[-1]} ' if host == 'sulab' else ''
    cmd = f'cd {base}; mkdir -p {out}; {card}{py} -u out/v140-test/{NAME}/code/v140_test.py {out} {WIDTH} {SAMPLES} {n}'
    start = time.time()
    p = sp.run([*ssh, cmd] if ssh else ['bash', '-c', cmd], stdin=sp.DEVNULL, capture_output=True, text=True)
    (ROOT / f'log-{n:02}-{slot}.txt').write_text(p.stdout + p.stderr)
    ok = p.returncode == 0 and f'SHOT_DONE {n} ' in p.stdout
    if ok and ssh:
        ok = sp.run(['rsync', '-a', '-e', shlex.join([x for x in ssh[:-1] if x != '-n']), f'{ssh[-1]}:{base}/{out}/{n:02}.png', f'{FRAMES}/']).returncode == 0
    with lock:
        state['running'].pop(slot, None)
        if ok:
            state['done'][n] = [slot, round(time.time() - start)]
        else:
            state['errors'].append([n, slot, p.returncode])
            if sum(e[0] == n for e in state['errors']) < 2 and p.returncode != 255:
                todo.append(n)                # 255 是断线，远端可能还在渲，不重复派
    log(slot, n, 'ok' if ok else f'失败 {p.returncode}', round(time.time() - start))


def give(host, slot, tail=False):
    with lock:
        if slot in state['running'] or not todo:
            return
        n = todo.pop(-1 if tail else 0)
        state['running'][slot] = n
    log(slot, '领取', n)
    threading.Thread(target=run, args=(host, slot, n)).start()


def main():
    FRAMES.mkdir(parents=True, exist_ok=True)
    while todo or state['running']:
        r = sp.run([*HOSTS['sulab'][0], f'bash -c {shlex.quote(CARDS)}'], capture_output=True, text=True, stdin=sp.DEVNULL)
        cards = [x.split()[1] for x in r.stdout.splitlines() if x.startswith('card')]
        mem = next((int(x.split()[1]) for x in r.stdout.splitlines() if x.startswith('mem')), 0)
        state['sulab'] = f'{time.strftime("%T")} ' + (f'空闲卡 {cards} 可用内存 {mem} GiB' if r.returncode == 0 and mem else '连接失败')
        for c in cards:
            if sum(k.startswith('sulab') for k in state['running']) < 3 and mem > 55:
                give('sulab', f'sulab.{c}')
                mem -= 27
        give('max', 'max')
        give('studio', 'studio', tail=True)
        log('巡检', state['sulab'], '在渲', dict(state['running']))
        time.sleep(20)
    log('完成', len(list(FRAMES.glob('[0-9]*.png'))), '张；失败', state['errors'])
    if len(list(FRAMES.glob('[0-9]*.png'))) == len(ORDER):
        (ROOT / 'collected').touch()


if __name__ == '__main__':
    main()
