"""第 9 镜的可选交片工具。把校验过的帧转成有 BT.709 标签的无声 MP4。
用 Blender 自带或装有 NumPy 的 Python 运行。此工具另需带 libx264 的 FFmpeg。
"""
import argparse
from contextlib import contextmanager
import json
import os
from pathlib import Path
import shutil
import struct
import subprocess
import sys
import tempfile
import numpy as np

HERE=Path(__file__).resolve().parent
sys.dont_write_bytecode=True
sys.path.insert(0,str(HERE))
from render import digest,check_frame,RANGES
OUTPUT=HERE.parents[1]/'out/film9'
FPS=24
COUNT=144
START=108
NAMES={'wide':'Dashuifa-09','detail':'Stag-09','film':'Film','transition':'Transition'}

def configure(width):
    global W, H, DIST
    W, H = width, width * 9 // 16
    y, x = np.ogrid[:H, :W]
    DIST = np.hypot(x / W - .5, (y / H - .61) * .64).astype('f')[:, :, None]


def grade(old):
    # OpenCV 默认 8 位 BGR2GRAY 权重。与项目保持一致，先按灰度调色，再叠化。
    b, g, r = old.transpose(2, 0, 1).astype(np.uint32)
    gray = ((3735*b + 19235*g + 9798*r + 16384) >> 15)[:, :, None]
    return (.35 * old + .59 * gray) * np.array([1.06, 1., .96], 'f')


def iris(old, new, f):
    delta = (f - START) / (COUNT - START - 1) * .91 - .10 - DIST
    alpha = np.clip(delta * 7 + .5, 0, 1)
    edge = np.exp(-900*delta**2) * np.array([48, 80, 104], 'f')
    return old*(1-alpha) + new*alpha + edge


def pngs(folder, start, stop, size=None):
    checks = []
    for i in range(start, stop):
        file = folder / f'{i:04d}.png'
        with file.open('rb') as f:
            data = f.read(26)
        if data[:8] != b'\x89PNG\r\n\x1a\n' or len(data) != 26:
            raise ValueError(file.name)
        dims = struct.unpack('>II', data[16:24])
        if size is None:
            size = dims
        if dims != size or size[0]*9 != size[1]*16 or data[24:] != b'\x08\x02':
            raise ValueError(f'{file.name} 请提供同尺寸的 16∶9 RGB 8 位 PNG 序列')
        checks.append(digest(file))
    if len(set(checks)) != len(checks):
        raise ValueError(f'{folder.name} 场景出现重复帧，请检查')
    return dict(width=size[0], height=size[1], first=start, last=stop-1, sha256=checks)


def ff():
    return [FFMPEG, '-v', 'error', '-nostdin', '-xerror', '-filter_threads', '1']


@contextmanager
def decode(folder, start, stop):
    cmd = ff() + ['-threads', '3', '-framerate', str(FPS), '-start_number', str(start),
                  '-i', str(folder / '%04d.png'), '-frames:v', str(stop-start), '-vf',
                  f'scale={W}:{H}:flags=lanczos+accurate_rnd', '-pix_fmt', 'bgr24',
                  '-threads', '1', '-f', 'rawvideo', 'pipe:1']
    with subprocess.Popen(cmd, stdout=subprocess.PIPE) as proc:
        def next_frame():
            data = proc.stdout.read(W*H*3)
            if len(data) != W*H*3:
                raise ValueError('PNG 序列意外结束')
            return np.frombuffer(data, np.uint8).reshape(H, W, 3)
        try:
            yield next_frame
            if proc.stdout.read(1) or proc.wait():
                raise ValueError(f'{folder.name} 解码出错')
        finally:
            if proc.poll() is None:
                proc.kill()




def checked(folder,view,samples,width):
    root=folder/view/f's{samples}'/str(width)
    src=root/'9'
    profile=root/'profile.json'
    meta=json.loads(profile.read_text('utf8'))
    sign=digest(profile)
    if (meta['view'],meta['width'],meta['samples'])!=(view,width,samples):
        raise ValueError('帧目录与配置不符')
    lo,hi=RANGES[view]
    hashes=set()
    for f in range(lo,hi+1):
        rec=json.loads((root/'checks'/f'{f:04d}.json').read_text('utf8'))
        if (rec['profile'],rec['frame'])!=(sign,f):
            raise ValueError(f'帧收据异常 {f}')
        check_frame(src/f'{f:04d}.png',(width,width*9//16),rec['sha256'])
        hashes.add(rec['sha256'])
    if len(hashes)!=hi-lo+1:raise ValueError('发现相同 PNG')
    return src,meta


def master(count,cuts):
    return ['-an','-frames:v',str(count),'-vf',
            'scale=out_color_matrix=bt709:out_range=tv:flags=accurate_rnd,setsar=1,format=yuv420p',
            '-c:v','libx264','-profile:v','high','-preset','medium','-threads','5','-crf','13',
            '-g','24','-colorspace','bt709','-color_trc','bt709','-color_primaries','bt709',
            '-force_key_frames',cuts,'-movflags','+faststart']


def encode_one(folder,path,view):
    p,q=RANGES[view]
    cmd=ff()+['-n','-threads','4','-framerate','24','-start_number',str(p),'-i',str(folder/'%04d.png')]
    subprocess.run([*cmd,*master(q-p+1,'0'),str(path)],check=True)


def cut(winter,wide,detail,dest):
    # 切特写时保持原帧号。第 191 帧之后接第二台摄影机的第 192 帧。
    stop=192 if detail else 336
    frames=288 if detail else 336
    pngs(winter,0,COUNT)
    cmd=ff()+['-n','-f','rawvideo','-pix_fmt','bgr24','-s',f'{W}x{H}','-r','24','-i','pipe:0',
              *master(frames,'4.5,6.0,8.0' if detail else '4.5,6.0'),str(dest)]
    with subprocess.Popen(cmd,stdin=subprocess.PIPE) as output:
        with decode(winter,0,COUNT) as old,decode(wide,START,stop) as new:
            for i in range(stop):
                if i<COUNT:
                    image=grade(old())
                    if i>=START:image=iris(image,new(),i)
                    image=np.clip(image,0,255).astype(np.uint8)
                else:
                    image=new()
                output.stdin.write(memoryview(image))
                if i%24==0:print('显影',i,flush=True)
        if detail:
            with decode(detail,192,288) as close:
                for i in range(192,288):
                    output.stdin.write(memoryview(close()))
                    if i%24==0:print('特写',i,flush=True)
        output.stdin.close()
        if output.wait():raise RuntimeError('MP4 编码失败')


def main():
    global FFMPEG
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--mode',choices=NAMES,default='wide')
    p.add_argument('--width',type=int,choices=[960,1280,1920,3840],default=3840)
    p.add_argument('--samples',type=int)
    p.add_argument('--root',type=Path,default=OUTPUT/'frames')
    p.add_argument('--winter',type=Path,help='含 0000.png 至 0143.png 的第 90 镜原色目录')
    p.add_argument('--dest',type=Path,default=OUTPUT/'delivery')
    p.add_argument('--ffmpeg',default=os.getenv('FFMPEG_EXE','ffmpeg'))
    opts=p.parse_args(sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else sys.argv[1:])
    FFMPEG=shutil.which(opts.ffmpeg)
    if not FFMPEG:p.error('请设置 --ffmpeg 或 FFMPEG_EXE')
    if opts.mode in ('transition','film') and opts.winter is None:
        p.error('请提供 --winter')
    configure(opts.width)
    samples=opts.samples or {960:8,1280:24,1920:48,3840:112}[W]
    label='4K' if W==3840 else f'{H}p'
    opts.dest.mkdir(exist_ok=True,parents=True)
    target=opts.dest/(NAMES[opts.mode]+'-'+label+'.mp4')
    if target.exists():raise FileExistsError(target)
    with tempfile.TemporaryDirectory(dir=opts.dest) as tmp:
        path=Path(tmp)/target.name
        if opts.mode in ('wide','detail'):
            src,info=checked(opts.root,opts.mode,samples,W)
            encode_one(src,path,opts.mode)
        else:
            wide,info=checked(opts.root,'wide',samples,W)
            detail=None
            if opts.mode=='film':
                detail,b=checked(opts.root,'detail',samples,W)
                if b['scene']!=info['scene']:raise ValueError('两机位来自不同工程')
            cut(opts.winter,wide,detail,path)
        if not path.is_file() or path.stat().st_size<4096:raise ValueError('未得到视频')
        if target.exists():raise FileExistsError(target)
        path.replace(target)
    print(target.name,digest(target),flush=True)


if __name__=='__main__':main()
