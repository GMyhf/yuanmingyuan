"""Rest-space clothing and grip changes; no camera or foot trajectory edits."""
import numpy as np
from v1331_grip import AXIS, POLE_A


def ease(t):
    t = np.clip(t, 0, 1)
    return t*t*(3-2*t)


def fit(obj, p, shot, second):
    x,y,z = p.T.copy()
    role = obj.get('actor_role')
    if shot == 16:
        if obj.name.startswith('Actor anatomical head'):
            # The base of the continuous HM08 neck includes the shoulder roots.
            # Tuck these under the tunic without pulling the jaw or the ear.
            w = ease((1.444-z)/.047)
            p[:,0] *= 1-.38*w
            p[:,1] += (.161-y)*.42*w
            p[:,2] -= .019*w
        if role == 'grip':
            d = p-POLE_A
            radial = d-np.outer(d@AXIS,AXIS)
            radius = np.linalg.norm(radial,axis=1)
            # Build palm thickness around the wrist ray, keeping contact unchanged.
            ray = radial[radius>.085].mean(0)
            ray /= np.linalg.norm(ray)
            across = np.cross(AXIS,ray)
            w = ease((radius-.038)/.022)*ease((.126-radius)/.027)
            p += np.outer(w*(.54*(radial@across)+.003),across)
            attr = obj.data.color_attributes['BoatSkin']
            colors = np.empty((len(p),4),'f')
            attr.data.foreach_get('color',colors.ravel())
            colors[:,:3] *= (np.array([.84,.79,.74])+.08*w[:,None])
            attr.data.foreach_set('color',colors.ravel())
        if role == 'coat':
            # Two compression folds on the inside of the loaded sleeve.
            w = ease((abs(x)-.115)/.085)*ease((z-.94)/.12)*ease((1.37-z)/.11)
            u = z+.32*(y-.27)
            fold = .007*np.exp(-((u-1.165)/.022)**2)-.005*np.exp(-((u-1.203)/.018)**2)
            p[:,0] += np.sign(x)*fold*w
    elif role == 'coat':
        # Drop the outer shoulder, taper the waist and break bilateral symmetry.
        arm = ease((abs(x)-.135)/.095)*ease((z-1.05)/.19)
        p[:,2] -= arm*(.029+.009*np.sign(x)*(-1 if second else 1))
        back = ease((-y+.02)/.10)*ease((z-1.01)/.10)*ease((1.39-z)/.09)
        p[:,1] += .009*back*np.sin(49*z+14*abs(x)+second)
        p[:,0] *= 1-.055*ease((z-1.025)/.095)*ease((1.35-z)/.15)


def walk(q, phase, second):
    x,y,z = q.T.copy()
    w = ease((z-.96)/.37)
    a = (.082 if second else .105)*w*np.cos(phase-.23)
    q[:,0] = x*np.cos(a)-y*np.sin(a)
    q[:,1] = y*np.cos(a)+x*np.sin(a)
    q[:,2] += .048*x*w*np.sin(phase)
