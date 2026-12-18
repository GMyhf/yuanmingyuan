"""V9.1 geometric details in local model coordinates."""
import numpy as np

def rosettes(line):
    # Recessed fluted medallions inside the existing paired stone roundels.
    for side in (-1,1):
        for z,r in [(2.43,.37),(-1,.24),(-3.2,.24),(-5.3,.24)]:
            y=52.91 if z>0 else 52.59
            a=np.linspace(0,2*np.pi,65)
            x=side*5.66
            for k in range(8):
                t=k*np.pi/4
                u=r*(.46+.36*np.cos(a))
                v=r*.143*np.sin(a)
                line(x+u*np.cos(t)-v*np.sin(t),y-.03*np.sin(a)**2,
                     z+u*np.sin(t)+v*np.cos(t),.013)
            line(x+.18*r*np.cos(a),y-.04,z+.18*r*np.sin(a),.021)
        for k in range(2):
            t=np.linspace(0,1,96)
            z=-5.85+7.05*t
            line(side*5.66+(-1)**k*(.33+.044*np.cos(24*np.pi*t)),52.65,z,.018)

def tailoring(boat,tube,oval,dark,gold,cloth,skin,hair):
    # Overlapping collar and knotted fastenings. Keep hands and oar on the rig.
    edge=dark if boat else gold
    tube(edge,[(-.062,.119,1.39),(.015,.157,1.326),(.136,.139,1.26),
               (.187,.111,1.20),(.166,.081,1.09)],.009)
    for x,y,z in [(.042,.16,1.31),(.125,.15,1.263),(.168,.126,1.21)]:
        tube(edge,[(x-.019,y,z-.009),(x+.016,y,z+.008)],.004)
        oval(edge,x,y+.006,z,.007,.007,.007)
    for sign in (-1,1):
        oval(hair,sign*.036,.165,1.544,.016,.004,.004)
        tube(hair,[(sign*.016,.168,1.561),(sign*.039,.163,1.565),(sign*.059,.15,1.558)],.003)
    if not (__import__("os").getenv("YMY_V92") or __import__("os").getenv("YMY_V1331")):oval(skin,0,.171,1.518,.012,.013,.022)
    if boat:
        # Wind-creased short jacket, tied behind the waist.
        oval(dark,-.078,-.123,.995,.048,.032,.026)
        for s in (-1,1):
            tube(dark,[(-.078,-.128,.99),(-.08+s*.04,-.16,.92),(-.09+s*.057,-.184,.78+s*.03)],[.018,.015,.008])
    else:
        for sign in (-1,1):
            for z in (.187,.228):
                t=np.linspace(-1.3,1.3,50)
                tube(gold,[(.244*np.sin(a),sign*.183*np.cos(a),z+.011*np.sin(12*a)) for a in t],.004)
        for k in range(5):
            a=k*2*np.pi/5
            oval(gold,.079+.032*np.sin(a),-.082,1.645+.032*np.cos(a),.012,.012,.012)

def ridge(z,y,t,d,noise):
    # Asymmetric saddles and gullies, with a lower tree line near the inlet.
    if d>=46:
        q=y*7.5+1.1*t
        z*=1+.22*np.sin(q+d*.21)+.13*np.sin(2.7*q+d)
        z+=np.maximum(z,0)*(.19*noise(y*26+t*2,t*3)+.08*noise(y*73,t*5))
    else:
        z+=.115*noise(y*21,t*3)+.052*noise(y*69,t*9)

def crown(centers,anchors,dist,willow,conifer):
    # Preserve the outer hull, shape each spray around its own branch tip.
    n=len(centers)
    tip=np.repeat(anchors,7,axis=0)[:n]
    x,h,z=tip.T
    theta=2.4*np.sin(x*2.1+z*.67)+np.arange(n)%7*.72
    r=np.clip(dist*.0009,.035,.126)
    centers[:,0]+=r*np.cos(theta)
    centers[:,2]+=r*np.sin(theta)
    centers[:,1]+=r*(np.sin(x*3+z*2)+.45*np.cos(z*7-h))
    if conifer:centers[:,1]+=r*(2.5-.72*(np.arange(n)%7))
    if willow:centers[:,1]-=r*.44*(np.arange(n)%7)
