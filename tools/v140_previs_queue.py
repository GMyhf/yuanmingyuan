"""V14 动态预演调度，只在 Mac Studio 运行。每个工位常驻一个进程、一次领一帧；先渲偶数帧再补奇数帧。
sulab 每 20 秒复查，只用没有计算进程的空闲卡；别人的任务进来时，渲完当前帧即退出。连接失败不当作空闲。
python tools/v140_previs_queue.py <目录>   目录须含 code/，三机同步且哈希一致"""
import ast, json, re, shlex, subprocess as sp, sys, threading, time
from pathlib import Path

ROOT = Path(sys.argv[1])
sys.path.insert(0, str(ROOT / 'code'))
PLAN = json.loads((ROOT / 'plan.json').read_text()) if (ROOT / 'plan.json').exists() else {}      # 正片：width、samples、blur、frames、hosts
WIDTH, SAMPLES, BLUR = PLAN.get('width', 960), PLAN.get('samples', 24), int(PLAN.get('blur', 0))
FRAMES = ast.literal_eval(re.search(r'^FRAMES = (\{.*?\})', (ROOT / 'code/v140_previs.py').read_text(), re.S | re.M)[1])
if 'frames' in PLAN:                             # 局部补渲：{"镜": 前多少帧}
    FRAMES = {int(k): v for k, v in PLAN['frames'].items()}
START = {7: 108, 8: 192, 9: 240}                 # 大水法三镜走 v141_dashuifa.py，帧号沿用 film9 时间线
SPAN = {n: range(START.get(n, 0), START.get(n, 0) + c) for n, c in FRAMES.items()}
USE = PLAN.get('hosts', ['sulab', 'max', 'studio'])          # 用户指定机器时，不在表内的完全不连
CAP = PLAN.get('cards', 5)                       # sulab 同时最多用几张卡，由用户指定
SSH = ['ssh', '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=8', '-o', 'ServerAliveInterval=15', '-o', 'ServerAliveCountMax=4']
HOSTS = {'sulab': ([*SSH, '-p', '2200', 'sulabuser@100.100.56.83'], 'yanhongfei/yuanmingyuan-v2', '~/.conda/envs/yanhongfei_yuanmingyuan_v2/bin/python'),
         'max': ([*SSH, 'hfyan@100.75.220.69'], 'ymy-cycles.C2DdBL', '/usr/bin/caffeinate -i .venv/bin/python'),
         'studio': (None, '.', '/usr/bin/caffeinate -i nice -n 12 out/studio-env/bin/python')}
SLOW = [n for n in (20, 23, 18, 6) if n in FRAMES]          # 重场景给快机器先做
REST = [n for n in FRAMES if n not in SLOW]
ORDER = {'max': SLOW + REST, 'studio': REST[::-1] + SLOW[::-1], 'sulab': SLOW + REST[len(REST) // 2:] + REST[:len(REST) // 2]}
CARDS = (f"[ -f {HOSTS['sulab'][1]}/{ROOT}/ready ] || {{ echo unsynced; exit 8; }}; "      # 代码与场景同步核对后才放 ready
         "nvidia-smi --query-compute-apps=pid,gpu_uuid --format=csv,noheader > /tmp/v140cards.$$ || exit 9; "
         "nvidia-smi --query-gpu=index,uuid,memory.used,utilization.gpu --format=csv,noheader,nounits | while IFS=', ' read i u m g; do "
         "mine=0; other=0; for p in $(grep $u /tmp/v140cards.$$ | cut -d, -f1); do tr '\\0' ' ' < /proc/$p/cmdline | grep -qE 'v140_previs.py|v141_dashuifa.py' && mine=1 || other=1; done; "
         "echo card $i $other $mine $m $g; done; rm -f /tmp/v140cards.$$; echo mem $(awk '/MemAvailable/{print int($2/1048576)}' /proc/meminfo)")
lock = threading.Lock()
done = {n: {int(p.stem) for p in (ROOT / 'frames' / f'{n:02}').glob('[0-9]*.png')} for n in FRAMES}
todo = {n: [f for f in [*s[::2], *s[1::2]] if f not in done[n]] for n, s in SPAN.items()}
slots, leave, count, bad = {}, set(), {}, []


def log(*a):
    print(time.strftime('%T'), *a, flush=True)


def take(n):
    with lock:
        return todo[n].pop(0) if todo[n] else None


def work(slot, n):
    host = slot.split('.')[0]
    ssh, base, py = HOSTS[host]
    out = f'{ROOT}/{"frames" if host == "studio" else "local"}'
    card = f'CUDA_VISIBLE_DEVICES={slot[-1]} ' if host == 'sulab' else ''
    cmd = f'cd {base}; mkdir -p {out}; {card}V140_BLUR={BLUR} {py} -u {ROOT}/code/{"v141_dashuifa.py" if n in START else "v140_previs.py"} {out} {WIDTH} {SAMPLES} {n} --queue 2>&1'
    p = sp.Popen([*ssh, cmd] if ssh else ['bash', '-c', cmd], stdin=sp.PIPE, stdout=sp.PIPE, text=True, errors='replace', bufsize=1)
    f, sent, tail = None, [], []
    try:
        for line in p.stdout:
            tail = [*tail[-15:], line]
            if not line.startswith(('READY', 'FRAME_DONE')):
                continue
            if f is not None:
                sent.append(f)
                count[slot] = count.get(slot, 0) + 1
            f = None if slot in leave else take(n)
            if f is None:
                p.stdin.close()
                break
            p.stdin.write(f'{f}\n')
            p.stdin.flush()
            if ssh and len(sent) % 6 == 5:
                fetch(host, n)
    except OSError as e:
        log(slot, n, e)
    code = p.wait()
    if f is not None or code:
        bad.append((slot, n, f, code))
        (ROOT / f'error-{slot}-{n}-{int(time.time())}.txt').write_text(''.join(tail))
        if f is not None and code not in (255,):    # 255 为断线，远端可能仍在写这一帧，留到最后补
            with lock:
                todo[n].append(f)
        time.sleep(5)
    if ssh and not fetch(host, n):
        time.sleep(5)
        fetch(host, n)
    with lock:
        slots.pop(slot, None)
    log(slot, '镜', n, '交回', len(sent), '帧，退出码', code)


def fetch(host, n):
    ssh, base, _ = HOSTS[host]
    (ROOT / 'frames' / f'{n:02}').mkdir(parents=True, exist_ok=True)
    return sp.run(['rsync', '-a', '--exclude=.*', '-e', shlex.join(ssh[:-1]), f'{ssh[-1]}:{base}/{ROOT}/local/{n:02}/', f'{ROOT}/frames/{n:02}/']).returncode == 0


def start(slot):
    host = slot.split('.')[0]
    with lock:
        if slot in slots or sum(b[0] == slot for b in bad) >= 3:
            return
        busy = list(slots.values())
        rows = [n for n in ORDER[host] if len(todo[n]) > (12 if n in busy else 0)]
        if not rows:
            return
        n = min(rows, key=lambda x: (busy.count(x), ORDER[host].index(x)))
        slots[slot] = n
        leave.discard(slot)
    log(slot, '开始镜', n)
    threading.Thread(target=work, args=(slot, n), daemon=True).start()


def main():
    began = time.time()
    while True:
        r = sp.run([*HOSTS['sulab'][0], f'bash -c {shlex.quote(CARDS)}'], capture_output=True, text=True, stdin=sp.DEVNULL) if 'sulab' in USE else None
        rows = [x.split() for x in r.stdout.splitlines()] if r else []
        mem = next((int(x[1]) for x in rows if x and x[0] == 'mem'), 0)
        cards = [[int(k) if k.isdigit() else 99999 for k in x[1:]] for x in rows if len(x) == 6 and x[0] == 'card']      # 读不到数值的卡按占用处理
        for i, other, _mine, used, load in cards:
            slot = f'sulab.{i}'
            if other and slot in slots:
                leave.add(slot)
            elif not other and used < 500 and load < 10 and slot not in slots and mem > 50 and sum(x.startswith('sulab') for x in list(slots)) < CAP:
                start(slot)
                mem -= 24
        for host in ('max', 'studio'):
            if host in USE:
                start(host)
        have = {n: len(list((ROOT / 'frames' / f'{n:02}').glob('[0-9]*.png'))) for n in FRAMES}
        note = f'空闲卡 {[c[0] for c in cards if not c[1]]} 内存 {mem} GiB' if cards else '不用 sulab' if not r else 'sulab 已连通但未同步' if 'unsynced' in r.stdout else 'sulab 连接失败'
        log('巡检', note, '已回传', sum(have.values()), '/', sum(FRAMES.values()), have, '在渲', dict(slots))
        (ROOT / 'state.json').write_text(json.dumps(dict(at=time.strftime('%T'), sulab=note, have=have, slots=slots, count=count, bad=bad), ensure_ascii=False))
        if not slots and not any(todo.values()):
            missing = {n: [f for f in s if not (ROOT / 'frames' / f'{n:02}' / f'{f:04}.png').exists()] for n, s in SPAN.items()}
            if not any(missing.values()):
                (ROOT / 'collected').touch()
                log('全部汇集', count, round((time.time() - began) / 60, 1), '分钟')
                return
            if len(bad) > 12:
                log('多次失败，停下', missing)
                return
            for n, x in missing.items():
                todo[n] = x
        time.sleep(20)


if __name__ == '__main__':
    main()
