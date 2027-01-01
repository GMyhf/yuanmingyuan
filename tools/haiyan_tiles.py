"""Use the original roof glaze and Tint without recolouring Garden.057."""
from math import cos, sin, pi
from random import Random

import bpy
import numpy as np
from mathutils import Vector as V
from mathutils.bvhtree import BVHTree

Z = V((0, 0, 1))


def source_tint(ob):
    data = ob.data.color_attributes['Tint']
    if data.domain != 'POINT':
        raise ValueError('需要逐顶点 Tint')
    colors = np.empty((len(data.data), 4), 'f')
    data.data.foreach_get('color', colors.ravel())
    return colors


def apply_tint(ob, color):
    layer = ob.data.color_attributes.new(name='Tint', type='FLOAT_COLOR', domain='POINT')
    rgba = np.broadcast_to(color, (len(ob.data.vertices), 4))
    layer.data.foreach_set('color', np.ascontiguousarray(rgba, dtype='f').ravel())
    ob.color = color
    ob.data.update()


def coords(ob):
    p=np.empty((len(ob.data.vertices),3),'f')
    ob.data.vertices.foreach_get('co',p.ravel())
    m=np.asarray(ob.matrix_world)
    return p@m[:3,:3].T+m[:3,3]


def roof_courses(s):
    """Follow the dominant fall of each visible glazed triangle on every hip.

    Each ridge or change of slope interrupts the run.
    """
    roof=s.objects['Garden.057']
    v=coords(roof)
    faces=[tuple(p.vertices) for p in roof.data.polygons]
    tree=BVHTree.FromPolygons(v,faces)
    tint=source_tint(roof)
    glazed=(tint[:,1]>tint[:,0]*1.75)&(tint[:,2]>tint[:,0])&(v[:,0]<78.15)
    if glazed.sum()<1200:
        raise ValueError('未识别出第 10 镜青釉坡面，请复查新版屋顶')
    valid = np.array([all(glazed[i] for i in face) for face in faces],bool)
    green=np.median(tint[glazed], axis=0)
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
    vertices, faces = [], []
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
        for i,a in enumerate(np.arange(r0,r1-.043,step)):
            # The leading lip covers the previous course, then tapers toward the ridge.
            rad=(.068 if i else .072)*rng.uniform(.96,1.02)
            last=None
            samples=[(a,rad*1.03),(a+.015,rad*1.096),(a+.037,rad*.997),
                     (a+.126,rad*.976),(a+step*.68,rad*.95),(a+step+.006,rad*.92)]
            start=len(vertices)
            for q,r in samples:
                at=along(q)
                tangent=(along(min(q+.11,dist[-1]))-along(max(q-.11,0))).normalized()
                side=Z.cross(tangent).normalized()
                up=tangent.cross(side)
                pos=at-up*.008
                off=len(vertices)
                for j in range(10):
                    theta=pi*j/9
                    p=pos+side*(cos(theta)*r)+up*(sin(theta)*r)
                    vertices.append(tuple(p))
                if last is not None:
                    faces.extend((k, k+1, k+11, k+10) for k in range(last, last+9))
                last=off
            if not i:
                faces.append(tuple(reversed(range(start,start+10))))
            if a+step>=r1-.03:
                faces.append(tuple(range(last,last+10)))
    if min(count)<25:
        raise ValueError(('屋面坡向识别异常',count))
    mesh = bpy.data.meshes.new('HY10 barrel tiles')
    mesh.from_pydata(vertices, [], faces, shade_flat=False)
    mesh.materials.append(roof.data.materials[0])
    ob = bpy.data.objects.new(mesh.name, mesh)
    s.collection.objects.link(ob)
    apply_tint(ob, green)
    ob['rows_x'], ob['rows_y'] = count
    print('Green tile runs', count, 'Tint', green, flush=True)
