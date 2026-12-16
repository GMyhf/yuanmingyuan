"""Sculpture fittings in the local frame of each cast head."""
import bpy
import os
import numpy as np
from mathutils import Vector
from opening_v2 import curves,material

heads=[]

def frame(deer,pose):
    def rx(a):
        c,s=np.cos(a),np.sin(a)
        return np.array([[1,0,0],[0,c,-s],[0,s,c]])
    if deer:
        c,s=np.cos(.35),np.sin(.35)
        return np.array([[c,0,s],[0,1,0],[-s,0,c]]),np.array([0,1.36,.6])
    B=rx((0,-.05,-.4)[pose])
    return B@rx(-(.05,-.1,.3)[pose]-.25),B@np.array([0,.26,.68])+[0,.48+(0,.06,0)[pose],-.24]

def shape(form,faces,deer,pose):
    R,c=frame(deer,pose)
    q=(form-c)@R
    x,y,z=q.T
    def relief(h,u,w,l):
        return np.exp(-((y-h)/w)**2-((z-u)/l)**2)
    x+=np.tanh(x/.019)*(.007*relief(-.012,.008,.023,.04)
        +.005*relief(.036,.041,.009,.026)-.004*relief(.017,.048,.011,.018)
        +.004*relief(-.044 if deer else -.004,.15,.016,.036))
    if deer:
        keep=(y<.074)&~((abs(x)>.059)&(y>.033)&(z<.005))
        idx,inv=np.unique(faces[keep[faces].all(axis=1)].ravel(),return_inverse=True)
        q,faces=q[idx],inv.reshape(-1,3)
    return q@R.T+c,faces

def details(deer,pose,transform,metal):
    R,c=frame(deer,pose)
    def world(p):return transform(np.asarray(p)@R.T+c)
    origin=world([[0,0,0]])[0]
    basis=world(np.eye(3))-origin
    heads.append((deer,origin,basis))
    scale=np.linalg.norm(basis[0])
    dark=bpy.data.materials.get('Chased recess') or material('Chased recess',(.042,.026,.014),.31)
    paths=[]
    def cast(pos,size,mat,angle=0):
        bpy.ops.mesh.primitive_uv_sphere_add(segments=36,ring_count=20)
        o=bpy.context.object
        o.name='Chased relief'
        a,b=np.cos(angle),np.sin(angle)
        p=np.array([v.co[:] for v in o.data.vertices])*size
        p=p@np.array([[a,0,b],[0,1,0],[-b,0,a]])+pos
        o.data.vertices.foreach_set('co',world(p).astype('f').ravel())
        o.data.polygons.foreach_set('use_smooth',np.ones(len(o.data.polygons),bool))
        o.data.materials.append(mat)
        o.data.update()
    t=np.linspace(0,1,53)[:,None]
    def arc(points,r):
        p=(np.hstack([(1-t)**3,3*t*(1-t)**2,3*t*t*(1-t),t**3])@points)
        paths.append((world(p),scale*np.interp(t[:,0],np.linspace(0,1,len(r)),r)))
        return p
    cast([0,-.046,.207] if deer else [0,.005,.165],
         [.026,.022,.02] if deer else [.019,.013,.020],metal)
    for s in (-1,1):
        k=1 if deer else .78
        eye=np.array([.044*s,.02,.05] if deer else [.031*s,.021,.043])
        cast(eye,np.array([.012,.009,.016])*k,dark,s*.54)
        u=np.linspace(-1,1,39)
        for upper in (1,-1):
            p=eye+k*np.stack([s*(.010-.008*u-.004*u*u),upper*.008*(1-u*u)-.002*u,.016*u+.004],1)
            paths.append((world(p),scale*k*(.001+((.0019 if upper>0 else .0007) if os.getenv('YMY_V1216') and not deer else (.0026 if upper>0 else .0013))*(1-u*u))))
        cast([s*.016,-.043,.221] if deer else [s*.011,.008,.181],
             np.array([.006,.004,.003])*k,dark,-s*.55)
        if not deer:
            arc([[s*.033,.03,-.012],[s*.061,.06,-.037],[s*.067,.033,-.066],[s*.069,.04,-.089]],[.006,.008,.004,.001])
            cast([s*.014,-.012,.145],[.0035,.01,.004],metal)
            continue
        # Cupped ears, with a recessed concha and a rolled rim.
        shell=[]
        for i in range(13):
            u=i/6-1
            shell.append(arc([[s*.033,.031,-.028],[s*.073,.063+u*.037,-.046+.025*u*u],
                 [s*.118,.08+u*.032,-.064+.025*u*u],[s*.144,.117+.009*s,-.069]],
                 [.009,.005 if abs(u)<1 else .006,.004,.0006]))
            if abs(u)<1:paths.pop()
        from v105_fluid import mesh
        tri=[]
        for row in range(12):
            for col in range(52):
                i=row*53+col
                tri.extend([[i,i+1,i+53],[i+1,i+54,i+53]])
        ear=mesh('Auricle',world(np.vstack(shell)),np.array(tri),metal)
        ear.modifiers.new('Cast wall','SOLIDIFY').thickness=.003*scale
        def branch(p,r):
            return arc(np.array(p)*[s,1+.037*s,1]+np.array(p)[:,1:2]*[0,0,.091*s],r)
        beam=branch([[.027,.035,-.018],[.11,.206,-.157],[.224,.349,-.157],[.154,.497,.025]],
                    [.024,.019,.016,.014,.009,.00045])
        for i,p,r in [(9,[[.09,.134,.023],[.096,.157,.105],[.083,.217,.139]],.013),
                      (23,[[.156,.282,-.049],[.163,.33,.042],[.144,.396,.074]],.012),
                      (34,[[.196,.368,-.145],[.232,.421,-.178],[.226,.463,-.151]],.011)]:
            root=beam[i]*[s,1/(1+.037*s),1]
            root[2]-=.091*s*root[1]
            branch([root,*p],[r,r*.76,r*.4,.00035])
        for j in range(15):
            a=j*2*np.pi/15
            cast(beam[4]+[.02*np.cos(a),.002*np.sin(3*a),.02*np.sin(a)],[.005,.006,.005],metal)
    curves('Chased bronze',metal,paths)
    for obj in bpy.context.collection.objects:
        if obj.name.startswith('Chased bronze'):obj.data.bevel_resolution=3

def portrait(cam,f):
    deer=f==344
    _,o,b=min((h for h in heads if h[0]==deer),key=lambda h:abs(h[1][0]+4.42))
    aim=o+np.array([0,.203,-.008] if deer else [0,-.012,.069])@b
    cam.location=aim+np.array([-.98,.18,1.85] if deer else [-.806,.145,.092])@b
    cam.rotation_euler=(Vector(aim)-cam.location).to_track_quat('-Z','Y').to_euler()
    cam.data.lens=57 if deer else 61


def throat(mouths):
    # Extend each outlet inside the jaws without changing the free jet.
    data=bpy.data.objects['Broken streams'].data
    data.bevel_resolution=4
    for (_,o,b),tip in zip((h for h in heads if not h[0]),mouths):
        t=np.linspace(0,1,25)[:,None]
        p=(1-t)**2*(o+np.array([0,-.022,.052])@b)+2*t*(1-t)*(o+np.array([0,-.029,.13])@b)+t*t*tip
        p[-1]+=.003*b[2]
        line=data.splines.new('POLY')
        line.points.add(len(p)-1)
        line.points.foreach_set('co',np.c_[p,np.ones(len(p))].astype('f').ravel())
        line.points.foreach_set('radius',(.021+.004*t[:,0]).astype('f'))
