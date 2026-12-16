"""Shared render and FLIP surface, in metres relative to the pool."""
import bpy,bmesh,numpy as np
from mathutils import Vector

def carve():
    o=bpy.data.objects['Weathered outcrop']
    bpy.context.view_layer.update()
    o.data=o.data.copy()
    bm=bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.subdivide_edges(bm,edges=list(bm.edges),cuts=7,use_grid_fill=True)
    bm.to_mesh(o.data)
    bm.free()
    origin=Vector((0,42.4,-8.62))
    inv=o.matrix_world.inverted()
    v=np.array([tuple(o.matrix_world@p.co-origin) for p in o.data.vertices])
    x,y,z=v.T
    y+=.55*np.clip((y+.86)/1.04,0,1)**2
    top=np.clip((z-.47)/.49,0,1)
    d=np.minimum.reduce([np.hypot(x-a,y-b) for a,b in [(-.18,-1.59),(-.55,.18),(-.07,.39)]])
    free=np.clip((d-.13)/.14,0,1)
    cut=lambda t,w:np.exp(-(t/w)**2)
    ch=.135*cut(x+.53+.09*np.sin(5*y)+.035*np.sin(14*y),.088)+.105*cut(x-.35+.16*np.sin(3*y),.072)+.078*cut(y+1.25+.4*x+.06*np.cos(9*x),.056)
    rough=.054*np.sin(9*x+4*y)*np.cos(7*y)+.027*np.sin(17*y-14*x)+.012*np.sin(41*x+26*y)*np.cos(32*y)+.005*np.sin(77*y+57*x)
    z+=top*free*(rough-.044-ch-.055*np.clip(-y-1,0,1))
    z+=(1-free)*np.maximum(0,1.017-z)*np.clip((z-.68)/.17,0,1)
    x+=free*.028*np.sin(19*y+7*z)*top
    for p,q in zip(o.data.vertices,v):p.co=inv@(Vector(q)+origin)
    o.data.update()
    print('Carved rock',len(v),flush=True)
