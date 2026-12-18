"""Small mid-distance figures. Local +Y is forward, Z is up."""
import bpy
import os
import numpy as np
from dashuifa_v6 import mesh
from opening_v2 import material, curves

def figure(pos,yaw,color,scale=1,boat=False):
    if os.getenv('YMY_V1333'):
        from v1333_people import figure as revised_figure
        return revised_figure(pos,yaw,color,scale,boat)
    human=bool(os.getenv('YMY_V92') or os.getenv('YMY_V1331'))
    fine=bool(os.getenv('YMY_V82'))
    motion=bool(os.getenv('YMY_V83'))
    stride=1 if scale==1 else -1
    before=set(bpy.context.scene.objects)
    cloth=material('Woven silk',color)
    dark=material('Indigo piping',(.016,.023,.036))
    gold=material('Ochre trim',(.44,.23,.068))
    skin=material('Skin',(.42,.188,.093))
    hair=material('Hair',(.012,.008,.006))
    if fine:
        from look_v8 import grain
        grain(cloth,37 if motion else 19,((.42,.39,.34),(1.28,1.19,1.08)),.28 if motion else .58,.00055,(1,1,2))
        cloth.node_tree.nodes.get('Principled BSDF').inputs['Sheen Weight'].default_value=.18
    def tube(mat,pts,r):
        curves('Tailoring',mat,[(np.array(pts),np.broadcast_to(r,len(pts)))])
    def form(mat,levels,pleat=0):
        n=80 if fine else 48
        if fine and mat==cloth and pleat:
            levels=[np.array(a)*(1-t)+np.array(b)*t for a,b in zip(levels,levels[1:])
                    for t in np.linspace(0,1,13,endpoint=False)]+levels[-1:]
        pts=[]
        for z,x,y,w,d in levels:
            for a in np.arange(n)*np.pi*2/n:
                f=1+pleat*np.sin(12*a+z*.7)
                if fine and mat==cloth and pleat:
                    f+=.041*np.sin(7*a+4*z)+.022*np.cos(17*a-3*z)
                    f+=.052*np.exp(-((z-1.04)/.19)**2)*np.sin(63*z+4*np.cos(a))
                    if boat and os.getenv('YMY_V91'):
                        # Folds taper into the belt and stay continuous at the hem.
                        f+=.065*np.clip((.99-z)/.29,0,1)*np.sin(19*a+3*np.sin(2*a)+4*z)
                        if z<.70:f=1+(f-1)*.35
                pts.append((x+w*np.cos(a)*f,y+d*np.sin(a)*f,z))
        faces=[(i,i+1 if i%n<n-1 else i-n+1,i+n+1 if i%n<n-1 else i+1,i+n) for i in range(len(pts)-n)]
        mesh('Silhouette',pts,faces,mat,True)
    def oval(mat,x,y,z,w,d,h):
        form(mat,[(z+h*np.sin(a),x,y,w*np.cos(a),d*np.cos(a)) for a in np.linspace(-1.57,1.57,13)])
    for s in [-1,1]:
        x=s*(.14 if boat else .085)
        y=s*(.18 if boat else .07)
        if fine:
            y=s*(.222 if boat else stride*.092)
        oval(hair,x,y+.044,.044,.056,.134,.045)
        if human and boat:continue
        if fine:
            if boat:
                tube(dark,[(x,y,.05),(x,y,.13),(x,y+.033,.27),(x,y+.064,.445),
                           (x*.70,y*.42,.64),(x*.46,.01,.82)],[.055,.078,.068,.085,.082,.072])
            else:
                tube(dark,[(x,y,.05),(x,y*.68,.18),(x*.75,0,.45)],[.05,.049,.054])
        else:
            tube(dark,[(x,y,.06),(x,y+.052,.46),(x*.7,0,.84)],[.054,.092,.102])
    hem=.65 if boat else .107
    form(cloth,[(hem,0,0,.239,.177),(.87,0,0,.18,.14),(1.03,0,.01,.157,.112),(1.27,0,.034,.209,.126),(1.36,0,.046,.18,.09),(1.41,0,.052,.071,.069)],.045)
    for z,w,d in [(hem,.245,.18),(1.01,.169,.129),(1.37,.105,.09)]:
        form(dark,[(z,0,.02 if z>1 else 0,w,d),(z+.046,0,.02 if z>1 else 0,w,d)])
        if not boat:form(gold,[(z+.014,0,0,w+.002,d+.002),(z+.023,0,0,w+.002,d+.002)])
    oval(skin,0,.053,1.417,.06,.06,.08)
    if human:
        from v92_models import anatomy
        anatomy(boat,skin,dark,hair,oval)
    else:oval(skin,0,.073,1.527,.09,.099,.124)
    oval(hair,0,.038,1.563,.101,.104,.106)
    for s in [-1,1]:
        if not human:oval(skin,s*.09,.069,1.514,.014,.021,.029)
        hand=(.31-s*.107,.33+s*.105,1.15+s*.218) if boat else (s*.025,.218,1.026)
        elbow=(s*.236,.14,1.065+s*.087) if boat else (s*.211,.063,1.025)
        shoulder=(s*.153,.037,1.295)
        if os.getenv('YMY_V1331'):
            from v1331_people import sleeve,hand as detailed_hand
            if boat:
                from v1331_grip import build as pole_hand
                _,wrist=pole_hand(hand,elbow,s,skin)
                def lean_point(point):
                    q=np.array(point,float)
                    if q[1]<.29 and q[2]>.8:q[1]+=.19*(q[2]-.8)*min(1,(.29-q[1])/.14)
                    return q
                sleeve(cloth,lean_point(shoulder),lean_point(elbow),wrist,boat)
            else:
                sleeve(cloth,shoulder,elbow,hand,boat)
                detailed_hand(hand,elbow,s,skin,boat)
        else:
            oval(cloth,*shoulder,.091,.099,.096)
            tube(cloth,[shoulder,elbow,hand],[.092,.084,.054 if boat else .086])
            if motion:
                u=np.linspace(0,1,28)
                arm=np.array(shoulder)+u[:,None]*(np.array(elbow)-shoulder)
                tube(cloth,arm,.098-.009*u+.005*np.sin(28*u))
                oval(cloth,*elbow,.091,.092,.09)
            else:oval(cloth,*elbow,.086,.085,.087)
            if os.getenv('YMY_V1331'):
                from v1331_people import hand as detailed_hand
                detailed_hand(hand,elbow,s,skin,boat)
            else:oval(skin,*hand,.047,.049,.049)
            if fine:
                u=np.linspace(0,1,24)
                sleeve=np.array(elbow)+u[:,None]*(np.array(hand)-elbow)
                tube(cloth,sleeve,.092-(.032 if boat else .005)*u+.005*np.sin(u*34))
                tube(dark,sleeve[-6:-2],.069 if boat else .095)
                tube(gold,sleeve[-5:-3],.071 if boat else .097)
                if boat and not os.getenv('YMY_V1331'):
                    for j in range(4):
                        oval(skin,hand[0]+.032,hand[1]+.012,hand[2]-.027+j*.017,.023,.037,.011)
    if boat:
        if motion:
            # Loose trouser legs, wrapped ankles and double-stitched cuffs.
            for sign in (-1,1):
                x,y=.14*sign,.222*sign
                if not human:tube(dark,[(x,y,.065),(x,y,.16),(x,y+.031,.28),(x,y+.064,.445),(x*.7,y*.42,.64),(x*.46,.01,.82)],[.055,.071,.091,.097,.087,.064])
                for h in (.128,.155,.18):
                    tube(cloth,[(x,y,h),(x,y+.003,h+.012)],.079)
            for h in (.94,.97):
                form(dark,[(h,0,.01,.183,.143),(h+.017,0,.01,.181,.14)])
        straw=material('Rush hat',(.39,.208,.072))
        if fine:
            grain(straw,58,((.32,.26,.18),(1.3,1.28,1.08)),.85,.001)
            for a in np.linspace(0,2*np.pi,104,endpoint=False):
                tube(straw,[(r*np.cos(a),.05+r*np.sin(a),1.711-.48*r) for r in (.03,.15,.31)],.0022)
            for s in (-1,1):
                tube(dark,[(s*.116,.05,1.575),(s*.067,.126,1.433),(0,.141,1.406)],.004)
        form(straw,[(1.544,0,.05,.314,.314),(1.56,0,.05,.31,.31),(1.69,0,.05,.084,.084),(1.71,0,.05,.001,.001)],.015)
        for z in np.arange(1.56,1.69,.015):
            r=.312-(z-1.56)*1.74
            tube(gold,[(r*np.cos(a),.05+r*np.sin(a),z) for a in np.linspace(0,6.284,72)],.003)
        tube(material('Bamboo',(.29,.134,.034)),[(1.025,-.374,-.31),(-.229,.86,2.25)],.019)
        tube(hair,[(0,-.035,1.52),(.026,-.09,1.31),(.01,-.12,1.14)],[.03,.022,.009])
    else:
        if fine:
            for s in (-1,1):
                oval(hair,s*.063,-.019,1.613,.065,.062,.046)
                tube(gold,[(s*.108,-.047,1.626),(s*.118,-.051,1.554)],.003)
                oval(gold,s*.118,-.051,1.548,.007,.007,.012)
                t=np.linspace(0,1,32)
                tube(dark,[(s*(.077+.014*np.sin(6*u)),-.16+.035*u,.57+.46*u) for u in t],.012)
            for a in np.arange(7)*np.pi*2/7:
                oval(gold,.083+.037*np.cos(a),-.072,1.644+.037*np.sin(a),.014,.012,.015)
        oval(hair,0,-.024,1.636,.083,.074,.068)
        tube(gold,[(-.115,-.046,1.64),(.114,-.046,1.655)],.008)
        oval(material('Silk blossom',(.54,.095,.064)),.081,-.05,1.644,.036,.03,.03)
        form(dark,[(1.358,0,.052,.113,.094),(1.43,0,.052,.076,.077)])
    if os.getenv('YMY_V91') or os.getenv('YMY_V1331'):
        from v91_detail import tailoring
        tailoring(boat,tube,oval,dark,gold,cloth,skin,hair)
    if fine:
        # Bend garment and body together, keeping both grips fixed on the pole.
        def pose(v):
            x,y,z=v[:3]
            if boat:
                if z>1.48:
                    v[1]+=.19*(z-.8)
                elif y<.29 and z>.8:
                    v[1]+=.19*(z-.8)*min(1,(.29-y)/.14)
            elif .09<z<.95 and abs(x)>.04:
                v[1]+=stride*.083*np.sin(7*x)*max(0,1-z/.95)
        for o in set(bpy.context.scene.objects)-before:
            if boat and os.getenv('YMY_V1331') and o.name.startswith(('Detailed hand','Detailed continuous sleeve')):continue
            if o.type=='MESH':
                for v in o.data.vertices:pose(v.co)
            elif o.type=='CURVE' and o.data.materials[0].name!='Bamboo':
                for spline in o.data.splines:
                    for v in spline.points:pose(v.co)
    root=bpy.data.objects.new('Boatman' if boat else 'Palace attendant',None)
    for o in set(bpy.context.scene.objects)-before:o.parent=root
    bpy.context.collection.objects.link(root)
    root.location=pos
    root.rotation_euler.z=yaw
    root.scale=(scale,)*3

def people(shot):
    if shot==13:
        figure((-34,-.42,-1.356),1.42,(.105,.284,.243))
        figure((-36.65,.26,-1.356),1.78,(.441,.185,.124),.966)
    if shot==16:
        figure((-3.75+1.41*np.sin(1.06),8.6+1.41*np.cos(1.06),-.836),-1.06,(.045,.105,.16),1,True)
