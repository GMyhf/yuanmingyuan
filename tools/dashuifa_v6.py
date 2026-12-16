"""Reference-inspired study, not a measured reconstruction. YMY_V6=1, shot 9."""
import bpy
import numpy as np
import math
import os
import sys
from pathlib import Path
from mathutils import Vector
from opening_v2 import curves,material
from opening import surface
import opening_v3 as old


def mesh(name,pts,faces,mat,smooth=False):
    m=bpy.data.meshes.new(name)
    m.from_pydata(pts,[],faces)
    m.materials.append(mat)
    if smooth: m.polygons.foreach_set('use_smooth',np.ones(len(faces),dtype=bool))
    obj=bpy.data.objects.new(name,m)
    bpy.context.collection.objects.link(obj)
    return obj


def block(x,y,z,w,d,h,mat,angle=0):
    v=np.array([[a*w/2,b*d/2,c*h/2] for c in (-1,1) for a,b in ((-1,-1),(1,-1),(1,1),(-1,1))])
    o=mesh('Ashlar',v.tolist(),[(3,2,1,0),(4,5,6,7)]+[(i,(i+1)%4,(i+1)%4+4,i+4) for i in range(4)],mat)
    o.location=x,y,z
    o.rotation_euler.y=angle
    b=o.modifiers.new('Eased edges','BEVEL')
    b.width=min(.038,min(w,d,h)*.18)
    b.segments=2
    return o


def lathe(x,y,profile,mat,n=32):
    v=[(x+r*math.cos(a),y+r*math.sin(a),z) for z,r in profile for a in np.arange(n)*math.tau/n]
    faces=[(j*n+i,j*n+(i+1)%n,(j+1)*n+(i+1)%n,(j+1)*n+i) for j in range(len(profile)-1) for i in range(n)]
    mesh('Turned stone',v,faces,mat,True)


def architecture():
    stone=material('Relief ivory',(.59,.51,.401))
    light=material('Relief pale',(.74,.66,.54))
    dark=material('Relief shadow',(.27,.23,.18))
    slate=material('Roof',(.092,.093,.08))
    paths=[]
    def line(x,y,z,r):
        pts=np.stack(np.broadcast_arrays(x,y,z),axis=1)
        paths.append((pts,np.broadcast_to(r,len(pts))))
    t=np.linspace(0,1,64)
    a=np.linspace(0,math.tau,65)
    if os.getenv('YMY_V91'):
        from v91_detail import rosettes
        rosettes(line)
    # Recessed cascade and flared jambs with a rolled archivolt.
    block(0,57.4,-2.7,7,1,11,dark)
    for i in range(7):
        z=-7.18+i*.85
        block(0,55.82+.3*i,z-.51,4.72,3.1,1,stone)
        block(0,55.77+.3*i,z,4.81,3.1,.12,light)
    for s in (-1,1):
        block(s*2.95,55.3,-2.96,1.18,3.2,10.8,stone)
        block(s*4.65,55.7,-4.43,2.38,2.1,7.2,stone)
        for k in range(5):
            x=2.25+.19*k
            line(s*(x+.87*(1-t)**8),53.42,-7.7+7.8*t,[.12,.05,.14,.055,.12][k])
            line(s*(x-(x-1.36-.11*k)*np.sin(t*np.pi/2)),53.42,.1+1.55*t,.1)
            line(s*(1.36+.11*k)*np.cos(t*np.pi/2),53.42,1.65+(.48+.17*k)*np.sin(t*np.pi/2),.105)
        # Carved swept wings, stepped cornices and pavilion finials.
        x=s*5.66
        block(x,53.8,-2.98,1.67,2.2,10.6,stone)
        for dx in (-.64,-.46,.46,.64):
            line(x+dx,52.62,[-5.87,1.23],.067)
        for z,w,h in [(-6.6,2.54,.64),(-6.17,2.24,.22),(-5.92,2,.22),(1.25,1.95,.18),(1.49,2.21,.31),(1.76,2.43,.2),(2.42,1.66,1.23),(3.1,2.06,.16)]:
            block(x,53.8,z,w,w,h,light if h<.35 else stone)
        for i in range(6):
            block(x,53.8,3.24+i*.087,2.24-i*.29,2.24-i*.29,.13,slate)
        lathe(x,53.8,[(3.69,.21),(3.82,.13),(3.94,.17),(4.16,0)],light)
        for z,r in [(2.43,.37),(-1,.24),(-3.2,.24),(-5.3,.24)]:
            line(x+r*np.sin(a),52.63 if z<0 else 52.95,z+r*np.cos(a),.045)
        for k in range(4):
            xx=6.44+6.24*t
            zz=-2.56-4.42*(3*t*t-2*t**3)-k*.21
            line(s*xx,53.4,zz,.14 if k%2==0 else .078)
        for u in np.linspace(0,1,49):
            z=-2.59-4.42*(3*u*u-2*u**3)
            block(s*(6.44+6.24*u),54.26,(z-8.65)/2,.14,1.55,z+8.65,stone)
        for cx,cz,r in [(6.94,-3.37,.78),(3.86,-5.85,.74),(2.85,1.53,.85),(11.96,-6.3,.53)]:
            theta=3.45*np.pi*t
            line(s*(cx+r*t*np.cos(theta)),53.19,cz+r*t*np.sin(theta),.04+.09*t)
        for k in range(18):
            u=(k+.5)/18
            line(s*(6.68+5.63*u+.16*np.sin(t*np.pi)),53.29,-3.4-4*(3*u*u-2*u**3)-.79*t,.022+.092*np.sin(np.pi*t))
        block(s*15,59.2,-6.52,19,4.2,5.64,stone)
        for j in range(20):
            z=-8.39+j*.46
            end=min(24,6.9+(1-z)/.28)
            if end>7:
                line(s*np.array([6.91,end]),56.96,z,.013)
        for j in range(3):
            line(s*np.array([6.85,24]),56.82,np.array([.78,-4.02])-.19*j,.073)
        for k in range(3):
            block(s*14.8,59,-5.15+k*1.73,18,4,1.7,stone,s*.28)
        for j in range(27):
            xx=6.8+j*.65
            z=1.1-(xx-6.8)*.28
            lathe(s*xx,56.7,[(z,.21),(z+.18,.12),(z+.4,.175),(z+.78,.085),(z+.92,.18)],light,12)
        for h in (0,.98):
            line(s*np.array([6.6,24]),56.7,np.array([1.16,-3.71])+h,.15)
        for xx,z in [(8.25,-2.96),(12.65,-6.91),(4.07,-4.76)]:
            lathe(s*xx,53.5,[(z,.52),(z+.22,.32),(z+.65,.23),(z+1.24,.54),(z+1.41,.39)],light)
            for i in range(4):
                h=z+1.4+i*.55
                lathe(s*xx,53.5,[(h,.15),(h+.08,.46-i*.045),(h+.58,.055)],slate)
    block(0,54.98,2.42,6.33,2.8,1.47,stone)
    for j in range(3):
        line(3.15*np.cos(a),53.43,2.44+(.83+.16*j)*np.sin(a),.075)
    for j in range(6):
        line((.43-.04*j)*np.sin(a),53.03,2.64-j*.12+.155*np.cos(a),.059)
    for j in range(13):
        angle=(j-6)*.195
        line(1.21*t*np.sin(angle),56.53-.22*np.sin(np.pi*t),-1.1+1.92*t*np.cos(angle),.026+.065*t)
    for s in (-1,1):
        block(s*4.3,59.7,-1,2.88,2.4,5.56,stone)
        for z in (1.38,1.84,2.03):
            block(s*4.3,59.6,z,3.12,2.8,.18,light)
        for j in range(5):
            block(s*4.3,59.6,2.19+.12*j,3.25-.36*j,3.28-.32*j,.15,slate)
    for s in (-1,1):
        for r in (.17,.27):
            line(s*5.66+r*np.cos(a),52.58,2.43+r*np.sin(a),.028)
        for h in np.arange(-5.48,1.08,.56):
            for sign in (-1,1):
                line(s*5.66+sign*.29*np.sin(np.pi*t),52.59,h+.49*t,.028)

    for phi in np.linspace(-1.16,1.16,19):
        line(1.52*t*np.sin(phi),53.13-.32*np.sin(t*2.62),2.44+t*(1.19+.79*np.cos(phi)),.036+.107*t)
    for z in (-7.88,-7.55,-7.28):
        block(0,54,z,27,2.6,.31,stone)
    curves('Acanthus and mouldings',light,paths)
    block(0,48,-8.92,100,80,.45,stone)
    water=material('Basin',(.029,.095,.093),.12)
    water.node_tree.nodes.get('Principled BSDF').inputs['Metallic'].default_value=.41
    surface(water,True)
    ring=[(15*np.sin(t),47-13*np.cos(t),-8.26) for t in np.linspace(0,math.tau,192,endpoint=False)]
    if os.getenv('YMY_V102'):
        from v102_detail import basin
        basin(water)
    else:mesh('Pool',ring,[tuple(range(192))],water)
    for x in (-8.25,8.25):
        block(x,54.1,-5.69,1.03,1.65,5.65,stone)
    if os.getenv('YMY_V102'):return
    for u in np.linspace(-1.4,1.4,46):
        o=block(15*np.sin(u),47-13*np.cos(u),-8.24,.945,.83,1.09,stone)
        o.rotation_euler.z=u


def statues(manifest,unpack,origin):
    rng=np.random.default_rng(939)
    metal=material('Bronze patinated',(.123,.091,.058),.34)
    rock=material('Relief wet rock',(.086,.079,.065),.43)
    for spec,idx,inst,name,_ in manifest['meshes']:
        if name!='fountainAnimal': continue
        for row in unpack(inst,19):
            m=row[:16].reshape(4,4)
            local=unpack(spec,6)[:,:3]
            v=local@m[:3,:3]+m[3,:3]-origin
            v=v[:,[0,2,1]]*[1,-1,1]
            x,y,_=(v.min(0)+v.max(0))/2
            deer=abs(x)<1
            base=[x,y,v[:,2].min()]
            if not deer:
                # animalSdf('hound', pose).spout, matched by unscaled pose height.
                poses=np.array([[0,.7681765,.5987642],[0,.8458467,.5869396],[0,1.1027932,.3944103]])
                pose=np.argmin(abs(local[:,1].max()-np.array([.806,.886,1.138])))
                mouth=poses[pose]@m[:3,:3]+m[3,:3]-origin
                v=np.vstack((v,mouth[[0,2,1]]*[1,-1,1]))
            if os.getenv('YMY_V103'):
                from v103_detail import sculpt,features,rocks
                if deer:pose=0
                def world(q):
                    xyz=q@m[:3,:3]+m[3,:3]-origin
                    return xyz[:,[0,2,1]]*[1,-1,1]
                if os.getenv('YMY_V11'):
                    from v11_assets import master
                    local,faces=master('deer' if deer else f'hound{pose}')
                    form=sculpt(local,deer,pose)
                    if os.getenv('YMY_V122'):
                        import v122_detail
                        form=v122_detail.sculpt(form,deer,pose)
                    if os.getenv('YMY_V126'):
                        from v126_assets import musculature
                        form=musculature(form,deer,pose)
                    if os.getenv("YMY_V1214"):
                        from v1214_cast import shape
                        form=shape(form,deer,pose,x)
                    if os.getenv('YMY_V1215'):
                        import v1215_face
                        form,faces=v1215_face.shape(form,faces,deer,pose)
                    if os.getenv("YMY_V1216") and not deer:
                        from v1216_hounds import shape as hound_shape
                        form=hound_shape(form,pose)
                    body=world(form)
                    v=body if deer else np.vstack((body,v[-1]))
                else:
                    v[:len(local)]=world(sculpt(local,deer,pose))
            v-=base
            angle=-.32 if deer else .16*np.sin(x*3)
            c,s=np.cos(angle),np.sin(angle)
            v[:,:2]=v[:,:2]@np.array([[c,s],[-s,c]])
            top=-7.61 if deer else -7.73+.14*np.sin(x*2)
            x=0 if deer else x*.94
            y=41.5 if deer else y
            v*=1.64 if deer else 1.57+.14*np.cos(x)
            v+=[x,y,top]
            if not deer:
                old.mouths.append(v[-1].copy())
                v=v[:-1]
            if os.getenv('YMY_V11'):
                from v105_fluid import mesh as fast_mesh
                fast_mesh('Stag' if deer else 'Hound',v,faces,metal)
            else:
                mesh('Stag' if deer else 'Hound',v.tolist(),unpack(idx,3,'i4').tolist(),metal,True)
            if os.getenv('YMY_V103'):
                def transform(q):
                    p=world(q)-base
                    p[:,:2]=p[:,:2]@np.array([[c,s],[-s,c]])
                    return p*(1.64 if deer else 1.57+.14*np.cos(x))+[x,y,top]
                if os.getenv('YMY_V1215'):
                    v1215_face.details(deer,pose,transform,metal)
                else:features(deer,pose,transform,metal)
                if deer and os.getenv('YMY_V122') and not os.getenv('YMY_V1215'):
                    v122_detail.crown(transform,metal)
                    if os.getenv('YMY_V123'):
                        from v123_water import tines
                        tines(transform,metal)
                rocks(x,y,top,deer,rng,rock)
                continue
            for j in range(5):
                bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2,location=(x+rng.uniform(-.85,.85),y+rng.uniform(-.48,.48),top-.46))
                o=bpy.context.object
                for p in o.data.vertices:
                    p.co*=rng.uniform(.86,1.13)
                o.scale=(rng.uniform(.55,1.01),.62,.59)
                for face in o.data.polygons:
                    face.use_smooth=True
                o.data.materials.append(rock)
            block(x,y,top-.12,1.28 if deer else 1.67,1.82 if deer else .78,.24,rock)
    assert len(old.mouths)==10


def render(scene,camera,sun,manifest,unpack,origin,frames):
    from dashuifa_detail import enrich,mist
    architecture()
    if os.getenv('YMY_V10'):
        from v10_history import crest
        crest()
    enrich(block,lathe,mesh)
    statues(manifest,unpack,origin)
    old.finish(scene)
    for mat in bpy.data.materials:
        if mat.name.startswith('Relief wet'):
            mat.node_tree.nodes.get('Principled BSDF').inputs['Metallic'].default_value=.32
    update=old.fountain(study=True)
    if os.getenv('YMY_V101'):
        from v101_court import court
        from opening_v2 import grove
        court()
        grove(False)
        import bpy as blender
        for o in list(blender.context.scene.objects):
            if o.name.startswith(('Grove','Canopy')):
                for side in (-1,1):
                    copy=o.copy()
                    copy.location=(side*151,38,0)
                    copy.rotation_euler.z=side*math.pi/2
                    blender.context.collection.objects.link(copy)
    if os.getenv('YMY_V102'):
        from v102_detail import details
        spray_update=details(scene)
    droplets=(lambda f: None) if os.getenv('YMY_V105') else mist(mesh)
    sky=scene.world.node_tree
    env=sky.nodes.new('ShaderNodeTexEnvironment')
    env.image=bpy.data.images.load(str(Path('out/sky.hdr').absolute()))
    bg=sky.nodes.get('Background')
    sky.links.new(env.outputs[0],bg.inputs[0])
    bg.inputs[1].default_value=.69
    sun.rotation_euler=(1.04,-.78,-.14)
    sun.data.energy=4.65
    sun.data.angle=.049
    sun.data.color=(1,.88,.73)
    scene.view_settings.exposure=-.16
    scene.cycles.max_bounces=6
    scene.render.image_settings.color_mode='RGB'
    scene.render.use_persistent_data=True
    folder=Path("out/v7-film" if os.getenv("YMY_V7_FILM")=="1" else "out/v7-fixes" if os.getenv("YMY_FIXES") else 'out/v6-film' if os.getenv('YMY_V6_FILM')=='1' else 'out/v6-r2-final')/str(scene.render.resolution_x)/'9'
    if os.getenv("YMY_V8"):
        from look_v8 import refine
        refine(scene,9,sun)
        folder=Path(os.getenv("YMY_V83","out/v8"))/str(scene.render.resolution_x)/"9"
    if os.getenv('YMY_V9'):
        from look_v9 import refine as v9
        v9(scene,9,sun)
    if os.getenv('YMY_V103'):
        from v103_detail import wet,waves
        wet()
        ripple=waves()
    if os.getenv('YMY_V105'):
        from v105_fluid import setup
        flip=setup()
    if os.getenv('YMY_V109'):
        from v109_detail import refine as v109
        v109(scene,sun)
    if os.getenv('YMY_V11'):
        from v11_assets import stone,plants
        stone()
        if not os.getenv('YMY_V111'):plants()
    folder.mkdir(exist_ok=True,parents=True)
    moving=os.getenv('YMY_V124')
    if moving:
        from v124_motion import setup_motion
        animate=setup_motion(scene,camera,sun)
    for arg in (sys.stdin if frames == ['--queue'] else frames):
        f=int(arg)
        output_frame=f
        if os.getenv('YMY_V122') and not moving:f=180
        scene.frame_set(f)
        update(f)
        droplets(f)
        if os.getenv('YMY_V103'):ripple(f)
        if os.getenv('YMY_V102'):spray_update(f)
        if os.getenv('YMY_V105'):
            flip(f-295 if moving else f-247 if os.getenv('YMY_V102_MOTION') else {108:56,180:76,264:96}[f])
        camera.location=(0,13.7+(f-240)*.034,-5.75)
        camera.rotation_euler=(Vector((0,51,-2.87))-camera.location).to_track_quat('-Z','Y').to_euler()
        camera.data.angle=math.radians(55)
        if os.getenv('YMY_V102_MOTION'):
            u=(f-300)/47
            camera.location=(-3+5*u,10+5*u,2.5-3.3*u)
            camera.rotation_euler=(Vector((0,45,-3.35))-camera.location).to_track_quat('-Z','Y').to_euler()
            camera.data.angle=math.radians(58-5*u)
            if os.getenv('YMY_V111'):
                camera.location=(-15+4*u,-5+5*u,1.0-.8*u)
                camera.rotation_euler=(Vector((-5+2*u,31,-3.8))-camera.location).to_track_quat('-Z','Y').to_euler()
                camera.data.angle=math.radians(54)
        elif not moving and os.getenv('YMY_V101') and f!=264:
            pos,focus,angle={108:((0,-25,6),(0,41,-1.8),61),
                             180:((-47,-15,26),(0,38,-4),64)}[f]
            camera.location=pos
            camera.rotation_euler=(Vector(focus)-camera.location).to_track_quat('-Z','Y').to_euler()
            camera.data.angle=math.radians(angle)
        if moving:
            animate(f)
        elif os.getenv('YMY_V121'):
            from v121_light import direct
            direct(scene,camera,sun,f)
        f=output_frame
        if not moving and os.getenv('YMY_V122'):
            from v122_detail import finish
            finish(scene,camera,f)
        if not moving and os.getenv('YMY_V123'):
            import v123_water
            v123_water.finish(scene,camera,f)
        temp=folder/f'.{f:04}.png'
        scene.render.filepath=str(temp.absolute())
        bpy.ops.render.render(write_still=True)
        temp.replace(folder/f'{f:04}.png')
        print('FRAME_DONE',f,flush=True)
