"""Optional Blender Asset Browser contact views. No external pictures or texture maps."""
from pathlib import Path
from math import sqrt
import bpy
import numpy as np
from .mesh import V, Z, X, Y, Mesh, rgb, instance, collection
from . import studio as st, surface as S

CATEGORIES=[
    ('01 水生植物',('荷花','荷叶')),
    ('02 岸花与草叶',('花卉','草本')),
    ('03 乔木',('乔木',)),
    ('04 飞鸟与小动物',('昆虫','鸟','蜗牛')),
    ('05 水下生灵',('鱼',)),
]


def labels():
    return [(f'fd28ecd3-8425-49fe-af97-29ff522bd5{i:02d}',name,kinds)
            for i,(name,kinds) in enumerate(CATEGORIES,1)]


def registered():
    return sorted([c for c in bpy.data.collections if c.asset_data],key=lambda c:c.name)


def classification(c):
    tags={tag.name for tag in c.asset_data.tags}
    return next(((key,label) for key,label,kinds in labels() if tags.intersection(kinds)),None)


def assign(folder):
    cats=Path(folder)/'blender_assets.cats.txt'
    tabs=labels()
    txt='# 圆明园 · 水岸生境\nVERSION 1\n\n'+''.join(
        f'{key}:水岸生境/{name}:{name}\n' for key,name,_ in tabs)
    if cats.exists() and cats.read_text('utf8')!=txt:
        raise ValueError('目录中已有其他资产分类表，请另选工程目录')
    cats.parent.mkdir(parents=True,exist_ok=True)
    if not cats.exists():
        cats.write_text(txt,encoding='utf8')
    for c in registered():
        category=classification(c)
        if category:
            c.asset_data.catalog_id=category[0]


def extent(c):
    lo,hi=np.full(3,np.inf),np.full(3,-np.inf)
    for obj in c.all_objects:
        if obj.type!='MESH':
            continue
        tr=obj.matrix_basis.copy()
        p=obj.parent
        while p:
            tr=p.matrix_basis@tr
            p=p.parent
        mat=np.array(tr)
        v=np.empty((len(obj.data.vertices),3),dtype='f')
        obj.data.vertices.foreach_get('co',v.ravel())
        world=v@mat[:3,:3].T+mat[:3,3]
        lo=np.minimum(lo,world.min(0))
        hi=np.maximum(hi,world.max(0))
    return V((lo+hi)*.5), V(hi-lo)


def embed(asset, path):
    """Write the generated native preview to the collection datablock."""
    ok=False
    with bpy.context.temp_override(id=asset):
        if bpy.ops.ed.lib_id_load_custom_preview.poll():
            ok='FINISHED' in bpy.ops.ed.lib_id_load_custom_preview(filepath=str(path.resolve()))
    if not ok:
        im=bpy.data.images.load(str(path.resolve()),check_existing=False)
        preview=asset.preview_ensure()
        preview.image_size=im.size[:]
        pixels=np.empty(im.size[0]*im.size[1]*4,dtype='f')
        im.pixels.foreach_get(pixels)
        preview.image_pixels_float=pixels
        bpy.data.images.remove(im)
    preview=asset.preview_ensure()
    if min(preview.image_size)<32:
        raise ValueError('缩略图未写入 '+asset.name)


def thumbnails(scene, folder, resolution=256, spp=12, limit=None):
    out=Path(folder).resolve()
    out.mkdir(parents=True,exist_ok=True)
    objects=registered()[:limit]
    studio=bpy.data.scenes.new('缩略图工作台')
    studio.render.engine='CYCLES'
    studio.render.resolution_percentage=100
    studio.render.resolution_x=studio.render.resolution_y=resolution
    studio.render.threads_mode='FIXED'
    studio.render.threads=2
    studio.render.image_settings.file_format='PNG'
    studio.render.image_settings.color_mode='RGBA'
    studio.render.image_settings.color_depth='8'
    studio.cycles.device='CPU'
    studio.cycles.samples=spp
    studio.cycles.max_bounces=4
    studio.cycles.diffuse_bounces=2
    studio.cycles.use_denoising=True
    studio.cycles.sample_clamp_indirect=2.
    studio.view_settings.view_transform='AgX'
    studio.view_settings.look='AgX - Medium High Contrast'
    work=collection(studio,'临时摄影台',3)
    st.sunlight(studio,work,(-.81,-.53,.81),7.68,.34,-.27).data.angle=.29
    ground=Mesh()
    ground.patch(2,2,lambda t,s:(V(((t-.5)*118.,(s-.5)*118.,0.)),rgb('85877e')),True)
    floor=ground.finish(work,'临时背景',S.layer('台面',rough=.9))
    cam=st.camera(work,'临时机位',(.4,-3.,1.1),(0,0,0),82.,8.)
    cam.data.dof.use_dof=False
    studio.camera=cam
    for i,c in enumerate(objects):
        name=c.name
        path=out/(name+'.png')
        if not path.exists():
            center,span=extent(c)
            size=max(span)
            ob=instance(work,c,'临时模特',-center/size,1./size)
            floor.location.z=-span.z/(2.*size)-.003
            direction=V((.57,-1.,.43))
            tags={tag.name for tag in c.asset_data.tags}
            if '昆虫' in tags:
                direction=V((.335,-.48,1.))
                floor.location.z-=.19
            elif '乔木' in tags:
                direction=V((.63,-1.,.367))
            elif '荷叶' in tags:
                direction=V((.47,-.83,.77))
            elif '鸟' in tags:
                direction=V((.41,-1.,.223))
            elif '鱼' in tags:
                direction=V((.16,-1.,.52))
                floor.location.z-=.063
            cam.location=direction.normalized()*3.03
            cam.rotation_euler=(-direction).to_track_quat('-Z','Y').to_euler()
            studio.frame_set(72)
            studio.render.filepath=str(path)
            print('PREVIEW',i+1,len(objects),name,flush=True)
            bpy.ops.render.render(write_still=True,scene=studio.name)
            bpy.data.objects.remove(ob,do_unlink=True)
        embed(c,path)
    bpy.data.scenes.remove(studio,do_unlink=True)
    scene.frame_set(72)
    bpy.context.view_layer.update()
    print('Attached',len(objects),'native previews',flush=True)
