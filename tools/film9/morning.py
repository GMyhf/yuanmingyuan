"""晨光剪辑。用已打包的原工程制作石雕移焦镜头，独立出片，无需联网。"""
import argparse
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

import bpy
from mathutils import Vector

HERE=Path(__file__).resolve().parent
sys.dont_write_bytecode=True
sys.path.insert(0,str(HERE))
import render
import verify
from reproduce import TARGET,OUT,launch

CUT=OUT/'Morning-Cut.blend'
SHOTS=(('carving','卷叶 · 水线',108,191),
       ('detail','铜鹿 · 逆光',192,263),
       ('wide','水法 · 全景',264,335))
render.RANGES['carving']=(108,191)


def shot_at(frame):
    # 同一条轨道向前、向右。水平视角不随调焦而变。
    u=(frame-108.)/83.
    pos=Vector((11.442+1.984*u,33.874+1.086*u,-5.594+.179*u))
    target=Vector((-8.381-.212*u,52.37,-3.479-.165*u))
    # 平滑改变屈光度，避免拉焦中间突然加速。
    t=min(1.,max(0.,(frame-129.)/42.))
    t=t*t*t*(10.+t*(-15.+6.*t))
    rear=(pos-target).length
    near=11.265+0.628*u
    dist=1./((1.-t)/rear+t/near)
    return pos,target,dist


def hedge_detail(ob,rng):
    """近景内的绿篱。保留原叶柄和朝向，补出弯曲叶缘与叶尖。"""
    import numpy as np
    from geometry9 import mesh
    original=ob.data
    points=np.empty((len(original.vertices)//5,5,3),'f')
    original.vertices.foreach_get('co',points.ravel())
    keep=(points[:,0,0]<-13.67)|(points[:,0,0]>-5.8)
    low,hi=points[keep],points[~keep]
    if not len(hi):return
    a,b=hi[:,0],hi[:,4]
    if ob.name.startswith('院隅'):
        # 用最近的实枝作为叶柄起点，防止叶片悬空。
        from mathutils.kdtree import KDTree
        twigs=bpy.data.objects['院隅 · 海棠枝'].data
        branches=np.empty((len(twigs.vertices)//5,5,3),'f')
        twigs.vertices.foreach_get('co',branches.ravel())
        tree=KDTree(len(branches))
        for i,p in enumerate(branches.mean(1)):tree.insert(p,i)
        tree.balance()
        hub=np.array([tree.find(v)[0][:] for v in a],dtype='f')
        line=a-hub
        tang=np.cross(line,[0.,0.,1.])
        tang/=np.maximum(np.linalg.norm(tang,axis=1,keepdims=True),1e-8)
        norm=np.cross(tang,line)
        norm/=np.maximum(np.linalg.norm(norm,axis=1,keepdims=True),1e-8)
        radius=rng.uniform(.0011,.0021,(len(a),1,1))
        ring=radius*np.stack([tang,norm,-tang,-norm],1)
        pts=np.concatenate([hub[:,None,:]+ring,a[:,None,:]+.42*ring],1)
        face=np.array([(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)])
        faces=(face+np.arange(len(a))[:,None,None]*8).reshape(-1,4)
        mesh('叶柄 · 海棠',pts,faces,twigs.materials[0],True,ob.users_collection[0])
    along=b-a
    across=(hi[:,3]-hi[:,1])*.5
    axis=np.cross(along,across)
    axis/=np.maximum(.0001,np.linalg.norm(axis,axis=1,keepdims=True))
    axis*=np.linalg.norm(across,axis=1,keepdims=True)
    amp=rng.uniform(-.26,.34,(len(hi),1))
    twist=rng.normal(0,.36,(len(hi),1))
    elong=rng.uniform(-.32,.25,(len(hi),1))
    size=rng.uniform(.68,.975,(len(hi),1))
    shape=[a]
    triangles=[(0,1,2),(0,2,3)]
    sections=(.071,.164,.282,.425,.573,.696,.822,.917,.969)
    for j,t in enumerate(sections):
        z=np.sin(np.pi*t)
        center=a+along*t+axis*(amp*z)
        width=size*(z**.728)*(1.+elong*(2*t-1.))
        delta=width*(across+twist*(t-.41)*axis)
        lower=center+axis*(width*.244)
        shape.extend([lower-delta,center,lower+delta])
        if j:
            k=1+3*(j-1)
            for i in (k,k+1):triangles.extend([(i,i+3,i+1),(i+1,i+3,i+4)])
    k=len(shape)-3
    triangles.extend([(k+1,k,k+3),(k+1,k+3,k+2)])
    shape.append(b)
    high=np.stack(shape,axis=1)
    simple=np.array([(0,1,2),(0,2,3),(2,1,4),(2,4,3)])
    face_low=(simple+np.arange(len(low))[:,None,None]*5).reshape(-1,3)
    face_hi=(np.array(triangles)+5*len(low)+np.arange(len(hi))[:,None,None]*len(shape)).reshape(-1,3)
    part=mesh(ob.name+' · 近景',np.vstack([low.reshape(-1,3),high.reshape(-1,3)]),
              np.vstack([face_low,face_hi]),original.materials[0])
    ob.data=part.data
    bpy.data.objects.remove(part,do_unlink=True)
    if original.users==0:bpy.data.meshes.remove(original)


def edgefinish(s):
    """近景提高西侧卷首的采样密度，并顺着轮廓收光返边。"""
    import numpy as np
    import restoration as r
    ob=s.objects['西 · 侧翼']
    old=r.ornament.Stone
    r.ornament.Stone=r.Dressed
    try:
        v,q,b,d=r.ornament.wing(-1,.36)
    finally:
        r.ornament.Stone=old
    v[:,2]-=.031
    v*=(r.SX,r.SY,r.SZ)
    v+=(0,r.Y0,r.Z0)
    n=len(b)
    steps=12
    face_count=len(q)-steps*n
    front=len(v)-steps*n
    if set(b)!={i for i in range(len(v)-n,len(v))} or q[face_count,1]!=front:
        raise ValueError('卷首返边拓扑改变')
    # 正面只沿深度方向顺磨。外轮廓固定，保留卷叶的阴刻线。
    core=q[:face_count].ravel()
    nxt=np.roll(q[:face_count],-1,axis=1).ravel()
    count=np.bincount(core,minlength=front)
    interior=np.flatnonzero(count==4)
    nbr=nxt[np.argsort(core,kind='stable')[np.cumsum(count)[interior,None]-np.arange(1,5)]]
    for _ in range(6):
        v[interior,1]+=.55*(v[nbr,1].mean(1)-v[interior,1])
    x=v[-steps*n:].reshape(steps,n,3)
    c=d[-steps*n:].reshape(steps,n)
    # 十二圈侧面顶点，按距棱线的距离加权。
    def smooth(a,iters):
        for i in range(iters):
            a=.5*a+.25*(np.roll(a,1,axis=1)+np.roll(a,-1,axis=1))
        return a
    weight=np.array([.19,.52,.83,.96,.99,.99,.99,.99,.99,.99,.92,.73],np.float32)[:,None]
    x+=(smooth(x,51)-x)*weight[:,:,None]
    c+=weight*(smooth(c,45)-c)
    part=r.relief('西侧卷首 · 近景',[v,q,b,d],ob.data.materials[0])
    me=ob.data
    ob.data=part.data
    bpy.data.objects.remove(part,do_unlink=True)
    if me.users==0:bpy.data.meshes.remove(me)
    rng=np.random.default_rng(91182)
    for obj in sorted(s.objects,key=lambda o:o.name):
        if obj.name.startswith('花台 · 小叶') or obj.name.split('.')[0]=='院隅 · 海棠':
            hedge_detail(obj,rng)
        if obj.name.startswith('喷泉 · 十犬射水'):
            mod=obj.modifiers.new('近景细分','SUBSURF')
            mod.levels=0
            mod.render_levels=1
            mod.quality=2
    print('卷首细分',len(v),n,flush=True)


def install(s):
    data=bpy.data.cameras.new('大水法 · 卷叶与水')
    ob=bpy.data.objects.new('09 · 水脉',data)
    bpy.data.collections['01 · 镜头与光线'].objects.link(ob)
    data.display_size=1.27
    s['cam_carving']=ob.name
    data.sensor_width=36.
    data.lens=138.
    data.dof.use_dof=True
    data.dof.aperture_blades=11
    data.dof.aperture_fstop=2.04
    for frame in range(107,193):
        pos,aim,dist=shot_at(frame)
        ob.location=pos
        ob.rotation_euler=(aim-pos).to_track_quat('-Z','Y').to_euler()
        data.dof.focus_distance=dist
        ob.keyframe_insert(data_path='location',frame=frame)
        ob.keyframe_insert(data_path='rotation_euler',frame=frame)
        data.keyframe_insert(data_path='dof.focus_distance',frame=frame)
    for marker in list(s.timeline_markers):
        s.timeline_markers.remove(marker)
    for view,label,lo,hi in SHOTS:
        mk=s.timeline_markers.new(label,frame=lo)
        mk.camera=s.objects[s['cam_'+view]]
    # 调焦用实拍式轨道和镜头焦距，转场只切机位。
    s.camera=ob
    s.frame_set(108)
    s.render.use_stamp_filename=False
    s.render.filepath='//frames/manual-cut/9/'
    bpy.ops.object.select_all(action='DESELECT')
    bpy.context.view_layer.objects.active=ob
    for screen in bpy.data.screens:
        for area in screen.areas:
            for sp in area.spaces:
                if sp.type=='VIEW_3D':
                    sp.region_3d.view_perspective='CAMERA'
                    sp.region_3d.view_camera_zoom=7.
                    sp.shading.type='SOLID'
                    sp.shading.color_type='MATERIAL'
                    sp.overlay.show_overlays=False
                if sp.type=='FILE_BROWSER' and sp.params:
                    sp.params.directory=b'//'+b'_'*384
                    sp.params.directory=b'//'
    edgefinish(s)


def verify_cut(s):
    if s.get('source_blend')!=render.digest(TARGET):
        raise ValueError('剪辑版与原始工程不一致，请用同一份重建结果')
    if (s.frame_start,s.frame_end,s.render.fps,s.render.fps_base)!=(108,335,24,1):
        raise ValueError('第 9 镜时间线不一致')
    if bpy.data.libraries or bpy.data.texts or any(im.source=='FILE' and not im.packed_file for im in bpy.data.images):
        raise ValueError('缺少内嵌资源')
    if len(s.timeline_markers)!=len(SHOTS):
        raise ValueError('切点错误')
    current=s.frame_current
    try:
        for view,label,lo,hi in SHOTS:
            cam=s.objects[s['cam_'+view]]
            mark=s.timeline_markers[label]
            if mark.frame!=lo or mark.camera!=cam:
                raise ValueError('摄影机标记丢失')
            for frame in [lo,(lo+hi)//2,hi]:
                s.frame_set(frame)
                if s.camera!=cam:
                    raise ValueError('机位切换失败 '+str(frame))
                if view=='carving':
                    pos,aim,dist=shot_at(frame)
                    forward=cam.rotation_euler.to_matrix()@Vector((0,0,-1))
                    if (cam.location-pos).length>.0001 or (forward-(aim-pos).normalized()).length>.0001:
                        raise ValueError('机位移动有误')
                    if abs(cam.data.dof.focus_distance-dist)>.0001:
                        raise ValueError('焦点不在设计轨迹上')
    finally:
        s.frame_set(current)
    print('三机位通过检查',flush=True)


def open_scene(path):
    if 'FINISHED' not in bpy.ops.wm.open_mainfile(filepath=str(path),load_ui=False,use_scripts=False):
        raise RuntimeError('载入失败 '+path.name)
    return bpy.context.scene


def prepare(read_only):
    bpy.context.preferences.use_preferences_save=False
    if not CUT.exists():
        if read_only:raise FileNotFoundError(CUT)
        if not TARGET.exists():
            verify.inspect_sources()
            launch('build')
        scene=open_scene(TARGET)
        verify.inspect_scene(scene)
        scene['source_blend']=render.digest(TARGET)
        install(scene)
        verify_cut(scene)
        bpy.context.preferences.filepaths.file_preview_type='NONE'
        bpy.context.preferences.filepaths.save_version=0
        if CUT.exists():raise FileExistsError(CUT)
        result=bpy.ops.wm.save_as_mainfile(filepath=str(CUT),compress=True,relative_remap=False,copy=True)
        if 'FINISHED' not in result:raise RuntimeError('保存三机位工程失败')
    verify_cut(open_scene(CUT))


def export(args):
    import delivery
    executable=shutil.which(args.ffmpeg)
    if not executable:raise FileNotFoundError('请指定含 libx264 的 FFmpeg')
    delivery.FFMPEG=executable
    label='4K' if args.width==3840 else str(args.width*9//16)+'p'
    path=args.dest/('Morning-Cut-'+label+'.mp4')
    if path.exists():raise FileExistsError(path)
    path.parent.mkdir(exist_ok=True,parents=True)
    inputs=[]
    original=render.digest(TARGET)
    edited=render.digest(CUT)
    for view,title,lo,hi in SHOTS:
        folder,meta=delivery.checked(OUT/'frames',view,args.samples,args.width)
        if meta['scene']!=(edited if view=='carving' else original):
            raise ValueError('输出帧与工程不一致 '+title)
        inputs.extend(folder/f'{f:04d}.png' for f in range(lo,hi+1))
    if [int(p.stem) for p in inputs]!=list(range(108,336)):
        raise ValueError('时序不连续')
    with tempfile.TemporaryDirectory(dir=path.parent) as td:
        temp=Path(td)/path.name
        cmd=delivery.ff()+['-n','-threads','4','-framerate','24','-f','image2pipe',
                           '-vcodec','png','-i','pipe:0',
                           *delivery.master(228,'0,3.5,6.5'),str(temp)]
        with subprocess.Popen(cmd,stdin=subprocess.PIPE) as p:
            for frame in inputs:
                with frame.open('rb') as src:
                    shutil.copyfileobj(src,p.stdin,1024*1024)
            p.stdin.close()
            if p.wait():raise RuntimeError('编码失败')
        if temp.stat().st_size<4096:raise RuntimeError('输出为空')
        if path.exists():raise FileExistsError(path)
        temp.replace(path)
    print(path.name,render.digest(path),flush=True)


def main():
    if not bpy.app.background or not bpy.app.factory_startup or bpy.data.filepath:
        raise RuntimeError('请从后台空白场景开始')
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--device',choices=['CPU','METAL','OPTIX','CUDA'],default='CPU')
    p.add_argument('--width',type=int,choices=[960,1280,1920,3840],default=960)
    p.add_argument('--samples',type=int)
    p.add_argument('--linear',action='store_true')
    p.add_argument('--frames',help='移焦镜头为 108 至 191 帧，缺省只出第 150 帧')
    p.add_argument('--ffmpeg',default=os.environ.get('FFMPEG_EXE','ffmpeg'))
    p.add_argument('--dest',type=Path,default=OUT/'delivery')
    mode=p.add_mutually_exclusive_group()
    mode.add_argument('--build-only',action='store_true')
    mode.add_argument('--check-only',action='store_true')
    mode.add_argument('--cut-only',action='store_true',help='使用已渲染的三机位合成 228 帧，另需 FFmpeg')
    args=p.parse_args(sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else [])
    if args.samples is None:
        args.samples={960:8,1280:24,1920:48,3840:112}[args.width]
    if not 1<=args.samples<=4096:p.error('采样应为 1–4096')
    if args.build_only or args.cut_only:
        if args.frames:p.error('该操作不接受 --frames')
    render.frames(args.frames or '150','carving')
    # 载入 .blend 前绝对化相对路径。
    args.dest=args.dest.resolve()
    prepare(args.check_only or args.cut_only)
    if args.build_only:return
    if args.cut_only:
        export(args)
        return
    opts=['--view','carving','--device',args.device,'--width',str(args.width),
          '--samples',str(args.samples),'--frames',args.frames or '150']
    if args.linear:opts.append('--linear')
    if args.check_only:opts.append('--check-only')
    sys.argv=[__file__,'--',*opts]
    render.main()


if __name__=='__main__':
    main()
