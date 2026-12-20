"""Rest-space adjustments for the two walking figures and the boatman."""
import numpy as np
from mathutils import Vector
from v1331_grip import AXIS, POLE_A


FINAL=False

def ease(u):
    t=np.clip(u,0,1)
    return t*t*(3-2*t)


def setup(root,boat):
    # A small warm reflection under the hat, fixed to the actor.
    for o in root.children:
        if o.type=='LIGHT' and boat:
            o.location=(.52,.58,1.39)
            o.rotation_euler=(Vector((0,.19,1.5))-o.location).to_track_quat('-Z','Y').to_euler()
            o.data.energy=1.85 if FINAL else 5.4
            o.data.size=.6
    mats={o.data.materials[0] for o in root.children if o.type=='MESH' and o.data.materials}
    for m in mats:
        bs=m.node_tree.nodes.get('Principled BSDF')
        if not bs:continue
        if m.name.startswith('Actor woven cloth'):
            bs.inputs['Sheen Weight'].default_value=.17
            for n in m.node_tree.nodes:
                if n.type=='VALTORGB':
                    lo,hi=n.color_ramp.elements
                    a,b=np.array(lo.color),np.array(hi.color)
                    lo.color=.73*a+.27*b
                    hi.color=.27*a+.73*b
        if m.name.startswith('Actor skin') and boat:
            bs.inputs['Roughness'].default_value=.53
            bs.inputs['Subsurface Weight'].default_value=.085


def fingers(p):
    # Preserve the radial distance to the pole. Curl fingertips at different
    # angles and fan the four fingers along the pole from their shared palm.
    assert len(p)==(28+4*(40+12)+30)*16
    for j in range(4):
        i=(28+52*j)*16
        rows=p[i:i+40*16].reshape(40,16,3)
        t=np.linspace(0,1,40)[:,None,None]
        angle=ease(t)*(-.37,.035,.16,-.14)[j]
        d=rows-POLE_A
        v=d-AXIS*(d@AXIS)[:,:,None]
        shift=(j-1.5)*.0022*ease(t*3)+(.0035,-.001,.001,-.002)[j]*np.sin(np.pi*t)
        rows+=v*(np.cos(angle)-1)+np.cross(AXIS,v)*np.sin(angle)+shift*AXIS


def sculpt(o,p,boat,second,weights):
    name=o.name
    x,y,z=p.T.copy()
    if o.get('actor_role')=='grip':
        fingers(p)
        return
    if o.get('actor_role') in ('leg','foot','pole'):return
    if name.startswith('Actor sash knot'):
        p[:,1]+=.016 if boat else .014
    if name.startswith('Actor draped sash end'):
        t=np.linspace(0,1,len(p)//2).repeat(2)
        # Show the fabric's width from the side instead of two edge-on lines.
        side=np.sign(x[-1]+.045)
        edge=np.tile([-1,1],len(p)//2)
        p[:,1]+=(.021 if boat else .016)*(1-t)**2
        if boat:
            p[:,1]+=.011*edge*np.sin(.7+2*t)+.005*np.sin(6*t+side)*t
            if FINAL:p[:,1]+=.014*np.sin(t*np.pi)
        else:
            p[:,0]+=.008*edge+.013*np.sin(5*t+side)*t
            p[:,2]+=.056*(side>0)*t
    if name.startswith(('Actor anatomical head','Actor fitted scalp','Actor brow','Actor iris','Actor eye globe','Actor hair bun','Actor hair pin','Actor side hair roll')):
        cy=.065+(.16*(z-.8) if boat else 0)
        angle=(-.22 if boat else (.13 if second else -.07))*ease((z-1.425)/.07)
        p[:,0]=x*np.cos(angle)-(y-cy)*np.sin(angle)
        p[:,1]=cy+x*np.sin(angle)+(y-cy)*np.cos(angle)
        if name.startswith('Actor anatomical head'):
            # Blend the nape into the neck instead of a horizontal cut.
            back=ease((cy-.024-y)/.052)*ease((1.51-z)/.065)
            p[:,1]+=.029*back
            p[:,2]+=.013*back
        if name.startswith('Actor hair bun') and second:
            p[:,2]+=.018
            p[:,0]*=.85
        return
    if boat:
        if o.get('actor_role')=='coat':
            # Ease the upper sleeve into the elbow, keep the wrist binding fixed.
            if weights is not None:
                upper=ease((abs(x)-.135)/.085)*ease((z-.9)/.14)*ease((1.38-z)/.08)
                upper*=1-ease((weights-.34)/.52)
                p[:,0]-=.023*np.sign(x)*upper
                p[:,2]+=.012*upper*np.tanh((1.19-z)*24)
            p[:,1]-=.004*np.exp(-((z-1.14)/.09)**2)*np.sin(54*z+12*x)*ease((.09-y)/.12)
        return
    if o.get('actor_role')=='coat':
        # Narrow the silhouette above the belt only. Add long folds between
        # belt and hem, leaving the existing clearance envelope intact.
        arm=ease((abs(x)-.11)/.12)*ease((z-.92)/.17)
        p[:,0]*=1-(.115 if second else .083)*arm
        p[:,2]-=arm*(.019 if second else .012)*ease((z-1.18)/.16)
        if FINAL:
            # Round the projecting sleeve caps. The high point of each original
            # sleeve sits ~6 cm above the continuation of the shoulder line.
            span=np.clip((np.abs(x)-.146)/.115,0,1)
            p[:,2]-=.069*span**1.65*ease((z-1.145)/.165)
            p[:,1]-=.01*arm*ease((z-1.18)/.13)*ease((.06-y)/.09)
        a=np.arctan2(y,x)
        drape=ease((z-.21)/.16)*ease((.975-z)/.15)
        fold=.009*drape*(.63*np.cos(14*a+2*z)+.37*np.cos(21*a-3*z))
        p[:,0]+=fold*np.cos(a)
        p[:,1]+=fold*np.sin(a)
    if name.startswith('Actor fitted sash'):
        p[:,2]=1.003+(z-1.003)*1.31
