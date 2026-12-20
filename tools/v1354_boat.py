"""Boatman only: shape in rest space so details follow the existing rig."""
import numpy as np
from v1331_grip import POLE_A,AXIS

def smooth(t):
    t=np.clip(t,0,1)
    return t*t*(3-2*t)

def gauss(x,width):
    return np.exp(-(x/width)**2)

def hands(p,color):
    # Broaden the palm across the rod; taper each digit independently.
    palm=p[:448].reshape(28,16,3)
    t=np.linspace(0,1,28)[:,None,None]
    delta=palm-palm.mean(axis=1,keepdims=True)
    palm+=.32*smooth(t*2)*(delta@AXIS)[:,:,None]*AXIS
    palm+=delta*(.22*(1-smooth(t*3))-.06*np.sin(t*np.pi))
    for j in range(4):
        i=(28+52*j)*16
        finger=p[i:i+640].reshape(40,16,3)
        t=np.linspace(0,1,40)[:,None,None]
        joint=gauss(t-.29,.075)+gauss(t-.62,.062)
        scale=(.97,1.,.94,.81)[j]*(1+.12*joint-.13*t)
        center=finger.mean(axis=1,keepdims=True)
        finger[:]=center+(finger-center)*scale
        # Bend the interphalangeal joints, flattening the lengths between them.
        q=finger-POLE_A
        v=q-(q@AXIS)[:,:,None]*AXIS
        finger+=v*(.065*joint-.032*gauss(t-.46,.12))
        color[i:i+640,:3]*=(.88+.09*joint.ravel().repeat(16)[:,None])
    q=p-POLE_A
    v=q-(q@AXIS)[:,None]*AXIS
    r=np.linalg.norm(v,axis=1)
    p+=v*np.maximum(0,.01935/r-1)[:,None]
    color[:,:3]*=[.76,.66,.60]

def age(p,rest,color):
    # Work in the unrotated facial frame, removing the boatman's lean.
    x,y,z=rest.T
    y=y-.16*(z-.8)
    a=abs(x)
    front=smooth((y-.08)/.045)
    jaw=gauss(z-1.465,.034)*smooth((y-.04)/.05)
    cheek=gauss(z-1.505,.022)*gauss(a-.047,.022)*front
    eye=gauss(z-1.536,.012)*gauss(a-.032,.021)*front
    nose=gauss(a,.014)*gauss(z-1.507,.024)*front
    p[:,0]+=.004*np.sign(x)*jaw
    p[:,1]+=.004*cheek+.004*nose-.002*eye
    p[:,2]-=.006*gauss(z-1.437,.021)*front
    beard=smooth((1.494-z-.35*a)/.035)*smooth((y-.049)/.057)
    moustache=gauss(z-1.486+.30*a,.004)*gauss(a-.012,.014)*front
    crease=gauss(a-.018-.33*(1.505-z),.003)*gauss(z-1.49,.018)*front
    brow=gauss(z-1.55+.21*(a-.03),.004)*gauss(a-.033,.021)*front
    tint=1-.32*beard-.54*moustache-.30*crease-.48*brow-.17*eye
    color[:,:3]*=tint[:,None]*[.90,.82,.75]
    color[:,:3]+=(.012*np.sin(831*x+315*z)*np.cos(567*z-211*y)*beard)[:,None]
    np.clip(color,0,1,out=color)

def drape(p,rest):
    # Oblique compression folds around the inner elbow; long tension lines
    # along the outside. Use analytic paths, never a per-frame random seed.
    x,y,z=rest.T
    for side in (-1,1):
        shoulder=np.array([side*.147,.116,1.295])
        elbow=np.array([side*.236,.14+.16*(.265+side*.087),1.065+side*.087])
        hand=np.array([.31-side*.107,.33+side*.105,1.15+side*.218])
        from v1331_grip import frame
        wrist=frame(hand,elbow-[0,.16*(.265+side*.087),0])[3]
        ids=np.flatnonzero((side*x>.105)&(z>.84)&(y>.01))
        v=rest[ids]-elbow
        for end,sign in ((shoulder,-1),(wrist,1)):
            d=end-elbow
            length=np.linalg.norm(d)
            axis=d/length
            t=(v@axis)/length
            r=v-np.outer(t,d)
            radius=np.linalg.norm(r,axis=1)
            normal=r/np.maximum(.001,radius[:,None])
            u=t*length
            mask=smooth(t/.18)*smooth((.93-t)/.26)*smooth((.124-radius)/.036)*smooth((abs(x[ids])-.125)/.067)
            phase=u+.038*normal[:,2]+.017*normal[:,0]*side
            fold=-.011*gauss(phase-.063,.013)+.007*gauss(phase-.084,.019)-.008*gauss(phase-.128,.016)
            fold+=.003*np.sin(6*normal[:,2]+3*normal[:,1]+sign*6*t)
            p[ids]+=normal*(((.32 if sign<0 else .51)*fold-.002)*mask)[:,None]
