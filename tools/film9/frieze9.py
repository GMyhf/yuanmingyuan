"""池岸曲面上的浅浮雕。石刻横向圆弧与须弥座共用同一条椭圆线。"""
from math import pi
import numpy as np
from restoration import Dressed,sculpt,carve,relief


def panel(j):
    a=Dressed([(-108,-45),(108,-45),(108,45),(-108,45)],1.035,3017+j,.454)
    # 雕梢顺着叶尖卷起，根部从花萼后方展开。
    for sign in (-1,1):
        def local(*xy):return [(x*sign,y) for x,y in xy]
        def stem(points,w,h,b=0,kind='leaf'):
            a.stroke(local(*points),w,h,b,kind)
        main=[(15,8),(28,18),(45,22),(66,11),(74,-3),(67,-13),(54,-14),(49,-6),(55,1),(60,-2)]
        stem(main,[2,6,5,4,5,5,4,4,3,1.4],5.1,2.4,'groove')
        stem([(65,12),(79,3),(88,-17),(101,-26)],[5,7,5,1],5.5,1.8)
        stem([(77,5),(86,0),(99,1),(101,11),(94,15),(91,9),(95,7)],
             [2,3,4,4,4,3,1],4.6,2.2,'stem')
        stem([(29,17),(33,2),(38,-16),(49,-25),(60,-22)],[4,7,6,4,1],6.6,2,'palm')
        stem([(32,13),(28,-6),(23,-23),(30,-31)],[3,6,5,1],4,2)
        stem([(66,12),(81,14),(91,23),(103,26)],[4,7,4,1],5,2)
        stem([(47,20),(62,27),(73,27),(81,21)],[4,6,4,1],4.6,1.6)
        stem([(51,-23),(71,-22),(82,-29)],[1,5,1],5,1.1)
        a.oval(sign*58,-4,5.2,5.,5.8,3.6)
        a.oval(sign*87,-18,3.5,3.8,3.7,1.2)
        for h in [-1,1]:
            a.stroke([(-104,36*h),(104,36*h)],1.72,2.9)
    if j%2==0:
        carve.blossom(a,0,0,26.,7.3,4.,9,j*pi*.6+.3)
    else:
        for sign in (-1,1):
            carve.spray(a,sign*1.7,sign*.7,25.,sign*pi*.5,6,3.,7)
        carve.blossom(a,0.,0.,14.4,7.1,4.,7,.21)
    for x in (-91,-70,-46,-26,26,46,70,91):
        a.oval(x,31,1.6,1.7,1.83,2.3)
    a.z[:]=sculpt.smooth(a.z,1)
    a.weather(.54)
    return a.solid(-1,back=11.4,anchor=(0.,0.),scale=235.,base_z=0.)


def frieze(vault,mat):
    parts=[panel(j) for j in range(6)]
    rng=np.random.default_rng(7140)
    for k in range(-25,25):
        v,q,b,d=parts[(k+26)%6]
        angle=(k+.5)*.0615+v[:,0]*.06529
        r=.4118-v[:,1]*rng.uniform(.793,1.019)
        z=-8.254+v[:,2]*1.02+rng.uniform(-.002,.002)
        V=vault(angle,r,z).astype('f')
        relief('池岸 · 缠枝番莲',(V,q,b,d),mat)
