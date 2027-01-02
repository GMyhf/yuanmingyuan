"""Shot-ten-only geometry and bronze treatment. No saved source material is changed."""
from math import cos, sin, pi, tau, sqrt, atan2, exp
from random import Random
import bpy
import numpy as np
from mathutils.bvhtree import BVHTree
from .mesh import V, X, Y, Z, Mesh, az, rgb, clamp, smooth, collection
from .surface import node
from . import surface as S


def heads(s):
    return sorted((o for o in s.objects if o.name.startswith('V14 Garden.')
                   and int(o.name.split('.')[-1])%2 and not o.hide_render),key=lambda o:o.name)


def oxide(s):
    """Only work on copies of the twelve metal materials, downstream of V17.9."""
    for ob in heads(s):
        slot=ob.material_slots[0]
        mat=slot.material.copy()
        mat.name='夏庭 · 水雾包浆 '+ob.name[-3:]
        slot.link='OBJECT'
        slot.material=mat
        tree=mat.node_tree
        add=tree.links.new
        bs=next(n for n in tree.nodes if n.type=='BSDF_PRINCIPLED')
        x,y=bs.location
        origin=node(tree,'TexCoord',x-1247,y-1285)
        broad=node(tree,'TexNoise',x-902,y-1285,'铜色斑驳')
        add(origin.outputs['Object'],broad.inputs[0])
        broad.inputs['Scale'].default_value=11.7
        broad.inputs['Detail'].default_value=5.2
        broad.inputs['Roughness'].default_value=.76
        fine=node(tree,'TexNoise',x-902,y-1657,'水气与铸纹')
        add(origin.outputs['Object'],fine.inputs[0])
        fine.inputs['Scale'].default_value=118.
        fine.inputs['Detail'].default_value=3.6
        fine.inputs['Roughness'].default_value=.69
        mod=node(tree,'Math',x-664,y-1400)
        mod.operation='MULTIPLY_ADD'
        add(fine.outputs[0],mod.inputs[0])
        mod.inputs[1].default_value=.32
        add(broad.outputs[0],mod.inputs[2])
        ramp=node(tree,'ValToRGB',x-474,y-1320,'铜绿与磨痕')
        add(mod.outputs[0],ramp.inputs[0])
        ramp.color_ramp.elements[0].position=.613
        ramp.color_ramp.elements[1].position=.858
        ramp.color_ramp.elements[1].color=(.83,.83,.83,1.)
        ramp.color_ramp.interpolation='EASE'
        for j,(key,value) in enumerate([('Base Color',rgb('375747')*.72),
                                         ('Roughness',.66),('Metallic',.22)]):
            slot=bs.inputs[key]
            dest=node(tree,'MixRGB',x-127+j*203,y-1242-j*121,'包浆 · '+key)
            add(ramp.outputs[0],dest.inputs[0])
            if slot.is_linked:
                add(slot.links[0].from_socket,dest.inputs[1])
            else:
                old=slot.default_value
                dest.inputs[1].default_value=(old,old,old,1.) if isinstance(old,float) else old
            dest.inputs[2].default_value=(value,)*3+(1.,) if isinstance(value,float) else (*value,1.)
            add(dest.outputs[0],slot)
        bump=node(tree,'Bump',x+162,y-1841,'铸造微纹理')
        bump.inputs['Strength'].default_value=.29
        bump.inputs['Distance'].default_value=.00096
        add(fine.outputs[0],bump.inputs['Height'])
        if bs.inputs['Normal'].is_linked:
            add(bs.inputs['Normal'].links[0].from_socket,bump.inputs['Normal'])
        add(bump.outputs[0],bs.inputs['Normal'])
    print('COURT local bronze copies',len(heads(s)),flush=True)


def coords(ob):
    p=np.empty((len(ob.data.vertices),3),'f')
    ob.data.vertices.foreach_get('co',p.ravel())
    m=np.asarray(ob.matrix_world)
    return p@m[:3,:3].T+m[:3,3]


def roof_courses(s):
    """Follow the dominant fall of each visible glazed triangle on every hip.

    Each gold ridge or change of slope interrupts the run. The sampled metric
    arc length determines tile overlaps. The former front-only mesh is replaced
    in this in-memory scene. The source .blend remains untouched.
    """
    ob=s.objects.get('HY10 barrel tiles')
    if ob is None:
        return
    roof=s.objects['Garden.057']
    v=coords(roof)
    faces=[tuple(p.vertices) for p in roof.data.polygons]
    tree=BVHTree.FromPolygons(v,faces)
    tint=np.empty((len(v),4),'f')
    roof.data.color_attributes['Tint'].data.foreach_get('color',tint.ravel())
    glazed=(tint[:,1]>tint[:,0]*1.75)&(tint[:,2]>tint[:,0])&(v[:,0]<78.15)
    if glazed.sum()<1200:
        raise ValueError('未识别出第 10 镜青釉坡面，请复查新版屋顶')
    valid = np.array([all(glazed[i] for i in face) for face in faces],bool)
    near=tint.copy()
    near[glazed,:3]=(.042,.136,.154)
    roof.data=roof.data.copy()
    roof.data.color_attributes['Tint'].data.foreach_set('color',near.ravel())
    roof.data.update()
    paths=[]
    for axis in [0,1]:
        if axis==0:
            across=np.arange(-110,111)*.2395
            extent=(56.48,77.56)
        else:
            across=67+np.arange(-42,43)*.2395
            extent=(-26.55,26.6)
        for col in across:
            chain=[]
            last_sign=0.
            for z in np.arange(extent[0],extent[1],.050):
                x,y=(z,col) if not axis else (col,z)
                pt,n,j,_=tree.ray_cast(V((x,y,9.)),-Z,11.)
                ok=(j is not None and valid[j] and abs(n.z)>.15 and
                    abs(n[axis])>=abs(n[1-axis]) and abs(n[axis])>.043)
                if chain and (not ok or (pt-chain[-1]).length>.108 or
                              n[axis]*n.z*last_sign<-.001):
                    if len(chain)>6:
                        paths.append((axis,chain))
                    chain=[]
                if ok:
                    chain.append(pt)
                    last_sign=n[axis]*n.z
            if len(chain)>6:
                paths.append((axis,chain))
    mesh=Mesh()
    rng=Random(17910)
    count=[0,0]
    for axis,line in paths:
        if line[0].z>line[-1].z:
            line.reverse()
        pts=np.asarray([tuple(p) for p in line])
        dist=np.r_[0.,np.linalg.norm(np.diff(pts,axis=0),axis=1).cumsum()]
        r0,r1=.026,dist[-1]-.040
        if r1-r0<.193:
            continue
        count[axis]+=1
        def along(x):
            j=min(len(line)-2,max(0,int(dist.searchsorted(x)-1)))
            return line[j].lerp(line[j+1],float((x-dist[j])/(dist[j+1]-dist[j])))
        step=(r1-r0)/max(1,round((r1-r0)/.362))
        t0=rgb('30575f').lerp(rgb('427277'),rng.uniform(.05,.91))
        for i,a in enumerate(np.arange(r0,r1-.043,step)):
            # The leading lip covers the previous course, then tapers toward the ridge.
            rad=(.068 if i else .072)*rng.uniform(.96,1.02)
            color=t0*rng.uniform(.827,1.164)
            last=None
            samples=[(a,rad*1.03,.66),(a+.015,rad*1.096,1.03),(a+.037,rad*.997,.93),
                     (a+.126,rad*.976,1.),(a+step*.68,rad*.95,.978),(a+step+.006,rad*.92,.84)]
            start=len(mesh.v)
            for q,r,b in samples:
                at=along(q)
                tangent=(along(min(q+.11,dist[-1]))-along(max(q-.11,0))).normalized()
                side=Z.cross(tangent).normalized()
                up=tangent.cross(side)
                pos=at-up*.008
                off=len(mesh.v)
                for j in range(10):
                    theta=pi*j/9
                    p=pos+side*(cos(theta)*r)+up*(sin(theta)*r)
                    mesh.point(p,color*(b*(.85+.17*sin(theta))))
                if last is not None:
                    mesh.bridge(last,10,False)
                last=off
            if not i:
                mesh.faces.append(tuple(reversed(range(start,start+10))))
            if a+step>=r1-.03:
                mesh.faces.append(tuple(range(last,last+10)))
    if min(count)<25:
        raise ValueError(('屋面坡向识别异常',count))
    mat=S.layer('琉璃 · 筒瓦',rough=.387,noise=29.,bump=.0014,variance=.37,coat=.103)
    obj=mesh.finish(s.collection,'筒瓦 · 临时载体',mat)
    ob.data=obj.data
    ob.matrix_world.identity()
    ob['rows_x'],ob['rows_y']=count
    bpy.data.objects.remove(obj,do_unlink=True)
    print('COURT tiled runs',count,len(ob.data.polygons),flush=True)


def collars(s):
    """Soft stone neck fold fitted between the robe and the uneven casting.

    The trimmed lip follows a horizontal section of each head, not a scaled
    copy of one statue. Preserve the nozzle, eyelids, ears and body entirely.
    """
    from haiyan_blend import KIND
    signs=heads(s)
    if len(signs)!=12:
        raise ValueError('预期有十二尊 V14 兽首')
    record=[]
    for i,(head,kind) in enumerate(zip(signs,KIND)):
        robe=s.objects['V160 robe '+kind]
        co=coords(robe)
        bronze=coords(head)
        z=bronze[:,2].min()+.122
        base=co[(co[:,2]>z-.024)&(co[:,2]<z-.007),:2]
        b=bronze[np.abs(bronze[:,2]-z)<.008,:2]
        if min(len(base),len(b))<25:
            raise ValueError(('找不到领口截面',kind,len(base),len(b)))
        lo,hi=np.percentile(base,[3,97],axis=0)
        center=(lo+hi)*.5
        # The projected cheek or a prop may protrude. Fit only the central neck band.
        b=b[np.linalg.norm(b-center,axis=1)<.177]
        if len(b)<24:
            raise ValueError(('领口定位偏移',kind))
        cent=(np.min(b,axis=0)+np.max(b,axis=0))*.5
        a=np.arctan2(b[:,1]-cent[1],b[:,0]-cent[0])
        r=np.linalg.norm(b-cent,axis=1)
        ra=np.linalg.norm(base-center,axis=1)
        support=float(np.clip(np.percentile(ra,61),.106,.122))
        norm=np.percentile(r,53)
        if not .047<norm<.164:
            raise ValueError(('颈径异常',kind,norm))
        rim=Mesh()
        for j in range(81):
            ang=tau*(j%80)/80
            q=az(ang)
            # Smooth local radii across neighbouring directions and clamp outliers.
            delta=r[np.cos(a-ang)>.954]
            d=float(np.clip(np.median(delta),norm*.83,norm*1.16)) if len(delta) else norm
            outer=V((*center,z))+q*support
            inner=V((*cent,z))+q*d
            drop=.0054*cos(ang*2+.33*i)+.0019*cos(ang*5+i)
            ridge=.0019*sin(ang*3.-.8*i)
            # Returned edge with a shallow compressed fold. No floating trim.
            points=[(outer-q*.005,-.043,.84),(outer+q*.002,-.036,.93),
                    (outer+q*.0052,-.032,1.02),(outer+q*.003,-.027,.93),
                    (outer+q*.0019,-.022,.64),(outer+q*.0058,-.017,.89),
                    (outer+q*(.0068+ridge),-.004,.98),(outer+q*.003,.003,1.0),
                    (outer.lerp(inner,.45),.006,.91),(inner+q*.003,.004,.66),
                    (inner-q*.008,.003,.49),(inner-q*.009,-.036,.62)]
            o=len(rim.v)
            for k,(p,h,tint) in enumerate(points):
                rim.point(p+Z*(h+drop*(1.-abs(h)/.06)),rgb('ab9f8c')*tint)
            if j:
                rim.bridge(o-len(points),len(points),True,True)
        obj=rim.finish(s.collection,'V160 collar '+kind,
                   S.layer('折领 · 细石',rough=.698,noise=32,detail=6,bump=.0023,variance=.62))
        record.append(round(norm,4))
    print('COURT neck radii',record,flush=True)


def clear_outlet(s):
    """A coherent, clear core at each nozzle, gradually aerating downstream.

    The persistent attributes live on the *render* mesh. Its topology remains
    unchanged across both the original V172 update and the native node bake.
    """
    jet=s.objects.get('V172 torrent')
    if not jet:
        return
    n=len(jet.data.vertices)
    block=12*460*9
    if n%block:
        raise ValueError('水束的截面拓扑发生变化')
    t=np.tile(np.repeat(np.linspace(0.,1.,460),9),n//(460*9))
    foam=np.clip((t-.025)/.449,0.,1.)
    foam=foam*foam*(3.-2.*foam)
    weight=.989 * (1.-foam*.831)
    loose=weight*0.
    loose[block:]=np.clip((.23-t[block:])/.159,0.,1.)
    loose=loose*loose*(3.-2.*loose)
    mat=jet.data.materials[0].copy()
    mat.name='夏庭 · 喷口清流'
    jet.data.materials[0]=mat
    tree=mat.node_tree
    add=tree.links.new
    output=next(n for n in tree.nodes if n.type=='OUTPUT_MATERIAL')
    old=output.inputs['Surface'].links[0].from_socket
    x,y=output.location
    output.location.x+=741
    def attr(label,values,dx,dy):
        a=jet.data.attributes.new(label,'FLOAT','POINT')
        a.data.foreach_set('value',values.astype('f'))
        read=node(tree,'Attribute',x+dx,y+dy,label)
        read.attribute_name=a.name
        return read.outputs['Fac']
    wet=attr('hy_clear',weight,-184,648)
    free=attr('hy_fins',loose,138,751)
    clear=node(tree,'BsdfGlass',x-323,y+393,'初段未卷气')
    clear.inputs['Color'].default_value=(.949,.991,.989,1.)
    clear.inputs['IOR'].default_value=1.333
    clear.inputs['Roughness'].default_value=.037
    trans=node(tree,'BsdfTransparent',x-345,y+553)
    path=node(tree,'LightPath',x-543,y+982)
    shade=node(tree,'MixShader',x-73,y+266,'喷口透光')
    add(path.outputs['Is Shadow Ray'],shade.inputs[0])
    add(clear.outputs[0],shade.inputs[1])
    add(trans.outputs[0],shade.inputs[2])
    mix=node(tree,'MixShader',x+151,y+115,'逐渐掺气')
    add(wet,mix.inputs[0]); add(old,mix.inputs[1]); add(shade.outputs[0],mix.inputs[2])
    end=node(tree,'MixShader',x+474,y+184,'散丝离开主束后显形')
    add(free,end.inputs[0]); add(mix.outputs[0],end.inputs[1]); add(trans.outputs[0],end.inputs[2])
    add(end.outputs[0],output.inputs['Surface'])
    jet.data.update()
    s.cycles.transparent_max_bounces=max(22,s.cycles.transparent_max_bounces)
    print('COURT aeration mask',n//block,'layers',flush=True)
