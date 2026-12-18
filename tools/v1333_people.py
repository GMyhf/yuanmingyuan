"""Actor prototypes for a local visual review; no costume-history claim."""
from pathlib import Path
import json,math,os
import bpy,numpy as np
from mathutils import Vector
from dashuifa_v6 import mesh
from v1331_grip import build as grip_build,frame as grip_frame,POLE_A,POLE_B,AXIS

ASSETS=Path(os.environ.get('YMY_V1333_ASSETS','out/v1333/assets-v3'))
def mat(name,color,rough=.7,cloth=False,skin=False):
    m=bpy.data.materials.new(name);m.use_nodes=True;t=m.node_tree;b=t.nodes.get('Principled BSDF');b.inputs['Base Color'].default_value=(*color,1);b.inputs['Roughness'].default_value=rough;b.inputs['Specular IOR Level'].default_value=.28
    if skin:b.inputs['Subsurface Weight'].default_value=.045;b.inputs['Subsurface Radius'].default_value=(1,.45,.25)
    if cloth:
        b.inputs['Sheen Weight'].default_value=.18
        rest=t.nodes.new('ShaderNodeAttribute');rest.attribute_name='actor_rest'
        noise=t.nodes.new('ShaderNodeTexNoise');noise.inputs['Scale'].default_value=9;noise.inputs['Detail'].default_value=2;t.links.new(rest.outputs['Vector'],noise.inputs[0])
        ramp=t.nodes.new('ShaderNodeValToRGB');ramp.color_ramp.elements[0].color=(*(np.array(color)*.88),1);ramp.color_ramp.elements[1].color=(*(np.array(color)*1.06),1);t.links.new(noise.outputs['Fac'],ramp.inputs[0]);t.links.new(ramp.outputs['Color'],b.inputs['Base Color'])
        fine=t.nodes.new('ShaderNodeTexNoise');fine.inputs['Scale'].default_value=260;fine.inputs['Detail'].default_value=2;t.links.new(rest.outputs['Vector'],fine.inputs[0])
        bump=t.nodes.new('ShaderNodeBump');bump.inputs['Strength'].default_value=.12;bump.inputs['Distance'].default_value=.00025;t.links.new(fine.outputs['Fac'],bump.inputs['Height']);t.links.new(bump.outputs[0],b.inputs['Normal'])
    return m

def tag(o,role,**kw):
    o['actor_role']=role
    for k,v in kw.items():o[k]=v
    return o

def unit(v):return np.array(v)/max(np.linalg.norm(v),1e-10)
def tube(name,pts,radii,material,n=32,cap=True,role='body'):
    pts=np.asarray(pts,float);radii=np.broadcast_to(radii,len(pts));d=np.gradient(pts,axis=0);d/=np.maximum(np.linalg.norm(d,axis=1)[:,None],1e-10)
    u=np.cross(d,[0,1,0]);bad=np.linalg.norm(u,axis=1)<.03;u[bad]=np.cross(d[bad],[1,0,0]);u/=np.linalg.norm(u,axis=1)[:,None];v=np.cross(d,u)
    a=np.arange(n)*math.tau/n;p=pts[:,None,:]+radii[:,None,None]*(np.cos(a)[None,:,None]*u[:,None,:]+np.sin(a)[None,:,None]*v[:,None,:]);faces=[]
    for i in range(len(pts)-1):
        for j in range(n):faces.append([i*n+j,i*n+(j+1)%n,(i+1)*n+(j+1)%n,(i+1)*n+j])
    if cap:faces.extend([list(range(n-1,-1,-1)),list(range((len(pts)-1)*n,len(pts)*n))])
    return tag(mesh(name,p.reshape(-1,3).tolist(),faces,material,True),role)

def oval(name,center,scale,material,role='body'):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=40,ring_count=24,location=(0,0,0));o=bpy.context.object;o.name=name
    for v in o.data.vertices:v.co=Vector(np.array(center)+np.array(v.co)*scale)
    o.data.materials.append(material)
    for p in o.data.polygons:p.use_smooth=True
    return tag(o,role)

def lean(p):
    p=np.array(p,float).copy();p[...,1]+=.16*np.maximum(0,p[...,2]-.8);return p

def interpolate(z,profile):
    a=np.array(profile);xs=a[:,0];vals=a[:,1:];slopes=np.gradient(vals,xs,axis=0);i=np.clip(np.searchsorted(xs,z)-1,0,len(xs)-2);h=xs[i+1]-xs[i];t=(z-xs[i])/h
    return (2*t**3-3*t**2+1)[...,None]*vals[i]+(t**3-2*t**2+t)[...,None]*h[...,None]*slopes[i]+(-2*t**3+3*t**2)[...,None]*vals[i+1]+(t**3-t**2)[...,None]*h[...,None]*slopes[i+1]

def body_points(z,theta,boat,offset=0):
    profile=([(.66,.225,.155,0),(.79,.207,.15,.003),(.99,.17,.125,.01),(1.10,.176,.13,.02),(1.26,.205,.125,.036),(1.33,.17,.095,.045),(1.405,.062,.052,.052)] if boat else [(.17,.24,.175,0),(.36,.23,.165,0),(.65,.207,.15,.002),(.95,.17,.127,.01),(1.10,.17,.125,.02),(1.26,.198,.12,.035),(1.34,.16,.09,.046),(1.405,.062,.052,.052)])
    z,theta=np.broadcast_arrays(z,theta);w,d,y=np.moveaxis(interpolate(z,np.array(profile)),-1,0)
    gravity=np.clip((1.04-z)/(.40 if boat else .85),0,1)
    fold=(.0085*np.sin(10*theta+.55*z)+.004*np.sin(17*theta-1.5*z))*gravity
    fold+=.0045*np.sin(48*z+3*np.cos(theta))*np.exp(-((z-1.02)/.13)**2)
    p=np.stack(((w+fold+offset)*np.cos(theta),y+(d+fold+offset)*np.sin(theta),z),axis=-1)
    return lean(p) if boat else p

def arm_centers(a,b,c):
    tangent=(c-a)*.42;pieces=[]
    for p0,p1,m0,m1 in [(a,b,(b-a)*.9,tangent),(b,c,tangent,(c-b)*.85)]:
        t=np.linspace(0,1,45,endpoint=False)[:,None];pieces.append((2*t**3-3*t**2+1)*p0+(t**3-2*t**2+t)*m0+(-2*t**3+3*t**2)*p1+(t**3-t**2)*m1)
    return np.vstack([*pieces,c])

def coat(boat,cloth):
    before=set(bpy.data.objects);z=np.linspace(.66 if boat else .17,1.405,125);a=np.arange(128)*math.tau/128;p=body_points(z[:,None],a[None,:],boat);faces=[]
    for i in range(len(z)-1):
        for j in range(128):faces.append([i*128+j,i*128+(j+1)%128,(i+1)*128+(j+1)%128,(i+1)*128+j])
    faces.extend([list(range(127,-1,-1)),list(range((len(z)-1)*128,len(z)*128))]);body=mesh('Actor continuous garment',p.reshape(-1,3).tolist(),faces,cloth,True);arms=[]
    for side in (-1,1):
        shoulder=np.array((side*.147,.037,1.295));elbow=np.array((side*.236,.14,1.065+side*.087)) if boat else np.array((side*.205,.082,1.08))
        hand=np.array((.31-side*.107,.33+side*.105,1.15+side*.218)) if boat else np.array((side*.032,.225+(side+1)*.016,1.035-side*.013))
        if boat:
            _,_,_,wrist=grip_frame(hand,elbow);a,b,c=lean(shoulder),lean(elbow),wrist
        else:a,b,c=shoulder,elbow,hand-np.array([0,.035,0])
        centers=arm_centers(a,b,c);t=np.linspace(0,1,len(centers));radius=np.interp(t,[0,.4,.75,1],[.105,.082,.058 if boat else .090,.032 if boat else .068]);radius*=1+.025*np.sin(t*29)
        sleeve=tube('Actor sleeve before union',centers,radius,cloth,48);arms.append((side,centers,radius,hand,elbow))
    pieces=[o for o in bpy.data.objects if o not in before];bpy.ops.object.select_all(action='DESELECT')
    for o in pieces:o.select_set(True)
    bpy.context.view_layer.objects.active=body;bpy.ops.object.join();rem=body.modifiers.new('Continuous shoulder union','REMESH');rem.mode='VOXEL';rem.voxel_size=.0035;bpy.ops.object.modifier_apply(modifier=rem.name)
    smooth=body.modifiers.new('Relax cloth surface','SMOOTH');smooth.factor=.5;smooth.iterations=3;bpy.ops.object.modifier_apply(modifier=smooth.name)
    import bmesh
    bm=bmesh.new();bm.from_mesh(body.data);remove=[]
    for f in bm.faces:
        q=np.array(f.calc_center_median());neck=q.copy()
        if boat:neck[1]-=.16*max(0,neck[2]-.8)
        cut=q[2]<(.664 if boat else .174) or (q[2]>1.398 and np.linalg.norm(neck[:2]-[0,.052])<.075)
        for side,centers,radius,hand,elbow in arms:
            if np.dot(q-centers[-1],unit(centers[-1]-centers[-3]))>-.004 and np.linalg.norm(q-centers[-1])<radius[-1]*1.25:cut=True
        if cut:remove.append(f)
    bmesh.ops.delete(bm,geom=remove,context='FACES');bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces));bm.to_mesh(body.data);bm.free()
    solid=body.modifiers.new('Cloth edge thickness','SOLIDIFY');solid.thickness=.002;solid.offset=-1;bpy.ops.object.modifier_apply(modifier=solid.name)
    for f in body.data.polygons:f.use_smooth=True
    tag(body,'coat')
    points=np.array([v.co[:] for v in body.data.vertices]);weights=np.zeros(len(points))
    if boat:
        best=np.full(len(points),1e6)
        for side,centers,radius,_,_ in arms:
            for i,(a,b) in enumerate(zip(centers,centers[1:])):
                vec=b-a;u=np.clip((points-a)@vec/np.dot(vec,vec),0,1);d=np.linalg.norm(points-a-u[:,None]*vec,axis=1);match=d<best;progress=(i+u)/(len(centers)-1);t=np.clip((progress-.15)/.77,0,1)
                fall=np.clip((radius[i]*1.8-d)/(radius[i]*.6),0,1);fall=fall*fall*(3-2*fall)
                w=t*t*(3-2*t)*fall;weights[match]=w[match];best[match]=d[match]
        # Relax the binding field across the welded shoulder and the cloth's inner wall.
        edges=np.array([e.vertices[:] for e in body.data.edges]);pinned=weights>.9999
        degree=np.bincount(edges.ravel(),minlength=len(points))
        for _ in range(64):
            sums=np.bincount(edges[:,0],weights=weights[edges[:,1]],minlength=len(points))+np.bincount(edges[:,1],weights=weights[edges[:,0]],minlength=len(points))
            weights=.5*weights+.5*sums/np.maximum(degree,1);weights[pinned]=1
    attr=body.data.attributes.new('pole_weight','FLOAT','POINT');attr.data.foreach_set('value',weights)
    return body,arms

def band(name,z0,z1,boat,material):
    z=np.linspace(z0,z1,12);theta=np.arange(128)*math.tau/128;p=body_points(z[:,None],theta[None,:],boat,.008);faces=[]
    for i in range(len(z)-1):
        for j in range(128):faces.append([i*128+j,i*128+(j+1)%128,(i+1)*128+(j+1)%128,(i+1)*128+j])
    return tag(mesh(name,p.reshape(-1,3).tolist(),faces,material,True),'body')

def head(skin,hair,boat):
    from v1331_people import data
    p,faces=data();x,y,z=p.T;mask=y>6.20;ids=np.flatnonzero(mask);index={k:i for i,k in enumerate(ids)};fs=[[index[k] for k in f[::-1]] for f in faces if all(mask[k] for k in f)]
    def transform(q):return np.column_stack((q[:,0]*(.104 if boat else .098),.016+q[:,2]*.098,1.536+(q[:,1]-7.28)*.099))
    q=transform(p[ids]);skinobj=tag(mesh('Actor anatomical head',q.tolist(),fs,skin,True),'body')
    # A scalp shell follows the head and stops above the brow; it does not cover the face.
    scalp=(y>np.where(z>.45,7.65,6.88))&(y>6.2);ix=np.flatnonzero(scalp);look={k:i for i,k in enumerate(ix)};hf=[[look[k] for k in f[::-1]] for f in faces if all(scalp[k] for k in f)];hp=transform(p[ix]);hp[:,0]*=1.018;hp[:,1]=.07+(hp[:,1]-.07)*1.018;hp[:,2]+=.0015
    tag(mesh('Actor fitted scalp',hp.tolist(),hf,hair,True),'body')
    neck=oval('Actor neck',(0,.065,1.414),(.047,.048,.084),skin)
    white=mat('Actor warm eye white',(.36,.32,.27),.42);iris=mat('Actor iris',(.018,.010,.006),.4)
    for side in (-1,1):
        oval('Actor eye globe',(side*.0318,.138,1.5364),(.0122,.0122,.0122),white)
        oval('Actor iris',(side*.0318,.1497,1.5364),(.0044,.0015,.0044),iris)
        t=np.linspace(-1,1,18);pts=np.column_stack((side*.032+.019*t,.146+.006*(1-t*t),1.557+.003*(1-t*t)));tube('Actor brow',pts,.0017,hair,8)
    if boat:
        tube('Actor braid',np.array([[0,-.018,1.56],[.02,-.06,1.39],[.025,-.085,1.20],[.01,-.09,1.12]]),[.024,.022,.016,.004],hair)
    else:
        oval('Actor hair bun',(0,-.035,1.64),(.07,.06,.055),hair)
        for side in (-1,1):oval('Actor side hair roll',(side*.064,.005,1.615),(.043,.052,.032),hair)
    return skinobj

def shoes_and_legs(boat,cloth,dark,stride):
    for side in (-1,1):
        x=side*(.14 if boat else .075);y=side*(.222 if boat else stride*.092)
        shoe=oval('Actor cloth shoe',(x,y+.035,.045),(.054,.125,.045),dark,'body' if boat else 'foot')
        for v in shoe.data.vertices:
            if v.co.z<.017:v.co.z=.012
        shoe['side']=side;shoe['ankle']=[x,y,.055]
        sole=oval('Actor layered sole',(x,y+.035,.012),(.0545,.124,.010),dark,'body' if boat else 'foot')
        for v in sole.data.vertices:
            if v.co.z<.006:v.co.z=.002
        sole['side']=side;sole['ankle']=[x,y,.055];sole['sole_marker']=True
        centers=arm_centers(np.array([x,y,.08]),np.array([x*.95,y+.045,.43]),np.array([side*.075,.008,.79]));t=np.linspace(0,1,len(centers));rad=np.interp(t,[0,.2,.6,1],[.055,.068,.089,.096]);rad*=1+.025*np.sin(23*t)
        leg=tube('Actor loose trousers',centers,rad,dark,40,role='body' if boat else 'leg');leg['side']=side;leg['ankle']=[x,y,.055]
        for i,vertex in enumerate(leg.data.vertices):
            ring=i//40;theta=(i%40)*math.tau/40;u=ring/(len(centers)-1);delta=np.array(vertex.co)-centers[ring]
            fold=.055*math.sin(9*theta+u*1.4)+.025*math.sin(17*theta-u*2.3)
            fold+=.05*math.sin(65*u+2*math.cos(theta))*math.exp(-((u-.22)/.18)**2)
            vertex.co=Vector(centers[ring]+delta*(1+fold))
        if boat:
            for h in (.12,.15):tube('Actor ankle binding',np.array([[x,y,h-.004],[x,y,h+.004]]),.059,cloth,40,cap=False)

def build_prototype(boat,color,stride=1):
    before=set(bpy.data.objects);cloth=mat('Actor woven cloth',color,.82 if boat else .72,cloth=True);dark=mat('Actor dark cloth',(.018,.027,.039),.84,cloth=True);skin=mat('Actor skin',(.40,.255,.17),.57,skin=True);hair=mat('Actor hair',(.018,.012,.009),.57);trim=mat('Actor woven edging',tuple(np.array(color)*.48),.8,cloth=True)
    body,arms=coat(boat,cloth);band('Actor fitted hem',.66 if boat else .17,.679 if boat else .193,boat,trim)
    band('Actor fitted sash',.985,1.022,boat,dark)
    head_before=set(bpy.data.objects);head(skin,hair,boat)
    if boat:
        for o in set(bpy.data.objects)-head_before:
            for v in o.data.vertices:v.co=Vector(lean(np.array(v.co)))
    shoes_and_legs(boat,cloth,dark,stride)
    for side,centers,radius,hand,elbow in arms:
        if boat:
            o,_=grip_build(hand,elbow,side,skin);tag(o,'grip',side=side)
        else:
            palm=oval('Actor resting hand',hand,(.036,.021,.018),skin)
            for j in range(4):
                base=hand+[-.022+j*.014,.012,-.002];pts=np.array([base,base+[.003,.012,-.004],base+[.008,.016,-.012]])
                tube('Actor resting fingers',pts,[.0055,.005,.003],skin,16)
        # A narrow cuff follows the actual sleeve end, instead of a separate oversized ring.
        cuff=tube('Actor cuff facing',centers[-7:],radius[-7:]+.004,trim,48,cap=False,role='cuff' if boat else 'body')
        if boat:
            attr=cuff.data.attributes.new('pole_weight','FLOAT','POINT');attr.data.foreach_set('value',np.ones(len(cuff.data.vertices)))
    # Collar follows the garment surface on the neck and chest.
    collar=[]
    for z,theta in zip(np.linspace(1.395,1.09,56),np.linspace(2.15,.80,56)):collar.append(body_points(np.array(z),np.array(theta),boat,.010))
    tube('Actor narrow collar seam',collar,.0045,trim,16)
    for z,theta in [(1.32,1.80),(1.23,1.43),(1.14,1.04)]:
        q=body_points(np.array(z),np.array(theta),boat,.014);oval('Actor cloth fastening',q,(.007,.005,.005),trim)
    if boat:
        straw=mat('Actor straw',(.37,.22,.085),.84)
        from look_v8 import grain
        grain(straw,58,((.45,.38,.25),(1.18,1.12,.95)),.65,.0008)
        tr=straw.node_tree;rest=tr.nodes.new('ShaderNodeAttribute');rest.attribute_name='actor_rest'
        for node in list(tr.nodes):
            if node.type=='NEW_GEOMETRY':
                for link in list(node.outputs['Position'].links):tr.links.new(rest.outputs['Vector'],link.to_socket)
        angles=np.arange(128)*math.tau/128;levels=[(1.544,.314),(1.56,.310),(1.69,.084),(1.71,.001)]
        p=np.array([[(r*math.cos(a),.05+r*math.sin(a),z) for a in angles] for z,r in levels]);p=lean(p);faces=[]
        for i in range(len(levels)-1):
            for j in range(128):faces.append([i*128+j,i*128+(j+1)%128,(i+1)*128+(j+1)%128,(i+1)*128+j])
        tag(mesh('Actor woven hat',p.reshape(-1,3).tolist(),faces,straw,True),'body')
        def height(r):return np.interp(r,[.001,.084,.31],[1.71,1.69,1.56])+.001
        for a in np.linspace(0,math.tau,96,endpoint=False):
            rr=np.linspace(.02,.31,32);pts=np.column_stack((rr*np.cos(a),.05+rr*np.sin(a),height(rr)));tube('Actor radial straw weave',lean(pts),.0017,straw,8)
        for rr in np.linspace(.035,.31,19):
            a=np.linspace(0,math.tau,129);pts=np.column_stack((rr*np.cos(a),.05+rr*np.sin(a),np.full(129,height(rr))));tube('Actor circular straw weave',lean(pts),.0016,straw,8)
        bamboo=mat('Actor bamboo',(.29,.134,.034),.62);pole=tube('Bamboo',np.stack((POLE_A,POLE_B)),.019,bamboo,32,role='pole');pole['axis_ring_size']=32
    else:
        ornament=mat('Actor hair ornament',(.25,.14,.05),.5);tube('Actor hair pin',np.array([[-.10,-.04,1.654],[.10,-.04,1.66]]),.0035,ornament,12)
    # Draped sash ends retain the existing costume's back detail.
    knot=np.array([-.045,-.143,1.007]);oval('Actor sash knot',lean(knot) if boat else knot,(.032,.018,.018),dark)
    for side in (-1,1):
        t=np.linspace(0,1,48);center=np.column_stack((-.045+side*.052*t,-.15-.016*np.sin(t*3),1.0-(.20 if boat else .44)*t));width=.018*(1-.2*t)
        points=np.stack([center+np.column_stack((-width/2,np.zeros(len(t)),np.zeros(len(t)))),center+np.column_stack((width/2,np.zeros(len(t)),np.zeros(len(t))))],axis=1)
        if boat:points=lean(points)
        faces=[[i*2,i*2+1,(i+1)*2+1,(i+1)*2] for i in range(len(t)-1)];tag(mesh('Actor draped sash end',points.reshape(-1,3).tolist(),faces,dark,True),'body')
    root=bpy.data.objects.new('Boatman V1333' if boat else 'Palace attendant V1333',None);bpy.context.collection.objects.link(root);root['actor_root']=True;root['boat']=boat;root['stride']=stride
    objects=set(bpy.data.objects)-before
    for o in objects:
        if o==root:continue
        o.parent=root
        if o.type=='MESH':
            attr=o.data.attributes.new('actor_rest','FLOAT_VECTOR','POINT');p=np.array([v.co[:] for v in o.data.vertices]);attr.data.foreach_set('vector',p.ravel())
    # Small local bounce supports face readability; it follows the actor.
    light=bpy.data.lights.new('Actor soft bounce','AREA');light.energy=6 if boat else 2;light.shape='DISK';light.size=.65;light.color=(.80,.86,1)
    o=bpy.data.objects.new('Actor soft bounce',light);bpy.context.collection.objects.link(o);o.parent=root;o.location=(0,.75,.85 if boat else 1.25);o.rotation_euler=(Vector((0,.13,1.53))-o.location).to_track_quat('-Z','Y').to_euler()
    return root

def figure(pos,yaw,color,scale=1,boat=False):
    name='Boatman' if boat else 'Attendant green' if scale==1 else 'Attendant rust'
    with bpy.data.libraries.load(str(ASSETS/'actors.blend'),link=False) as (_,dst):dst.collections=[name]
    collection=dst.collections[0];bpy.context.scene.collection.children.link(collection);root=next(o for o in collection.objects if o.get('actor_root'))
    root.location=pos;root.rotation_euler.z=yaw;root.scale=(scale,)*3
    if not boat:root.location.z-=.002*scale
    print('V1333_ACTOR',name,len(collection.objects),flush=True)
