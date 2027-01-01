"""Build a separate Blender library and plate. No production scene is opened."""
from pathlib import Path
import argparse
import sys
import bpy
sys.path.insert(0,str(Path(__file__).resolve().parent))
from yuan_garden import studio, pond, catalog


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--blend', type=Path)
    ap.add_argument('--open', type=Path)
    ap.add_argument('--previews', type=Path, help='可选。按模型渲染并内嵌资产预览，复用目录下已有的同名 PNG')
    ap.add_argument('--render', type=Path)
    ap.add_argument('--id', default='01')
    ap.add_argument('--frame', type=int, default=72)
    ap.add_argument('--width', type=int, default=800)
    ap.add_argument('--spp', type=int, default=16)
    args = ap.parse_args()
    if not (args.blend or args.render):
        ap.error('请指定 --blend 或 --render')
    if args.render and (args.render.exists() or args.render.suffix.lower()!='.png'):
        ap.error('请为静帧指定新的 PNG 路径')
    if min(args.width,args.spp)<1 or not (0<=args.frame<=143):
        ap.error('宽度、采样数须为正数，帧号应在 0 到 143 之间')
    if args.open:
        bpy.ops.wm.open_mainfile(filepath=str(args.open.resolve()),use_scripts=False)
        s = bpy.context.scene
    else:
        s = pond.build()
    print('Mesh faces',sum(len(m.polygons) for m in bpy.data.meshes),
          'assets',len([c for c in bpy.data.collections if c.asset_data]),flush=True)
    if args.blend:
        if args.blend.exists() or args.blend.suffix.lower() != '.blend':
            raise ValueError('请指定新的 .blend 路径')
        catalog.assign(args.blend.resolve().parent)
        if args.previews:
            catalog.thumbnails(s,args.previews)
        studio.save(args.blend)
    if args.render:
        args.render.parent.mkdir(parents=True,exist_ok=True)
        s.render.threads_mode='FIXED'
        s.render.threads=2
        s.cycles.device='CPU'
        studio.render(s,args.id,args.render,args.width,args.spp,args.frame)


if __name__ == '__main__':
    main()
