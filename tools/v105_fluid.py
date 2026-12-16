"""Insert the local FLIP solution into the V10.3 court; retain the hounds and towers."""
from pathlib import Path
import os
import bpy,numpy as np
from opening_v2 import material

def mesh(name,verts,faces,mat,smooth=True):
    m=bpy.data.meshes.new(name)
    m.vertices.add(len(verts))
    m.vertices.foreach_set('co',np.asarray(verts,'f').ravel())
    m.loops.add(faces.size)
    m.loops.foreach_set('vertex_index',np.asarray(faces,'i').ravel())
    m.polygons.add(len(faces))
    m.polygons.foreach_set('loop_start',np.arange(0,faces.size,3,dtype='i'))
    m.polygons.foreach_set('use_smooth',np.ones(len(faces),bool))
    m.materials.append(mat)
    m.update(calc_edges=True)
    obj=bpy.data.objects.new(name,m)
    bpy.context.scene.collection.objects.link(obj)
    return obj

def setup():
    # The old tower emitter also owns the central plume; keep spline indices stable.
    for sp in bpy.data.objects['Tower spray and stag plume'].data.splines:
        if abs(sp.points[0].co.x)<4:
            sp.points.foreach_set('radius',np.zeros(len(sp.points),'f'))
    water=material('Stag FLIP',(.71,.88,.91),.095)
    bs=water.node_tree.nodes['Principled BSDF']
    bs.inputs['Transmission Weight'].default_value=.91
    bs.inputs['IOR'].default_value=1.333
    foam=material('Stag foam',(.72,.81,.79),.37)
    spray=material('Stag spray',(.59,.77,.8),.17)
    offset=np.array([0,42.4,-8.62])
    controlled=os.getenv('YMY_V106')
    if controlled:
        from v106_water import jets,level
        from opening_v2 import curves
        mist=water
        if os.getenv('YMY_V107'):
            from v107_water import jets,drops,translucent
            mist=translucent()
        curves('High plume',mist,[(xyz+offset,r) for xyz,r in jets(53)])
        lines=bpy.data.objects['High plume'].data.splines
    soft=os.getenv('YMY_V108')
    if soft:
        import v108_water
        layers=v108_water.setup(mist)
    objects=[]
    def update(frame):
        for o in objects:
            m=o.data
            bpy.data.objects.remove(o,do_unlink=True)
            bpy.data.meshes.remove(m)
        objects.clear()
        cache=29+(frame-5)%72 if os.getenv('YMY_V129') else frame
        runoff=os.getenv('YMY_V1210')
        if runoff:cache=frame+8
        carved=os.getenv('YMY_V1211')
        geo=Path('out/v1211/geo' if carved else 'out/v1210/geo' if runoff else 'out/v105/geo')
        with np.load(geo/f'{cache:04}.npz') as g:
            v=g['v']
            tri=g['tri']
            if carved:
                from v1211_water import impacts
                impacts(v,frame)
            # Fade the outer wet surface under the surrounding animated pond.
            radius=np.hypot(v[:,0],v[:,1])
            q=np.clip((radius-1.65)/.51,0,1)
            if controlled:
                if not runoff:level(v)
                q=np.clip((radius-1.96)/.22,0,1)
                for line,(xyz,r) in zip(lines,jets(frame)):
                    line.points.foreach_set('co',np.c_[xyz+offset,np.ones(len(r))].astype('f').ravel())
                    line.points.foreach_set('radius',r.astype('f'))
            v[:,2]-=np.maximum(.32,v[:,2]-.21)*q*q*(3-2*q)
            tri=tri[(v[tri,2].max(1)>.235)&(radius[tri].min(1)<2.24)]
            objects.append(mesh('Stag water',(v+offset),tri,water,True))
            if os.getenv('YMY_V1212'):
                from v1212_detail import runoff as enhance
                enhance(objects[-1],v)
            groups=[('SPRAY',spray,.009),('FOAM',foam,.009)]
            if soft:
                for name,mat,data in zip(('Shutter','Haze'),layers,v108_water.exposure(frame)):
                    groups.append((name,mat,data))
            elif os.getenv('YMY_V107'):
                groups.append(('Breakup',mist,None))
            for key,mat,r in groups:
                from v106_water import beads
                if key in ('Shutter','Haze'):
                    p,scale=r
                    r=scale[:,None,:]
                elif key=='Breakup':
                    p,scale,_=drops(frame)
                    r=scale[:,None,:]
                else:
                    p=beads(g[key],key=='FOAM',controlled and not runoff)
                    if runoff:p=p[p[:,2]<(.46 if key=='FOAM' else 1.85)]
                if controlled and key=='FOAM':r=.006
                if not len(p):continue
                if key=='SPRAY' and (runoff or os.getenv('YMY_CONTACT')):
                    from v129_contact import droplets
                    r=droplets(p)
                    if carved:
                        # Approximate a short shutter with three optically lighter samples.
                        p=np.concatenate([p+[0,0,d] for d in (-.003,0,.003)])
                        r=np.tile(r,[3,1,1])*[.56,.56,.70]
                if carved and key=='FOAM':
                    r=.0038+.0014*np.sin(p@[21.,9.,34.])[:,None,None]
                unit=np.vstack([np.eye(3),-np.eye(3)])
                faces=np.array([(0,1,2),(1,3,2),(3,4,2),(4,0,2),(1,0,5),(3,1,5),(4,3,5),(0,4,5)])
                objects.append(mesh(key,(p[:,None,:]+offset+r*unit).reshape(-1,3),
                    (faces+6*np.arange(len(p))[:,None,None]).reshape(-1,3),mat,True))
    return update
