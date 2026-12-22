"""按原点前后错开犬群，并验证铜像与承石的实际接触。"""
import bpy
import json
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

# 径向、纵向和高度相对原始摆位的改变量，单位为米。
PLACEMENT=np.array([[-.52,.27,.03],[-.62,.53,.013],[.167,.18,.064],
                    [-.266,.155,.016],[.985,1.30,.09]])


def part(prefix,j):
    return bpy.data.objects[prefix+(f'.{j:03d}' if j else '')]


def spread(s):
    streams=np.asarray(json.loads(s['outlets']))
    heads=json.loads(s['heads'])
    assert len(heads)==11
    shifts=np.tile(PLACEMENT,(2,1))
    shifts[:,0]*=np.sign(streams[:,0])
    # 眼鼻、耳廓、颊部与喷口随犬首作刚体平移。
    count=[0]*10
    for ob in s.objects:
        if not ob.name.startswith('Chased relief'):continue
        p=ob.matrix_world@Vector(np.mean(ob.bound_box[:],axis=0))
        if abs(p.x)<1.1:continue
        distances=np.linalg.norm(streams-np.asarray(p),axis=1)
        ix=int(distances.argmin())
        if distances[ix]>.995:raise ValueError(ob.name)
        ob.location+=Vector(shifts[ix])
        count[ix]+=1
    if count!=[7]*10:raise ValueError('附件数 '+repr(count))
    for j,delta in enumerate(shifts):
        part('Hound',j).location+=Vector(delta)
        part('Chased bronze',j+1).location+=Vector(delta)
        part('Weathered outcrop',(j+1)*8).location+=Vector(delta)
        heads[j+1][1]=(np.array(heads[j+1][1])+delta).tolist()
    s['heads']=json.dumps(heads)
    s['outlets']=json.dumps((streams+shifts).tolist())
    s['dog_offsets']=json.dumps(shifts.tolist())
    bpy.context.view_layer.update()


def points(ob):
    v=np.empty((len(ob.data.vertices),3),'f')
    ob.data.vertices.foreach_get('co',v.ravel())
    return v


def bear(s):
    # 鹿座原先的后缘短于两只后蹄。沿体轴延展，承重面保持在蹄底。
    base=part('Weathered outcrop',0)
    v=points(base)
    v[:,0]=v[:,0]*1.067-.066-.166*v[:,1]
    v[:,1]=v[:,1]*1.485+.277
    z=v[:,2]
    top=np.clip((z-.208)/.224,0,1)
    z+=top*(.521-z)
    # 起伏和层理集中在离开落蹄点的石面。
    p=points(part('Stag',0))
    p=p[p[:,2]<p[:,2].min()+.045]-np.asarray(base.location)
    far=np.ones(len(v))
    for xy in np.unique(np.round(p[:,:2],2),axis=0):
        far=np.minimum(far,np.linalg.norm(v[:,:2]-xy,axis=1))
    mask=np.clip((far-.07)/.392,0,1)
    z+=mask*(.06*np.sin(7*v[:,0]+3.7*v[:,1])*np.cos(5.9*v[:,1])+.016*np.sin(18*v[:,1])-.074)
    base.data.vertices.foreach_set('co',v.ravel())
    base.data.update()
    bpy.context.view_layer.update()
    s['contact_metres']=json.dumps(contacts(s))


def contacts(s):
    result={}
    # 检查各雕像最低的承力点。鹿有三只承重蹄，跃犬由原作云托或后足支撑。
    for i,animal in enumerate([s.objects['Stag']]+[part('Hound',j) for j in range(10)]):
        p=points(animal)
        p+=np.array(animal.location)
        rock=part('Weathered outcrop',8*i)
        tree=BVHTree.FromObject(rock,bpy.context.evaluated_depsgraph_get())
        feet=p[p[:,2]<p[:,2].min()+.007]
        out=[]
        while len(feet):
            f=feet[np.argmin(feet[:,2])]
            h=tree.ray_cast(Vector(f)-rock.location+Vector((0.,0.,1.)),Vector((0,0,-1)))
            if h[0] is None or not (-.024<h[3]-1<.004):
                raise ValueError((animal.name,f,h[3]))
            out.append(round(h[3]-1.,6))
            feet=feet[np.linalg.norm(feet[:,:2]-f[:2],axis=1)>.245]
        if (not i and len(out)!=3) or not out:raise ValueError(animal.name)
        result[animal.name]=out
    print('Contact distances',result,flush=True)
    return result
