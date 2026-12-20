"""Second V13.52 asset pass. All lengths are metres; geometry stays in scene space."""
import bpy
import numpy as np


def boughs(scene, pos, h, theta):
    from v1351_garden import surface
    rng = np.random.default_rng(5213)
    wood = surface('Old bough', (.018,.012,.008), (.104,.071,.038), 9)
    greens = [surface('Needles', np.array(c)*.48, c, 5) for c in
              [(.042,.085,.029), (.086,.148,.043), (.14,.19,.065)]]
    verts, faces, ids = [], [], []
    def limb(path, radius):
        start = len(verts)
        for j, (point, tangent) in enumerate(zip(path, np.gradient(path, axis=0))):
            tangent /= np.linalg.norm(tangent)
            a = np.cross(tangent, [0,0,1])
            a /= np.linalg.norm(a)
            b = np.cross(tangent, a)
            for k in range(8):
                angle = k*np.pi/4
                verts.append(point+radius[j]*(a*np.cos(angle)+b*np.sin(angle)))
                if j:
                    i = start+j*8+k
                    n = start+j*8+(k+1)%8
                    faces.append((i-8,n-8,n,i)); ids.append(0)
    def spray(origin, direction):
        tip = origin+direction
        limb(np.array([origin,tip]), [.004,.001])
        shade = rng.choice([1,2,3],p=[.4,.47,.13])
        for t in np.linspace(.05,1,28):
            p = origin+t*direction
            a = rng.uniform(0,2*np.pi)
            d = np.array([np.cos(a),np.sin(a),rng.uniform(-.3,1.2)])
            q = p+.21*direction+d*rng.uniform(.032,.086)
            w = np.array([-d[1],d[0],0])*.006
            i = len(verts)
            verts.extend([p,(p+q)*.5+w,q,(p+q)*.5-w])
            faces.append((i,i+1,i+2,i+3)); ids.append(shade)
    base = np.array([pos[0],-pos[2],h])
    for z,az,length in [(2.85,1.38,1.37),(3.34,2.57,1.66),(3.72,-1.45,1.23),(4.04,.68,1.88)]:
        center = base+[.21*np.sin(.88*z)+.042*z,.0,z]
        center += .15*np.sin(.65*z)*np.array([-np.sin(theta),np.cos(theta),0])
        d = np.array([np.cos(az),np.sin(az),0])
        side = np.cross([0,0,1],d)
        t = np.linspace(0,1,14)
        path = center+length*t[:,None]*d+np.outer(.09*np.sin(t*7),side)
        path[:,2] += .23*t+.085*np.sin(t*8)+.24*t**4
        limb(path,.066*(1-t)**1.5+.006)
        for j in range(4,14):
            p = path[j]
            twig = d*.19+(-1)**j*side*rng.uniform(.21,.49)+[0,0,rng.uniform(.08,.31)]
            limb(np.array([p,p+.5*twig-[0,0,.04],p+twig]),[.017,.009,.003])
            for k in range(9):
                spray(p+twig*(.32+.085*k),twig*.22+side*(-1)**k*.135+[0,0,rng.uniform(.045,.16)])
    mesh = bpy.data.meshes.new('Pine lateral branches')
    mesh.from_pydata(verts,[],faces)
    for m in [wood,*greens]:mesh.materials.append(m)
    mesh.polygons.foreach_set('material_index',np.asarray(ids,'i'))
    scene.collection.objects.link(bpy.data.objects.new(mesh.name,mesh))


def understory(side, height, add, leaves):
    # Low, arching rosettes fill gaps between upright sedges, in the same soil bed.
    rng = np.random.default_rng(5210+side)
    x,y = rng.uniform(43.14,58.86,16000),rng.uniform(20.14,30.86,16000)
    mask = np.cos(.94*x+np.sin(y*1.7))+np.sin(1.74*y+.34*x)
    keep = rng.random(len(x)) < np.clip(.55+.34*mask,.14,.97)
    x,y=x[keep],y[keep]
    p=np.repeat(np.column_stack((x,side*y,height(x,y)-.009)),5,axis=0)
    a=np.arange(len(p))*2.4+rng.uniform(-.35,.35,len(p))
    d=np.column_stack((np.cos(a),np.sin(a),np.zeros(len(a))))
    w=np.column_stack((-d[:,1],d[:,0],d[:,2]))*rng.uniform(.009,.024,(len(p),1))
    size=rng.uniform(.065,.175,(len(p),1))
    middle=p+size*(.53*d+[0,0,.61])
    end=p+size*(d+[0,0,.31])
    verts=np.stack([p,middle-w,middle+[0,0,.006],middle+w,end],axis=1)
    faces=np.arange(len(p))[:,None,None]*5+np.array([[0,1,2],[0,2,3],[1,4,2],[2,4,3]])
    mesh=add('Low folded groundcover',verts.reshape(-1,3).tolist(),faces.reshape(-1,3).tolist(),leaves)
    mesh.polygons.foreach_set('material_index',np.repeat(rng.choice(3,len(x),p=[.42,.51,.07]),20).astype('i'))


def tailor(obj, p, weights, refit=False):
    # Sculpt the rest pose before applying the existing arm and pole rig.
    x,y,z=p.T.copy()
    if obj.get('actor_role') == 'coat':
        back=np.clip((.09-y)/.12,0,1)
        if refit:
            # Restrict folds to either side of the fitted belt.
            waist=np.exp(-((z-.89)/.077)**2)*np.clip((.98-z)/.055,0,1)**2
            shoulder=.006*np.exp(-((z-1.19)/.13)**2)*np.clip((z-1.045)/.055,0,1)
            depth,fine=.007,.002
        else:
            waist=np.exp(-((z-.935)/.145)**2)
            shoulder=.011*np.exp(-((z-1.19)/.16)**2)
            depth,fine=.012,.005
        fold=depth*np.sin(z*68+x*22+1.3*np.sin(x*23))+fine*np.sin(z*109-x*14)
        p[:,1]-=back*(waist*fold+shoulder*np.sin(49*x+16*z))
        if weights is not None:
            elbow=np.sin(np.pi*np.clip(weights,0,1))**2
            amp=.004*np.clip((np.abs(x)-.16)/.08,0,1) if refit else .012
            crease=amp*elbow*np.sin(78*y+44*z+15*x)
            p[:,2]+=crease
            p[:,0]+=crease*np.sign(x)*.66
    elif obj.name.startswith('Actor loose trousers'):
        knee=np.exp(-((z-.42)/.11)**2)
        amp,freq=(.003,60) if refit else (.008,79)
        p[:,1]+=amp*knee*np.sin(freq*z+18*x)
    elif obj.type=='MESH' and obj.data.materials and obj.data.materials[0].name.startswith('Actor straw'):
        a=np.arctan2(y-.19,x)
        p[:,2]+=(.008*np.sin(3*a)+.005*np.sin(7*a+.5))*np.clip(np.hypot(x,y-.19)/.25,0,1)**2
