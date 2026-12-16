"""Four interpretive studies. See refs/V10.md for evidence and uncertainties."""
import numpy as np
from opening_v2 import curves,material
from dashuifa_v6 import lathe,block,mesh

def crest():
    # ref9: paired urn finials, scrolled shoulders and pierced crown above the shell.
    stone=material('Relief crest',(.68,.596,.47))
    for s in (-1,1):
        verts=[]
        for q in np.linspace(0,1,64):
            x=s*(.22+2.84*q)
            z=4.55-2.91*q+.36*np.sin(2*np.pi*q)
            verts.extend([(x,53.18,z),(x,53.18,1.45)])
        obj=mesh('Carved shoulders',verts,[(i,i+1,i+3,i+2) for i in range(0,126,2)],stone)
        obj.modifiers.new('Stone depth','SOLIDIFY').thickness=.24
    paths=[]
    t=np.linspace(0,1,85)
    a=t*2*np.pi
    def line(x,y,z,r):
        paths.append((np.column_stack(np.broadcast_arrays(x,y,z)),np.broadcast_to(r,t.shape)))
    for s in (-1,1):
        x=s*5.66
        lathe(x,53.8,[(3.75,.27),(3.96,.36),(4.07,.34),(4.45,.18),(4.71,.37),
                     (4.85,.29),(5.11,.44),(5.29,.39),(5.34,.22),(5.58,.04)],stone)
        for side in (-1,1):
            line(x+side*(.22+.32*np.sin(t*np.pi)),53.66,4.49+.76*t,.054)
        for scale in (1,1.09):
            ang=2.9*np.pi*t
            r=.045+.53*t
            line(s*(1.12+r*np.cos(ang))*scale,52.94,3.94+r*np.sin(ang),.068)
            line(s*(.22+2.84*t)*scale,53.15,4.55-2.91*t+.36*np.sin(2*np.pi*t),.088)
        for j in range(12):
            q=(j+.5)/12
            line(s*(.22+2.84*q+.112*np.cos(a)),53.03,4.55-2.91*q+.36*np.sin(2*np.pi*q)+.14*np.sin(a),.031)
        for k in range(6):
            x=s*(.23+k*.15)
            line(x+.16*np.sin(a),53.08,4.46+.52*np.sin(k*.55)+.35*np.cos(a),.058)
    for j in range(12):
        b=j*np.pi/6
        r=.32+.29*np.cos(a)
        line(r*np.cos(b)-.11*np.sin(a)*np.sin(b),52.93,4.95+r*np.sin(b)+.11*np.sin(a)*np.cos(b),.055)
    curves('Pierced crest and scrolls',stone,paths)

def clock():
    # West facade in shot 8 local coordinates, base elevation 4.43-3.11-17.
    stone=material('Relief tazza',(.56,.49,.39))
    x=40.1
    h=-15.68
    lathe(x,0,[(h+1.94,1.41),(h+2.05,1.72),(h+2.13,1.71),(h+2.18,1.46),
               (h+2.25,1.48),(h+2.31,1.57),(h+2.37,1.51),(h+2.4,1.34),(h+2.22,.01)],stone,96)
    lathe(x,0,[(h+2.19,.43),(h+2.41,.44),(h+2.6,.22),(h+2.72,.31),(h+2.84,.17)],stone)
    rim=[];water=[]
    t=np.linspace(0,1,55)
    for a in np.arange(48)*np.pi/24:
        d=np.array([np.cos(a),np.sin(a),0])
        p=np.array([x,0,h+1.96])+d*(1.63+.074*np.sin(np.pi*t[:,None]))
        p[:,2]+=.34*t
        rim.append((p,.02+.036*np.sin(t*np.pi)))
        if np.cos(a)>.13:
            p=np.array([x,0,h+2.37])+d*(1.56+.68*t[:,None])
            p[:,2]-=2.79*t*t
            water.append((p,.017*(1-.64*t)))
    for j in range(13):
        a=j*2.4
        r=.035+.65*t*t
        p=np.stack([x+r*np.sin(a),r*np.cos(a),h+2.83+(2.6+.5*np.cos(a))*4*t*(1-t)-.61*t],1)
        water.append((p,.032*(1-.78*t)))
    for j in range(-9,10):
        p=np.stack([53.18-1.56*t,j*(.038+.057*t),h+1.57-1.36*t*t],1)
        water.append((p,.022*(1-.56*t)))
    curves('Fluted fountain rim',stone,rim)
    m=material('Aerated water',(.52,.69,.75))
    bs=m.node_tree.nodes.get('Principled BSDF')
    bs.inputs['Transmission Weight'].default_value=.55
    bs.inputs['IOR'].default_value=1.333
    curves('Central jet and shell overflow',m,water)

def hills(z,y,t,d):
    # Lower, broken skyline and broad water between wooded peninsulas.
    if d>=46:
        z*=.44+.2*np.exp(-((y-.18)/.16)**2)
        z+=max(0,d-50)*.039*(1-t*t)*np.exp(-((y-.18)/.095)**2)
    else:
        z-=.46*np.exp(-((y-(.07 if d==17 else .21))/.115)**2)

def tiles(name):
    return {'green':(.065,.185,.105),'blue':(.041,.091,.188),'purple':(.122,.075,.113),
            'grey':(.123,.138,.139),'greyDark':(.067,.081,.086),'yellow':(.43,.214,.042)}[name.split('-')[1]]
