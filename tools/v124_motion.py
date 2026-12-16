"""Frame-addressable water and camera: workers receive nonconsecutive frames."""
import numpy as np
import bpy
from mathutils import Vector
from v106_water import smooth
from v105_fluid import mesh
from opening_v3 import mouths

def setup_motion(scene,cam,sun):
    import v121_light,v122_detail,v123_water
    v121_light.direct(scene,cam,sun,180)
    v122_detail.finish(scene,cam,180,static=False)
    v123_water.finish(scene,cam,180,static=False)
    bpy.data.lights['Spray rim'].energy=1120
    import os
    revised=os.getenv('YMY_V125')
    if revised:
        import v125_finish_surface as surface
        surface.surfaces()
        if os.getenv('YMY_V126'):
            from v126_assets import court
            court()
            if os.getenv('YMY_V127'):
                import v127_court
                v127_court.finish()
    refined=os.getenv('YMY_V128')
    if refined:
        import v128_fountain as fountain
        fountain.rockwork()
    revision=os.getenv('YMY_V129')
    if revision:
        import v129_surface
        v129_surface.clear(scene)
    if os.getenv('YMY_CONTACT'):
        import v129_contact
        v129_contact.finish(scene)
    runoff=os.getenv('YMY_V1210')
    if runoff:
        if os.getenv("YMY_V1211"):import v1211_water as v1210_water
        else:import v1210_water
        v1210_water.setup(scene)
        if os.getenv("YMY_V1212"):
            import v1212_detail
            v1212_detail.setup()
    if os.getenv("YMY_V1214"):
        import v1214_cast
        v1214_cast.bronze()
    scene.render.fps=24
    lines=list(bpy.data.objects['Broken streams'].data.splines)[:30]
    anchors=[np.array([tuple(k.co)[:3] for k in line.points]) for line in lines]
    assert len(mouths)==10
    hound_update=None
    if os.getenv("YMY_V1218"):
        from v1218_water import setup
        hound_update=setup(anchors,mouths)
    elif os.getenv("YMY_V1217"):
        from v1217_water import setup
        hound_update=setup(anchors,mouths)
    elif os.getenv("YMY_V1216"):
        from v1216_hounds import setup
        hound_update=setup(anchors,mouths)
    elif os.getenv("YMY_V1215"):
        from v1215_face import throat
        throat(mouths)
    high=list(bpy.data.objects['High plume'].data.splines)
    unit=np.vstack([np.eye(3),-np.eye(3)])
    tri=np.array([(0,1,2),(1,3,2),(3,4,2),(4,0,2),(1,0,5),(3,1,5),(4,3,5),(0,4,5)])
    drops=None
    def animate(f):
        nonlocal drops
        rng=np.random.default_rng(124)
        sec=(f-300)/24
        t=(f-300)/95
        u=t*t*(3-2*t)
        cam.location=(-8.5+3.3*u,22+10*u,-3.5-1.3*u)
        target=Vector((.5-.5*u,43-1.4*u,-4.1-.82*u))
        cam.rotation_euler=(target-cam.location).to_track_quat('-Z','Y').to_euler()
        cam.data.lens=33
        if os.getenv("YMY_V1217"):
            from v1215_face import portrait
            portrait(cam,345)
        elif os.getenv("YMY_V1215") and f in (344,345):
            import v1215_face
            v1215_face.portrait(cam,f)
        elif os.getenv("YMY_V1214") and f==346:v1214_cast.portrait(cam)
        elif runoff:v1210_water.camera(cam,f)
        elif revision:v129_surface.camera(cam,f)
        groups=[]
        for i,line in enumerate(lines+high):
            plume=i>=30
            if hound_update and not plume:
                line.points.foreach_set("radius",np.zeros(len(line.points),"f"))
                continue
            x=np.linspace(0,1,len(line.points))
            if plume:
                # FLIP updater restores fresh plume curves before each invocation.
                p=np.array([tuple(k.co)[:3] for k in line.points])
                r=np.array([k.radius for k in line.points])
                span=.42
                travel=1.02
            else:
                p=anchors[i].copy()
                assert np.linalg.norm(p[0]-mouths[i//3])<.0001
                p+=smooth((x-.24)/.76)[:,None]*(.085*(i%3-1))*[.18,.93,.32]
                r=(.025 if i%3==0 else .007*smooth((x-.12)/.32))*(1-.46*x)
                span=1
                travel=np.sqrt(8*(.38+.095*abs(p[0,0]))/9.81)
            w=smooth((x/span-.12)/.58)
            wave=x/span-sec/travel
            noise=np.sin(32*wave+i)+.47*np.sin(63*wave-i)+.28*np.sin(91*wave+2*i)
            p[:,0]+=.018*w*np.sin(29*wave+i)
            p[:,1]+=.026*w*np.sin(39*wave-i)
            r*=np.clip(1+.23*w*noise,.3,1.6)*(1-w*smooth((noise+.58)/1.06))
            if revised:surface.turbulence(p,r,w,wave,i,sec,plume)
            if refined:fountain.breakup(p,r,w,wave,i,plume)
            line.points.foreach_set('co',np.c_[p,np.ones(len(x))].astype('f').ravel())
            line.points.foreach_set('radius',r.astype('f'))
            n=650 if plume else 310
            phase=(rng.random(n)+sec/travel)%1
            progress=phase*span*(len(x)-1)
            k=progress.astype(int)
            q=(progress-k)[:,None]
            v=p[k+1]-p[k]
            pos=p[k]+q*v
            v/=np.maximum(np.linalg.norm(v,axis=1)[:,None],1e-7)
            pos+=rng.normal(size=pos.shape)*(.003+(.058 if plume else .034)*phase[:,None]**2)
            radius=(.002+.011*rng.random(n)**2)*smooth((phase-.12)/.18)*smooth((1-phase)/.08)
            if revised:
                radius*=.80+.13*np.sin(17*phase-3*sec+i)
            if os.getenv("YMY_V1211"):radius*=.68
            groups.append(pos[:,None,:]+radius[:,None,None]*(unit+1.55*(v@unit.T)[:,:,None]*v[:,None,:]))
            if not plume and i%3==0:
                if refined:groups.append(fountain.splash(p[-1],sec,i,unit))
                age=(rng.random((255,1))*.84+sec)%.84
                vel=rng.normal(0,[.86,.96,1],(255,3))+[0,0,1.15]
                hit=p[-1]+age*vel-age**2*[0,0,4.905]
                size=(.003+.01*rng.random(255)**2)*smooth((hit[:,2]+8.23)/.12)*np.sin(np.pi*age[:,0]/.84)**.45
                groups.append(hit[:,None,:]+size[:,None,None]*unit*[1,1,1.45])
        if hound_update:hound_update(f)
        xyz=np.vstack(groups).reshape(-1,3).astype('f')
        assert np.isfinite(xyz).all()
        if drops is None:
            faces=(tri+6*np.arange(len(xyz)//6)[:,None,None]).reshape(-1,3)
            drops=mesh('Travelling spray',xyz,faces,bpy.data.materials['Sunlit spray']).data
        else:
            drops.vertices.foreach_set('co',xyz.ravel())
            drops.update()
        print('V124',f,'cache',f-295,'beads',len(xyz)//6,flush=True)
    return animate
