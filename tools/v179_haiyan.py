"""第 10 镜水柱落点修正与原生工程导出。由 v180_courtyard.py 调用。"""
import numpy as np

import v179_shot10 as candidate


def nozzle_paths(scene):
    """沿用 V172 的拟合口径，在三维空间中取得十二对口部与原轨迹末端。"""
    q = candidate.vertex_array(scene.objects['V14 jets'].data).reshape(12, 420, 14, 3)
    line = q.mean(2)
    u = np.linspace(0, 1, line.shape[1])
    coeff = np.stack([np.polynomial.polynomial.polyfit(u, row, 2) for row in line])
    return np.stack((coeff[:, 0], coeff.sum(1)), 1)


def displacement(paths, xyz, stream, depth=0.):
    """按水平行程三次渐入，保留出口位置与方向、落点 XY。只修正竖直方向。"""
    from v140_haiyan import LEVEL
    h = paths[:, 1, 2] - LEVEL
    if not np.all(np.abs(h) < .65):
        raise ValueError('上游水面或出水口已变，请重新检查第 10 镜的水弧')
    if stream:
        n = len(xyz) // (12 * 460)
        t = np.linspace(0, 1, 460)[None]
        return (np.tile(h, n)[:, None] * t**3 + depth*t**9).ravel().astype('f')
    axis = paths[:, 1, :2] - paths[:, 0, :2]
    axis /= np.sum(axis ** 2, axis=1)[:, None]
    traj = xyz.reshape(12, -1, 3)[:, :, :2] - paths[:, None, 0, :2]
    t = np.clip((traj * axis[:, None]).sum(2), 0., 1.)
    return (h[:, None] * t**3 + depth*t**9).ravel().astype('f')


def landing(scene):
    """水柱和沿程飞滴真正落入池中。轻微散丝可跨过水面，池面碰溅继续用原模型。"""
    flow = scene.objects.get('V172 torrent')
    spray = scene.objects.get('V172 spray')
    if not (flow and spray):
        return
    paths = nozzle_paths(scene)
    scene['HY10_nozzles'] = paths.ravel().tolist()
    dz = None

    def at(t):
        # 此回调排在 V172.torrent 之后，每次都从 V172 新写入的目标帧出发。
        nonlocal dz
        depth = scene.get('HY10_depth', 0.)
        if dz is None:
            dz = displacement(paths, np.empty((len(flow.data.vertices)//9, 0)), True, depth)
            print('HY10 landing correction (m)', dz.reshape(-1, 460)[:12, -1].round(3), flush=True)
        a = candidate.vertex_array(flow.data).reshape(-1, 9, 3)
        a[:, :, 2] -= dz[:, None]
        flow.data.vertices.foreach_set('co', a.ravel())
        flow.data.update()
        b = candidate.vertex_array(spray.data).reshape(-1, 12, 3)
        b[:, :, 2] -= displacement(paths, b.mean(1), False, depth)[:, None]
        spray.data.vertices.foreach_set('co', b.ravel())
        spray.data.update()
    return at


def depth(scene):
    """主流末端沉入水面 7.5 厘米。沿程九次渐入，只影响入水段。"""
    if 'HY10_nozzles' in scene:
        scene['HY10_depth'] = .075


def node(tree, kind, x, y, label=''):
    n = tree.nodes.new('ShaderNode' + kind)
    n.location = (x, y)
    n.label = label
    return n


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
    mat.name='HY10 喷口清流'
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
