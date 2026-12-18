"""Use the existing human base for hands; retain original blocking and animation."""
from pathlib import Path
from functools import lru_cache
import os,numpy as np
from dashuifa_v6 import mesh
@lru_cache(None)
def data():
    raw=(Path(os.environ['YMY_V1331_ASSETS'])/'human-base.obj').read_text()
    p=np.array([l.split()[1:4] for l in raw.splitlines() if l.startswith('v ')],float)
    body=raw.split('\ng body\n')[1].split('\ng ')[0]
    f=[[int(t.split('/')[0])-1 for t in l.split()[1:]] for l in body.splitlines() if l.startswith('f ')]
    return p,f

def hand(center,elbow,side,mat,boat):
    p,faces=data();mask=(side*p[:,0]>3.95)&(p[:,1]<3.15)&(p[:,1]>1.0)
    ids=np.flatnonzero(mask);lookup={v:i for i,v in enumerate(ids)}
    fs=[[lookup[k] for k in (f[::-1] if side>0 else f)] for f in faces if all(mask[k] for k in f)]
    q=p[ids].copy();q[:,0]*=side
    axis=np.array([.38,-.45,.81]);axis/=np.linalg.norm(axis)
    lateral=np.cross(axis,[0,1,0]);lateral/=np.linalg.norm(lateral);normal=np.cross(lateral,axis)
    q-=np.array([4.15,2.80,1.35]);u=q@axis;v=q@lateral;w=q@normal
    # Bend the distal half toward the palm for a loose grip, not a rigid open hand.
    bend=np.clip((u-.65)/1.1,0,1)*(1.0 if boat else .45)
    u2=np.minimum(u,.65)+np.maximum(u-.65,0)*np.cos(bend)
    w2=w+np.maximum(u-.65,0)*np.sin(bend)
    direction=np.array(center)-np.array(elbow);direction/=np.linalg.norm(direction)
    cross=np.cross(direction,[0,0,1]);cross/=max(np.linalg.norm(cross),1e-8);cross*=side
    depth=np.cross(direction,cross)
    out=np.array(center)-direction*.065+.095*(u2[:,None]*direction+v[:,None]*cross+w2[:,None]*depth)
    ob=mesh('Detailed hand',out.tolist(),fs,mat,True)
    print('V1331_HAND',len(fs),flush=True)
    return ob

def sleeve(mat,shoulder,elbow,handpos,boat):
    a,b,c=map(lambda x:np.asarray(x,float),(shoulder,elbow,handpos))
    c=c-(c-b)/np.linalg.norm(c-b)*(.0 if boat else .035)
    # Two Hermite segments with a common elbow tangent; no overlapping elbow balls.
    tangent=(c-a)*.42
    points=[]
    for p0,p1,m0,m1 in [(a,b,(b-a)*.9,tangent),(b,c,tangent,(c-b)*.9)]:
        t=np.linspace(0,1,25,endpoint=False)[:,None]
        points.append((2*t**3-3*t**2+1)*p0+(t**3-2*t**2+t)*m0+(-2*t**3+3*t**2)*p1+(t**3-t**2)*m1)
    centers=np.vstack([*points,c]);tangent=np.gradient(centers,axis=0);tangent/=np.linalg.norm(tangent,axis=1)[:,None]
    u=np.cross(tangent,[0,1,0]);u/=np.maximum(np.linalg.norm(u,axis=1)[:,None],1e-8);v=np.cross(tangent,u)
    t=np.linspace(0,1,len(centers));theta=np.arange(48)*2*np.pi/48
    radius=np.interp(t,[0,.45,1],[.108,.074,.030 if boat else .076])
    folds=1+.035*np.sin(7*theta[None,:]+t[:,None]*3)+.018*np.sin(31*t[:,None]+2*np.cos(theta)[None,:])
    verts=centers[:,None,:]+radius[:,None,None]*folds[:,:,None]*(np.cos(theta)[None,:,None]*u[:,None,:]+.9*np.sin(theta)[None,:,None]*v[:,None,:])
    idx=np.arange((len(centers)-1)*48).reshape(-1,48);nxt=np.roll(idx,-1,axis=1)
    faces=np.stack((idx,nxt,nxt+48,idx+48),axis=-1).reshape(-1,4)
    ob=mesh('Detailed continuous sleeve',verts.reshape(-1,3).tolist(),faces.tolist(),mat,True)
    if boat:
        weights=np.repeat(t*t*(3-2*t),48)
        attr=ob.data.attributes.new('pole_weight','FLOAT','POINT');attr.data.foreach_set('value',weights)
    return ob
