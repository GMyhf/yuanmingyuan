"""Local shot-10 adjustments. All coordinates are those of the appended 8.blend."""
import os
import bpy
from mathutils import Vector


def sky(scene):
    """Keep the lighting HDR. Reveal more of its cloud structure to the lens."""
    world=scene.world
    if not world or not world.node_tree:
        return
    bg=next((n for n in world.node_tree.nodes if n.type=='BACKGROUND'),None)
    if not bg or not bg.inputs['Color'].is_linked:
        return
    ray=bg.inputs['Color'].links[0].from_node
    if ray.type!='MIX_RGB' or not ray.inputs[0].is_linked or ray.inputs[0].links[0].from_node.type!='LIGHT_PATH':
        return
    if not ray.inputs[2].is_linked:
        return
    mix=ray.inputs[2].links[0].from_node
    if mix.type!='MIX_RGB' or not mix.inputs[2].is_linked:
        return
    ramp=mix.inputs[2].links[0].from_node
    if ramp.type!='VALTORGB':
        return
    mix.inputs[0].default_value=.252
    mix.label='薄霭 · 保留原环境云层'
    lo,hi=ramp.color_ramp.elements
    lo.position,lo.color=.003,(1.47,1.47,1.38,1.)
    hi.position,hi.color=.284,(.45,.662,1.02,1.)
    bg.inputs['Strength'].default_value*=1.094
    for o in scene.objects:
        if o.type=='LIGHT' and o.data.type=='SUN':
            o.data.angle=.043
    scene['HY10_sky']='原环境光云层 · 侧光'


def grove(scene):
    """Reopen the roof silhouette. Keep each trunk's base at ground level."""
    bpy.context.view_layer.update()
    for ob in list(scene.objects):
        if not ob.name.startswith('HY10 canopy'):
            continue
        bounds=[ob.matrix_world@Vector(c) for c in ob.bound_box]
        x,y,z=tuple(sum(bounds,Vector())/8.)
        if x<1:
            continue
        side=1. if y>=0 else -1.
        # Fixed metre positions for the set extension, never the scans themselves.
        if x>70:
            scale=.781 if abs(y)>23 else .738
            dx,dy=1.,2.65*side
        elif abs(y)<20 and x<41:
            scale=.967
            dx,dy=0.,1.47*side
        else:
            scale=1.
            dx,dy=0.,.81*side
        tr=ob.matrix_world.copy()
        origin=Vector((x,y,min(p.z for p in bounds)))
        tr.translation=origin+(tr.translation-origin)*scale+Vector((dx,dy,0))
        for j in range(3):
            for k in range(3):
                tr[j][k]*=scale
        ob.matrix_world=tr
    scene['HY10_grove']=True


def near_only(scene):
    """Optional workstation optimisation. Retain site terrain and local surroundings."""
    if os.getenv('HY10_LOCAL')!='1':
        return
    # Compact acceleration structure, with original image and mesh detail.
    # Available on the 5.2.5 CPU renderer. No change to global preferences.
    if hasattr(scene.cycles,'debug_use_compact_bvh'):
        scene.cycles.debug_use_compact_bvh=True
    count=0
    bpy.context.view_layer.update()
    for ob in list(scene.objects):
        if ob.hide_render or ob.type!='MESH' or not ob.name.startswith('Garden.'):
            continue
        k=ob.name[7:]
        if not k.isdigit() or int(k) in (1,4,50,51,52,53,54,55,56,57,58,59,60,61,62,63,64,296):
            continue
        corners=[ob.matrix_world@Vector(c) for c in ob.bound_box]
        dx=max(0.,min(v.x for v in corners)-55.,55.-max(v.x for v in corners))
        dy=max(0.,min(v.y for v in corners),-max(v.y for v in corners))
        if dx*dx+dy*dy>68.**2:
            count+=len(ob.data.polygons)
            ob.hide_render=True
    scene['HY10_site_faces_skipped']=count
    print('HY10 Local camera range, site faces omitted',count,flush=True)
