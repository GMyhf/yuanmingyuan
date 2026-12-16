"""Interpretive carving within the existing pier medallions, not survey data."""
import bpy
import numpy as np
from dashuifa_v6 import mesh
from look_v8 import grain

def anatomy(p,bell):
    # Coordinates of the local SDF in src/sculpt/animals.js, before posing.
    x,y,z=p.T
    neck=bell(.455,1.13,.092,.155,-.60)
    tendon=bell(.506,1.12,.027,.143,-.60)
    scapula=bell(.272,.90,.053,.128,.43)
    triceps=bell(.218,.77,.043,.10,-.24)
    x*=1-.13*neck+.105*tendon+.087*scapula-.066*triceps
    y+=.026*bell(-.17,.718,.146,.069)-.015*bell(.30,.71,.108,.076)
    # Different carpal landmarks on the planted and lifted forelegs.
    for side,height,depth in [(-1,.33,.27),(1,.53,.47)]:
        w=bell(depth,height,.054,.038)*(side*x>0)
        x+=side*.006*w
        z+=.008*w
    return p

def carving():
    ivory=bpy.data.materials['Relief pale']
    verts=[];faces=[]
    # A folded central vein and rolled margins cast real side shadows.
    u,v=np.meshgrid(np.linspace(0,1,21),np.linspace(-1,1,11),indexing='ij')
    relief=np.sin(np.pi*u)**.72
    for side in (-1,1):
        for z,r,y in [(2.43,.33,52.97),(-1,.21,52.67),(-3.2,.21,52.67),(-5.3,.21,52.67)]:
            for angle in np.arange(8)*np.pi/4:
                d=r*(.08+.91*u)
                w=r*.209*relief*v
                h=r*relief*(.29-.13*v*v+.088*np.exp(-32*v*v))
                pts=np.stack([side*5.66+d*np.cos(angle)-w*np.sin(angle),
                              y-h,z+d*np.sin(angle)+w*np.cos(angle)],2)
                k=len(verts)
                verts.extend(pts.reshape(-1,3).tolist())
                for j in range(20):
                    for l in range(10):
                        a=k+j*11+l
                        faces.append((a,a+11,a+12,a+1))
    mesh('Fluted stone florets',verts,faces,ivory,True)
    return len(faces)

def refine(scene,sun):
    count=carving()
    for m in bpy.data.materials:
        if not m.name.startswith(('Relief','Pale carving')) or m.name.startswith('Relief wet rock'):continue
        # Fine mineral pits and long rain washes, shared across adjacent stones.
        grain(m,1.9,((.50,.48,.41),(1.09,1.07,1.03)),.46,.002,(2.6,2.6,.34))
        grain(m,23,((.54,.52,.47),(1.13,1.12,1.09)),.35,.0016)
    stag=bpy.data.objects['Stag']
    sub=stag.modifiers.new('Cast bronze finish','SUBSURF')
    sub.render_levels=1
    sub.levels=1
    sun.rotation_euler=(.91,-.69,-.41)
    sun.data.energy=4.55
    sun.data.angle=.065
    sun.data.color=(1,.902,.79)
    scene.world.node_tree.nodes['Background'].inputs[1].default_value=.61
    print('V109 relief quads',count,'stag triangles',len(stag.data.polygons),flush=True)
