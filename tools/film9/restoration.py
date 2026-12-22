"""用第 90 镜整理的石作轮廓还原第 9 镜。只生成三维表面，不贴照片。"""
import sys
from pathlib import Path

import numpy as np

HERE=Path(__file__).resolve().parent
OUT=HERE.parents[1]/'out/film9'
sys.dont_write_bytecode=True
sys.path.insert(0,str(HERE.parent/'ruins90'))
import carve,ornament,sculpt
sys.path.remove(str(HERE.parent/'ruins90'))

PIECES=[
    ('卷拱',carve.top,.58),
    ('承托',carve.shoulder,.591),
    ('内柱',carve.shaft,.756),
    ('裙板',ornament.apron,.825),
    ('蚌壳',ornament.shell,.733),
    ('侧翼',ornament.wing,.728),
    ('外柱',ornament.fluted,.809),
]
SX,SY,SZ=1.565,1.57,1.80
Y0,Z0=52.92,-6.720
CACHE=OUT/'relief.npz'


class Dressed(sculpt.Stone):
    """保留雕凿和榫接，减弱遗址里的风化与剥蚀。"""
    def __init__(self,path,h,seed,warp=1.0):
        super().__init__(path,h,seed,warp*.445)

    def weather(self,factor=1.0):
        self.damage*=.049
        # 填合翼石断口。保留一线干砌缝。
        if self.left<-13 and self.top>9 and self.z.shape[1]>650:
            # 只作用于翼石的内轮廓。沟槽两侧的线脚连续。
            slit=abs(self.x-204-(self.y-157)*.54)
            seam=sculpt.ease(7,2,slit)
            span=round(7/self.h)
            across=(np.roll(self.z,span,axis=1)+np.roll(self.z,-span,axis=1))*.5
            self.z[:]=sculpt.mix(self.z,across-1.4,seam)
            self.dark*=1-seam*.80
        skin=self.z.copy()
        super().weather(factor*.35)
        self.z[:]=sculpt.mix(skin,self.z,.518)
        self.dark[:]=np.clip(self.dark*.75,-.24,.84)


def assemble(cache=True):
    parts={}
    # 取遗存较完整一侧的外柱，两侧各自赋予石色和手工差异。
    old=carve.Stone,ornament.Stone
    carve.Stone=ornament.Stone=Dressed
    try:
        for idx,(name,fn,h) in enumerate(PIECES):
            for sign in (-1,1):
                side=1 if fn is ornament.fluted else sign
                v,q,b,d=fn(side,h)
                if sign!=side:
                    v[:,0]*=-1.
                    q,b=q[:,::-1],b[::-1]
                    v[:,2]+=.0031*np.sin(v[:,0]*7+v[:,2]*9)
                if fn in (ornament.apron,ornament.fluted):
                    v[:,2]-=.018
                if fn==ornament.wing:v[:,2]-=.031
                v*=(SX,SY,SZ)
                v+=(0,Y0,Z0)
                print('Carving',name,sign,len(v),v.min(0).round(3),v.max(0).round(3),flush=True)
                parts.update({f'p{idx}_{sign}_{j}':a for j,a in enumerate((v,q,b,d))})
    finally:
        carve.Stone,ornament.Stone=old
    if cache:
        with CACHE.open('xb') as f:
            np.savez(f,**parts)
    return parts


def relief(name,arrays,mat):
    import bpy
    v,q,b,d=[np.ascontiguousarray(a) for a in arrays]
    if not np.isfinite(v).all() or not np.isfinite(d).all():raise ValueError(name)
    me=bpy.data.meshes.new(name)
    me.vertices.add(len(v));me.vertices.foreach_set('co',v.ravel())
    me.loops.add(q.size+b.size)
    me.loops.foreach_set('vertex_index',np.concatenate([q.ravel(),b]))
    me.polygons.add(len(q)+1)
    me.polygons.foreach_set('loop_start',np.arange(len(q)+1,dtype='i')*4)
    smooth=np.ones(len(q)+1,dtype=bool);smooth[-1]=False
    me.polygons.foreach_set('use_smooth',smooth)
    me.update(calc_edges=True)
    if me.validate(verbose=False,clean_customdata=False):raise RuntimeError(name)
    if len(me.vertices)-len(me.edges)+len(me.polygons)!=2:raise RuntimeError(name+' 拓扑')
    attr=me.attributes.new(name='Raking',type='FLOAT',domain='POINT')
    attr.data.foreach_set('value',d)
    me.materials.append(mat)
    ob=bpy.data.objects.new(name,me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def place(mat):
    from contextlib import nullcontext
    import bpy
    # 正式重建从空场景现算。仅开发试帧可重用本次石作。
    cache = bool(bpy.data.filepath) and Path(bpy.data.filepath).resolve()==OUT/'cast.blend'
    source = np.load(CACHE,allow_pickle=False) if cache else nullcontext(assemble(False))
    with source as data:
        for i,(name,fn,h) in enumerate(PIECES):
            for side in (-1,1):
                label=('东' if side>0 else '西')+' · '+name
                relief(label,[data[f'p{i}_{side}_{j}'] for j in range(4)],mat)


if __name__=='__main__':assemble()
