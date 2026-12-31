"""四台 Mac 一起渲正片：在 Mac Studio 的仓库根目录运行，一次只派一帧，已有的帧不重渲。规则见 AGENTS.md “四台 Mac 渲染”。
python3 tools/mac_farm.py check <目录>    逐台查：在线、显卡占用、谁在用、bpy 版本、磁盘、有没有本项目的渲染在跑
python3 tools/mac_farm.py deploy <目录>   把冻结代码、所需场景和素材送到各台（已有的不重传），并核对代码一致
python3 tools/mac_farm.py run <目录>      派帧并每 60 秒收帧，收齐后生成 collected；放后台跑
机器表 out/farm.json（含登录名和地址，不入库；plan 里可用 farm 另指一份），每台一项：
  {"studio": {"python": "out/studio-env/bin/python"},
   "max": {"ssh": "<登录名@地址或别名>", "home": "<远端目录>", "python": ".venv/bin/python"},
   "mini1": {"ssh": "<别名>", "home": "ymy-cycles", "python": "python/bin/python3.13", "env": "PYTHONPATH=site-packages", "light": true}}
  "nv0": {"ssh": "<登录名@地址>", "port": 2200, "home": "<远端目录>", "python": "<python>", "card": 0}
  带 card 的是 Linux 上的一张 N 卡，每 20 秒查一次，别人的计算进程一进来，渲完手上一帧就让；共享机器须先经用户同意，另存一份机器表用 farm 指过去。
  没有 ssh 的就是本机；light 表示内存小、显卡慢，只派 plan 里 light 列出的镜头。
任务表 <目录>/plan.json：
  {"shots": {"13": 168, "16": 120}, "light": [16], "first": {"max": [13]}, "ban": {"studio": [10, 11]},
   "script": "v170_look.py", "env": "V140_CROP=1", "width": 1920, "samples": 128, "machines": ["studio", "max"], "need": ["另需的素材路径"]}
  shots 必填，其余可省；envs 按镜头追加环境变量，如 {"3": "V140_CROP=0"}；shots 的值也可写成 [起, 止]（含止）。代码冻结在 <目录>/code。
目录内建 pause-<机器名> 文件，那台渲完手上一帧就让出显卡；删掉即恢复。"""
import json, re, subprocess as sp, sys, threading, time
from pathlib import Path

ENV = 'V140_BLUR=1 V152_ROBE=out/v153-1080/robe V140_ROBE=out/v153-1080/robe V152_ROWER=out/v153-1080/rower.npz'
NEED = ['out/v141/tex', 'out/v150/manifest.json', 'out/v150/tex', 'out/v150/mod', 'out/v160/asset', 'out/v153-1080/robe', 'out/v153-1080/rower.npz',
        'out/v141/figure.blend', 'out/v141/rower.npz', 'out/v141/zodiac.npz']
SCENE = {1: '90-ruin2', 2: '90-ruin2', 3: '90-ruin2', 24: '90-ruin2', 4: '16', 5: '16', 22: '16', 6: '4', 19: '4', 10: '8', 11: '17', 12: '17',
         7: 'film9', 8: 'film9', 9: 'film9', 13: '13', 14: '13', 21: '13', 15: '91', 16: '92', 17: '5', 18: '5', 20: '5', 23: '11'}
FILM9 = ['out/v141/film9/Morning-Cut.blend', 'out/v141/lion-v.f32', 'out/v141/lion-f.u32']      # 大水法三镜；帧号为 film9 时间线：108–191、192–263、240–335
BEAST = 'out/v141/beast'                      # 第 17、18、20 镜方壶胜境的脊兽
BOAT = 'out/v140-test/scenes/boat.blend'     # 第 19、22 镜的小船单独存放
SSH = ['ssh', '-n', '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=10', '-o', 'ServerAliveInterval=20']
FRESH = 40      # 一个渲染进程最多连渲几帧：V17.0 第 13 镜、V17.1 第 8 镜都在连渲五十帧以后悄悄渲坏（日光或水珠变黑，日志不报错），换新进程就好
say = lambda *a: print(' '.join(map(str, (time.strftime('%T'), *a))) + '\n', end='', flush=True)


def load(d):
    plan = json.loads((d / 'plan.json').read_text())
    farm = json.loads(Path(plan.get('farm', 'out/farm.json')).read_text())
    names = plan.get('machines') or list(farm)
    shots = {int(k): range(v) if isinstance(v, int) else range(v[0], v[1] + 1) for k, v in plan['shots'].items()}
    assert set(shots) <= set(SCENE), '镜号不对'
    return plan, {k: farm[k] for k in names}, shots


def dial(m):
    return [*SSH, *(['-p', str(m['port'])] if 'port' in m else []), m['ssh']]


def sync(m, *a):
    return ['rsync', *(['-e', f"ssh -o BatchMode=yes -o ConnectTimeout=10 -p {m['port']}"] if 'port' in m else []), *a]


def each(farm, job):
    """每台一条线程并行做，按机器表顺序打印。"""
    out = {}
    pool = [threading.Thread(target=lambda k=k: out.__setitem__(k, job(k, farm[k]))) for k in farm]
    [t.start() for t in pool], [t.join() for t in pool]
    for k in farm:
        print(f'== {k}\n{out.get(k, "出错")}', flush=True)
    return out


def shell(m, line, wait=40):
    try:
        r = sp.run([*dial(m), f"cd {m['home']} && {{ {line} ; }}"] if 'ssh' in m else ['bash', '-c', line], stdin=sp.DEVNULL, capture_output=True, text=True, timeout=wait)
        return r.returncode, (r.stdout + r.stderr).strip()
    except sp.TimeoutExpired:
        return 255, '超时'


def check(d):
    def look(k, m):
        # 显卡占用是瞬时值，会读到旧数，连看三次；高占用时看下面的进程是谁的，不能只凭数字下结论
        line = ('for i in 1 2 3; do ioreg -r -d 1 -c IOAccelerator | grep -o "Device Utilization %.=[0-9]*" | head -1; sleep 1; done | tr "\\n" " "; echo; uptime; df -h . | tail -1; '
                'sysctl -n hw.memsize vm.swapusage; ps axo pid,etime,%cpu,rss,command -r | cut -c1-110 | sed -n 2,5p; echo 本项目渲染: $(pgrep -fl "code/.*[.]py .*/frames " | grep -cE "^[0-9]+ [^ ]*[Pp]ython"); '
                f"env {m.get('env', '')} {m['python']} -c 'import bpy; print(\"bpy\", bpy.app.version_string)' 2>&1 | tail -1")
        if 'card' in m:
            line = (f"nvidia-smi -i {m['card']} --query-gpu=name,utilization.gpu,memory.used,temperature.gpu --format=csv,noheader; echo 计算进程: $(nvidia-smi -i {m['card']} --query-compute-apps=pid,used_memory,name --format=csv,noheader); "
                    f"uptime; free -g | sed -n 2p; df -h . | tail -1; CUDA_VISIBLE_DEVICES={m['card']} {m['python']} -c 'import bpy; print(\"bpy\", bpy.app.version_string)' 2>&1 | tail -1")
        code, text = shell(m, line)
        return ('' if code == 0 else f'连不上或环境不全（退出码 {code}）：') + text
    each(load(d)[1], look)


def deploy(d):
    plan, farm, shots = load(d)
    light = set(plan.get('light', []))

    def send(k, m):
        want = [n for n in shots if not m.get('light') or n in light]
        paths = [f'{d}/code', *NEED, *plan.get('need', []), *sorted({f'out/v140-test/scenes/{SCENE[n]}.blend' for n in want if SCENE[n] != 'film9'}), *(FILM9 if any(SCENE[n] == 'film9' for n in want) else []), *([BOAT] if {19, 22} & set(want) else []), *([BEAST] if {17, 18, 20} & set(want) else [])]
        lost = [p for p in paths if not Path(p).exists()]
        if lost:
            return f'本机缺 {lost}'
        if 'ssh' in m:
            code, text = shell({**m, 'home': '.'}, f"mkdir -p {m['home']}")
            r = sp.run(sync(m, '-aLR', '--exclude', '__pycache__', *paths, f"{m['ssh']}:{m['home']}/"), stdin=sp.DEVNULL, capture_output=True, text=True)
            if code or r.returncode:
                return f'没送到：{text} {r.stderr.strip()[-300:]}'
        code, text = shell(m, f"cat $(ls {d}/code/*.py | LC_ALL=C sort) | shasum | cut -c1-12")
        return f'代码 {text}，场景与素材 {len(paths) - 1} 项就位' + ('' if code == 0 else '（核对失败）')
    out = each(farm, send)
    same = {v.split('，')[0] for v in out.values()}
    print('各台代码一致' if len(same) == 1 and '就位' in next(iter(out.values())) else '各台不一致，先别开渲')


def run(d):
    plan, farm, shots = load(d)
    assert not (d / 'collected').exists(), '这一队已收齐，不重启'
    lock, light = threading.Lock(), set(plan.get('light', []))
    done = lambda n, f: (d / 'frames' / f'{n:02}' / f'{f:04}.png').exists()
    left = {n: [f for f in r if not done(n, f)] for n, r in shots.items()}
    owner, fails, pace, bench, hand = {}, {}, {}, set(), {}
    guest = set()                                # 有别人的计算进程的 N 卡
    paused = lambda who: who in guest or (d / f'pause-{who}').exists()
    (d / 'log').mkdir(exist_ok=True), (d / 'frames').mkdir(exist_ok=True)

    def command(who, n):
        m = farm[who]
        head = f"/usr/bin/env CUDA_VISIBLE_DEVICES={m['card']}" if 'card' in m else '/usr/bin/caffeinate -i /usr/bin/env'
        line = (f"exec {head} {ENV} {plan.get('env', '')} {plan.get('envs', {}).get(str(n), '')} {m.get('env', '')} nice -n 12 {m['python']} -u "
                f"{d}/code/{plan.get('script', 'v170_look.py')} {d}/frames {plan.get('width', 1920)} {plan.get('samples', 128)} {n} --queue 2>&1")
        return [*[x for x in dial(m) if x != '-n'], f"cd {m['home']} && {line}"] if 'ssh' in m else ['bash', '-c', line]

    def may(who, n):
        return n not in plan.get('ban', {}).get(who, []) and (not farm[who].get('light') or n in light)

    def worth(who, n):
        """收尾时，更快的机器先渲得完就让给它们。只让给确实更快、又能渲这一镜的，否则会互相谦让、谁也不领。"""
        fast = [t for k, t in pace.items() if t < pace.get(who, 0) and k not in bench and not paused(k) and may(k, n)]
        return not fast or sum(map(len, left.values())) / sum(1 / t for t in fast) > pace[who]

    def ready(who, n):
        """这台能领的帧：自己渲坏过的不再碰，留给别人。"""
        return [f for f in left[n] if who not in fails.get((n, f), ())] if may(who, n) and worth(who, n) else []

    def choose(who):
        with lock:
            free = [n for n in left if n not in owner and ready(who, n)]
            free.sort(key=lambda n: (n not in plan.get('first', {}).get(who, []), n in light))      # 轻镜头尽量留给小机器
            if free:
                owner[free[0]] = who
                return free[0], 0
            help_ = [n for n in left if len(ready(who, n)) > 4]
            return (max(help_, key=lambda n: len(left[n])), -1) if help_ else (None, 0)

    def work(who):
        rest, bad = False, 0
        while any(left.values()) or hand:       # 别人手上还有帧就等着，万一出错要有人接
            if paused(who):
                rest or say(who, '暂停')
                rest = True
                time.sleep(5)
                continue
            rest = False
            n, end = choose(who)
            if n is None:
                time.sleep(5)
                continue
            say(who, f'开始第 {n} 镜，剩 {len(left[n])}', '从尾部帮忙' if end else '')
            log, frame = open(d / 'log' / f'{who}-{n:02}.log', 'a'), None
            p = sp.Popen(command(who, n), stdin=sp.PIPE, stdout=sp.PIPE, text=True, bufsize=1)
            dog = threading.Timer(1500, p.kill)
            dog.start()
            try:
                for _ in range(plan.get('fresh', FRESH)):
                    with lock:
                        some = [] if paused(who) else ready(who, n)
                        frame = some[end] if some else None
                        if some:
                            left[n].remove(frame)
                            hand[who] = frame
                    if frame is None:
                        break
                    p.stdin.write(f'{frame}\n')
                    p.stdin.flush()
                    for line in p.stdout:
                        log.write(line)
                        log.flush()
                        if line.startswith('FRAME_DONE'):
                            assert int(line.split()[1]) == frame, line
                            pace[who] = float(line.split()[2])
                            break
                    else:
                        raise RuntimeError('渲染进程退出')
                    dog.cancel()
                    dog = threading.Timer(1500, p.kill)
                    dog.start()
                    frame, bad = None, 0
                    hand.pop(who, None)
                p.stdin.close()
                p.wait(60)
            except Exception as e:
                p.kill()
                bad += 1
                say(who, f'第 {n} 镜第 {frame} 帧出错（{bad}）：{repr(e)[:120]}，见 log/{who}-{n:02}.log')
                with lock:
                    if frame is not None:
                        fails.setdefault((n, frame), set()).add(who)
                        if len(fails[n, frame]) < 2 and any(may(k, n) and k != who and k not in bench for k in farm):
                            left[n].append(frame), left[n].sort()
                        else:                    # 两台都渲坏，或没有别的机器能渲：先放下，查明后重新 run 会接着补
                            say(f'放弃第 {n} 镜第 {frame} 帧')
                        hand.pop(who, None)
                if bad >= 3:                     # 掉线或环境坏：停用这台，帧留给别人，不把帧耗光
                    bench.add(who)
                    say(who, '连错三次，停用')
                else:
                    time.sleep(20)
            finally:
                dog.cancel()
                log.close()
                with lock:
                    if owner.get(n) == who:
                        owner.pop(n)
            if who in bench:
                return
        say(who, '没有可领的帧，结束')

    def pull(m):
        return sp.run(sync(m, '-a', '--exclude', '.*', f"{m['ssh']}:{m['home']}/{d}/frames/", f'{d}/frames/'), stdin=sp.DEVNULL, stderr=sp.DEVNULL).returncode

    def guard(who):
        """每 20 秒看这张卡上有没有别人的计算进程；连不上时维持原判，不当空闲。"""
        m = farm[who]
        while True:
            code, text = shell(m, f"nvidia-smi -i {m['card']} --query-compute-apps=pid --format=csv,noheader > /dev/null || exit 9; for p in $(nvidia-smi -i {m['card']} --query-compute-apps=pid --format=csv,noheader); do tr '\\0' ' ' < /proc/$p/cmdline | grep -q '{d}/code' || echo $p; done; true")
            if code == 0 and bool(text) != (who in guest):
                (guest.add if text else guest.discard)(who)
                say(who, f'有别人的进程 {text.split()}，让卡' if text else '卡空出来了')
            time.sleep(20)

    for w in farm:
        if 'card' in farm[w]:
            guest.add(w)                         # 查过确实空闲才用
            threading.Thread(target=guard, args=(w,), daemon=True).start()
    crew = [threading.Thread(target=work, args=(w,), daemon=True) for w in farm]
    [t.start() for t in crew]
    total = sum(map(len, shots.values()))
    while True:
        time.sleep(plan.get('every', 60))
        busy = bool(hand) or any(may(k, n) and k not in bench for n in left if left[n] for k in farm)
        codes = {k: pull(m) for k, m in {(m['ssh'], m['home']): (k, m) for k, m in farm.items() if 'ssh' in m}.values()}      # 23 多半是那台还没出帧
        have = {n: sum(done(n, f) for f in r) for n, r in shots.items()}
        rate = sum(1 / t for k, t in pace.items() if k not in bench and not paused(k))
        say(f'已收 {sum(have.values())} / {total}', have, '每帧秒', {k: round(t) for k, t in pace.items()}, 'rsync', codes, f'按现速约剩 {(total - sum(have.values())) / rate / 60:.0f} 分钟' if rate else '')
        if sum(have.values()) == total:
            (d / 'collected').touch()
            return say('收齐')
        if not busy and set(codes.values()) <= {0, 23}:      # 网断时帧可能还在远端，接着等
            return say('没有机器能再渲，帧未齐')


if __name__ == '__main__':
    if len(sys.argv) != 3 or sys.argv[1] not in ('check', 'deploy', 'run'):
        sys.exit(__doc__)
    assert re.fullmatch(r'out/[\w./-]+', sys.argv[2]), '目录写成相对仓库根目录的 out/…，各台同名'
    {'check': check, 'deploy': deploy, 'run': run}[sys.argv[1]](Path(sys.argv[2]))
