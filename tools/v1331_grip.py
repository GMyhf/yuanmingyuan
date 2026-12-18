"""Pole-relative hand geometry and shared absolute-time deformation."""
import numpy as np
from dashuifa_v6 import mesh
POLE_A=np.array([1.025,-.374,-.31]);POLE_B=np.array([-.229,.86,2.25])
AXIS=(POLE_B-POLE_A)/np.linalg.norm(POLE_B-POLE_A)
def frame(center,elbow):
    contact=POLE_A+AXIS*np.dot(np.array(center)-POLE_A,AXIS)
    radial=np.array(elbow)-contact;radial-=AXIS*np.dot(radial,AXIS);radial/=np.linalg.norm(radial)
    across=np.cross(AXIS,radial)
    return contact,radial,across,contact+radial*.115

def build(center,elbow,side,mat):
    contact,r,v,wrist=frame(center,elbow);verts=[];faces=[]
    def tube(points,radii):
        pts=np.asarray(points);t=np.gradient(pts,axis=0);t/=np.linalg.norm(t,axis=1)[:,None]
        u=np.cross(t,AXIS);bad=np.linalg.norm(u,axis=1)<.01;u[bad]=r;u/=np.linalg.norm(u,axis=1)[:,None];w=np.cross(t,u)
        a=np.arange(16)*np.pi/8;start=len(verts)
        q=pts[:,None]+np.asarray(radii)[:,None,None]*(u[:,None]*np.cos(a)[None,:,None]+w[:,None]*np.sin(a)[None,:,None]);verts.extend(q.reshape(-1,3).tolist())
        for i in range(len(pts)-1):
            for j in range(16):faces.append([start+i*16+j,start+i*16+(j+1)%16,start+(i+1)*16+(j+1)%16,start+(i+1)*16+j])
        faces.append(list(range(start+15,start-1,-1)));faces.append(list(range(start+(len(pts)-1)*16,start+len(pts)*16)))
    # Palm and wrist taper toward the rod; palm broad axis lies along the rod.
    a=np.linspace(0,1,28);p=wrist[None]+a[:,None]*(contact+r*.039-wrist)
    radius=np.interp(a,[0,.5,1],[.023,.031,.025]);tube(p,radius)
    for j in range(4):
        axial=(j-1.5)*.017;theta=np.linspace(-.18,3.95,40)
        points=contact+AXIS*axial+.0285*(np.cos(theta)[:,None]*r+np.sin(theta)[:,None]*v)
        radii=np.linspace(.0085,.006,40);radii[-3:]*=[.9,.6,.2];tube(points,radii)
        # Connect proximal phalanges to the palm rather than floating rings.
        t=np.linspace(0,1,12);points=(contact+r*.047)[None]*(1-t[:,None])+(contact+AXIS*axial+r*.0285)[None]*t[:,None];tube(points,np.linspace(.010,.0085,12))
    theta=np.linspace(.12,-2.35,30);axial=np.linspace(.041,.011,30)
    points=contact+AXIS*axial[:,None]+.030*(np.cos(theta)[:,None]*r+np.sin(theta)[:,None]*v)
    tube(points,np.linspace(.011,.0065,30))
    o=mesh('Detailed hand pole grip',verts,faces,mat,True)
    o['v1331_pole_grip']=True
    return o,wrist

def pole_transform(p,f):
    t=f/24;a=.108+.079*np.sin(t*2.32-.62);lift=.075*max(0,np.cos(t*2.32-.62))**3
    q=p.copy();y,z=p[:,1],p[:,2]
    q[:,1]+=(y+.374)*(np.cos(a)-1)+(z+.31)*np.sin(a)
    q[:,2]+=(z+.31)*(np.cos(a)-1)-(y+.374)*np.sin(a)+lift
    return q
