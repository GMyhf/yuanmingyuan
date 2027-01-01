"""Optional near-camera branch of the native shot-10 geometry.
Run after v180_courtyard.py --blend. Never edits the input .blend.

python tools/haiyan_detail.py --scene out/review/hall.blend --out out/review/tight.png
V179_OFF=hy_lens_drops,hy_lens_stream to disable individual adjustments.
"""
import argparse
import os
from pathlib import Path
import sys
import bpy
import numpy as np

sys.path.insert(0,str(Path(__file__).resolve().parent))
from yuan_garden import studio


def change_radius(ob,k):
    """Resize local sections around the unmodified centre coordinates."""
    a=ob.data.attributes['hy_axis']
    idx=np.empty(len(a.data),dtype='i')
    ob.data.attributes['hy_i'].data.foreach_get('value',idx)
    v=np.empty((len(a.data),3),dtype='f')
    a.data.foreach_get('vector',v.ravel())
    assert idx.max()+1==len(k) and idx.min()==0
    assert np.isfinite(k).all() and min(k)>0 and max(k)<=1
    v*=np.asarray(k,dtype='f')[idx,None]
    a.data.foreach_set('vector',v.ravel())
    ob.data.update()


def drops(s):
    """Taper suspended beads for a closer lens. Stable variation across all 144 frames."""
    for name,low,high in [('V172 spray',.294,.684),('V172 splash',.539,.815)]:
        ob=s.objects[name]
        count=len(ob.data.vertices)//12
        rng=np.random.default_rng(829 if name.endswith('spray') else 831)
        factors=low+(high-low)*rng.random(count)**1.67
        change_radius(ob,factors)
        ob['HY10_detail_range']=(low,high)
        print('Near',name,count,'median radius factor',round(float(np.median(factors)),4),flush=True)


def stream(s):
    """Keep the central filament, narrow the outer strands and move aeration downstream."""
    ob=s.objects['V172 torrent']
    m=ob.data
    count=len(m.vertices)//9
    assert count==12*460*9
    pos=np.tile(np.linspace(0.,1.,460),count//460)
    def smooth(x):
        t=np.clip(x,0.,1.)
        return t*t*(3.-2.*t)
    weight=smooth((pos-.055)/.781)
    main=np.arange(count)<12*460
    scale=np.where(main,1.,.478+.224*weight)
    change_radius(ob,scale)
    # These attributes are consumed by the existing glass / aeration material.
    for key,arr in [('hy_clear',np.where(main,.995-.413*weight,.979-.616*weight)),
                    ('hy_fins',np.where(main,0.,.24+.76*(1.-smooth((pos-.109)/.319))))]:
        a=m.attributes[key]
        a.data.foreach_set('value',np.repeat(arr.astype('f'),9))
    s.cycles.transparent_max_bounces=max(32,s.cycles.transparent_max_bounces)
    s.cycles.transmission_bounces=max(8,s.cycles.transmission_bounces)
    m.update()


ACTS={10:(('hy_lens_drops',drops),('hy_lens_stream',stream))}


def check(s):
    """Compare evaluated centres to the actual shape-key trajectories, in metres."""
    error=0.
    for f in (0,72,143):
        s.frame_set(f)
        dg=bpy.context.evaluated_depsgraph_get()
        for key,n in [('torrent',9),('spray',12),('splash',12)]:
            obj=s.objects['V172 '+key]
            guide=s.objects[obj['HY10_motion']]
            vertices=obj.evaluated_get(dg).data.vertices
            co=np.empty((len(vertices),3),dtype='f')
            vertices.foreach_get('co',co.ravel())
            centers=co.reshape(-1,n,3).mean(1)
            block=guide.data.shape_keys.key_blocks[f]
            src=np.empty((len(block.data),3),dtype='f')
            block.data.foreach_get('co',src.ravel())
            assert np.isfinite(co).all()
            error=max(error,float(abs(src[:len(centers)]-centers).max()))
    assert error<.0001,error
    print('Checked 0/72/143. Maximum centre error (m)',error,flush=True)


def main():
    ap=argparse.ArgumentParser()
    ap.add_argument('--scene',type=Path,required=True)
    ap.add_argument('--out',type=Path)
    ap.add_argument('--blend',type=Path)
    ap.add_argument('--frame',type=int,default=72)
    ap.add_argument('--width',type=int,default=800)
    ap.add_argument('--spp',type=int,default=14)
    args=ap.parse_args()
    if not (args.out or args.blend):
        ap.error('请指定新的 --out 或 --blend 路径')
    for output,ext in [(args.out,'.png'),(args.blend,'.blend')]:
        if output and (output.exists() or output.suffix.lower()!=ext):
            ap.error('请选择未使用的 '+ext+' 路径')
    assert 0<=args.frame<=143 and args.width>0 and args.spp>0
    bpy.ops.wm.open_mainfile(filepath=str(args.scene.resolve()),use_scripts=False)
    s=bpy.context.scene
    if s.get('HY10_model',True) or s.get('HY10_closewater') or not s.get('HY10_source','').startswith('V17.9'):
        ap.error('请使用尚未应用近摄调整的夏庭完整版')
    off=set(os.environ.get('V179_OFF','').split(','))
    for key,fn in ACTS[10]:
        if key not in off:
            fn(s)
    s['HY10_closewater']=','.join(k for k,_ in ACTS[10] if k not in off) or 'off'
    layers=[c for c in bpy.data.collections if c.name.startswith('飞滴')]
    for col in layers:
        col.hide_viewport=False
    check(s)
    for col in layers:
        col.hide_viewport=True
    s.camera=next(o for o in s.objects if o.type=='CAMERA' and o.name.startswith('04 ·'))
    s.frame_set(args.frame)
    s.render.threads_mode='FIXED'
    s.render.threads=2
    s.cycles.device='CPU'
    if args.blend:
        s.name='海晏堂 · 水钟近摄'
        for ui in bpy.data.screens:
            for area in ui.areas:
                if area.type=='VIEW_3D':
                    area.spaces.active.camera=s.camera
        title=bpy.data.texts.new('近摄副本 · 说明.txt')
        title.write('此副本供 04 号机位检查水束。载入后关闭脚本也可渲染。请保留原始夏庭版用于主机位。')
        studio.save(args.blend)
    if args.out:
        args.out.parent.mkdir(parents=True,exist_ok=True)
        studio.render(s,'04',args.out,args.width,args.spp,args.frame)


if __name__=='__main__':
    main()
