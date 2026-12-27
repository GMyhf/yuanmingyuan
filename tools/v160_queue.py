"""V16.0 正片派帧：在 Mac Studio 运行，两台 Mac 各一个 worker，一次只领一帧；已有的帧不重渲，掉线或出错的帧退回重派。
python3 v160_queue.py <目录>   目录内 plan.json：{"shots": {"4": 168, ...}, "max": [镜序], "studio": [镜序], "max_only": [11], "remote": "用户@地址", "home": "远端目录", "script": "渲染脚本，缺省 v160_fix.py", "env": "另加的环境变量"}
各机先按自己的镜序从头渲；没有整镜可领时，去帮剩得最多的镜，从末尾往回渲。
目录内有 pause-max 或 pause-studio 文件时，那台机器渲完手上一帧就退出渲染进程、不再领帧；删掉文件即恢复。"""
import json, subprocess as sp, sys, threading, time
from pathlib import Path

D = Path(sys.argv[1])
P = json.loads((D / 'plan.json').read_text())
SHOTS = {int(k): v for k, v in P['shots'].items()}
lock = threading.Lock()
done = lambda n, f: (D / 'frames' / f'{n:02}' / f'{f:04}.png').exists()
left = {n: [f for f in range(c) if not done(n, f)] for n, c in SHOTS.items()}
owner, fails, seen = {}, {}, set()
paused = lambda who: (D / f'pause-{who}').exists()
say = lambda *a: print(time.strftime('%T'), *a, flush=True)
ENV = 'V140_BLUR=1 V152_ROBE=out/v153-1080/robe V152_ROWER=out/v153-1080/rower.npz ' + P.get('env', '')
SCRIPT = P.get('script', 'v160_fix.py')


def command(who, n):
    py = '.venv/bin/python' if who == 'max' else 'out/studio-env/bin/python'
    line = f'exec /usr/bin/caffeinate -i /usr/bin/env {ENV} nice -n 12 {py} -u {D}/code/{SCRIPT} {D}/frames 1920 128 {n} --queue 2>&1'
    return ['ssh', '-o', 'BatchMode=yes', '-o', 'ServerAliveInterval=20', P['remote'], f"cd {P['home']} && {line}"] if who == 'max' else ['bash', '-c', line]


def choose(who):
    with lock:
        ok = [n for n in P[who] if left[n] and n not in owner]
        if ok:
            owner[ok[0]] = who
            return ok[0], 0
        ok = [n for n in left if len(left[n]) > 4 and not (who == 'studio' and n in P['max_only'])]
        return (max(ok, key=lambda n: len(left[n])), -1) if ok else (None, 0)


def work(who):
    rest = False
    while True:
        if paused(who):
            rest or say(who, '暂停')
            rest = True
            if not any(left.values()):
                return
            time.sleep(10)
            continue
        rest = False
        n, end = choose(who)
        if n is None:
            if not any(left.values()):
                return say(who, '没有可领的帧，结束')
            time.sleep(20)
            continue
        say(who, '开始第', n, '镜，剩', len(left[n]), '从尾部帮忙' if end else '')
        log = open(D / 'log' / f'{who}-{n:02}.log', 'a')
        p = sp.Popen(command(who, n), stdin=sp.PIPE, stdout=sp.PIPE, text=True, bufsize=1)
        dog = threading.Timer(900, p.kill)
        dog.start()
        frame = None
        try:
            while True:
                with lock:
                    frame = left[n].pop(end) if left[n] and not paused(who) else None
                if frame is None:
                    break
                p.stdin.write(f'{frame}\n')
                p.stdin.flush()
                for line in p.stdout:
                    log.write(line)
                    log.flush()
                    if line.startswith('FRAME_DONE'):
                        assert int(line.split()[1]) == frame, line
                        break
                else:
                    raise RuntimeError('渲染进程退出')
                dog.cancel()
                dog = threading.Timer(900, p.kill)
                dog.start()
                seen.add((n, frame))
                frame = None
            p.stdin.close()
            p.wait(60)
            with lock:
                if left[n] and owner.get(n) == who:
                    owner.pop(n)
        except Exception as e:
            say(who, n, '帧', frame, '出错', repr(e)[:160])
            p.kill()
            with lock:
                if frame is not None:
                    fails[n, frame] = fails.get((n, frame), 0) + 1
                    if fails[n, frame] < 4:
                        left[n].insert(0, frame)
                    else:
                        say('放弃', n, frame)
                owner.pop(n, None)
            time.sleep(30)
        finally:
            dog.cancel()
            log.close()


def pull():
    return sp.run(['rsync', '-a', '--exclude', '.*', f"{P['remote']}:{P['home']}/{D}/frames/", f'{D}/frames/'], stdin=sp.DEVNULL, stderr=sp.DEVNULL).returncode


(D / 'log').mkdir(exist_ok=True)
(D / 'frames').mkdir(exist_ok=True)
crew = [threading.Thread(target=work, args=(w,), daemon=True) for w in ('max', 'studio')]
for t in crew:
    t.start()
total, begin = sum(SHOTS.values()), time.time()
while True:
    time.sleep(60)
    r = pull()
    have = {n: sum(done(n, f) for f in range(c)) for n, c in SHOTS.items()}
    say('已收', sum(have.values()), '/', total, have, 'rsync', r, '本轮', len(seen))
    if sum(have.values()) == total and not any(t.is_alive() for t in crew):
        (D / 'collected').touch()
        say('收齐')
        break
    if not any(t.is_alive() for t in crew) and r == 0:
        say('两机都已停，但帧未齐')
        break
