"""大水法第 9 镜的离线入口。以 Blender 自带的 Python 运行。"""
from pathlib import Path
import argparse
import subprocess
import sys
import bpy

HERE=Path(__file__).resolve().parent
ROOT=HERE.parents[1]
OUT=ROOT/'out/film9'
TARGET=OUT/'Dashuifa-09.blend'
sys.dont_write_bytecode=True
sys.path.insert(0,str(HERE))
import render
import verify


def launch(script,*args,scene=False):
    cmd=[bpy.app.binary_path,'--background','--factory-startup','--disable-autoexec','--python-exit-code','5']
    if scene:cmd.append(str(TARGET))
    cmd.extend(['--python',str(HERE/(script+'.py'))])
    if args:cmd.extend(['--',*args])
    result=subprocess.run(cmd,cwd=ROOT,check=False)
    if result.returncode:raise RuntimeError(f'{script} 失败，退出码 {result.returncode}')


def main():
    if not bpy.app.background or not bpy.app.factory_startup or bpy.data.filepath:
        raise RuntimeError('请从空白场景在后台运行')
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--device',choices=['OPTIX','CUDA','METAL','CPU'],default='CPU')
    p.add_argument('--view',choices=['wide','detail','both'],default='wide')
    p.add_argument('--width',type=int,choices=[960,1280,1920,3840],default=960)
    p.add_argument('--samples',type=int)
    p.add_argument('--frames',help='指定帧号或闭区间，例如 162-173,235')
    p.add_argument('--linear',action='store_true',help='另存线性半精度 OpenEXR')
    modes=p.add_mutually_exclusive_group()
    modes.add_argument('--build-only',action='store_true',help='只建模并重新载入检查')
    modes.add_argument('--check-only',action='store_true',help='只查验输入、工程和已有帧')
    modes.add_argument('--movie',action='store_true',help='渲染缺帧并合成完整 MP4')
    modes.add_argument('--encode-only',action='store_true',help='读取已验证渲染帧，无需重新渲染')
    args=p.parse_args(sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else [])
    views=('wide','detail') if args.view=='both' else (args.view,)
    if args.samples is None:
        args.samples={960:8,1280:24,1920:48,3840:112}[args.width]
    if not 1<=args.samples<=4096:p.error('采样数应为 1–4096')
    if args.frames and (args.movie or args.encode_only or args.build_only):
        p.error('--frames 只用于渲染帧或检查帧')
    for view in views:
        if args.frames:render.frames(args.frames,view)
    if args.encode_only:
        for view in views:
            launch('movie','--view',view,'--width',str(args.width),'--samples',str(args.samples))
        return
    verify.inspect_sources()
    if not TARGET.exists():
        if args.check_only:raise FileNotFoundError(TARGET)
        launch('build')
    launch('verify',scene=True)
    if args.build_only:return
    for view in views:
        requested=args.frames or ('all' if args.movie else ('167' if view=='wide' else '240'))
        settings=['--view',view,'--width',str(args.width),'--samples',str(args.samples)]
        run=[*settings,'--frames',requested,'--device',args.device]
        if args.linear:run.append('--linear')
        if not args.check_only:
            launch('render',*run,scene=True)
        launch('render',*run,'--check-only',scene=True)
        if args.movie:
            launch('movie',*settings)
    print('完成',OUT,flush=True)


if __name__=='__main__':main()
