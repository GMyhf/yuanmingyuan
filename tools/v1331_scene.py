"""Targeted fixes after the user's V13.30 review, gated by YMY_V1331."""
from pathlib import Path
import os,math,json
import bpy,numpy as np
from mathutils import Vector
from v1328_scene import box,curve,material

def study(scene):
    wood=bpy.data.materials['Rosewood']
    old=[o for o in scene.objects if o.type=='MESH' and abs(o.location.x+3.2)<.02 and o.data.materials and o.data.materials[0]==wood]
    for o in old:bpy.data.objects.remove(o,do_unlink=True)
    from study_view import landscape
    previous=os.environ.get('YMY_V81');os.environ['YMY_V81']='1'
    try:landscape(lambda loc,size,mat,bevel=0:box('V1331 window surround',loc,size,mat,bevel),wood,material)
    finally:
        if previous is None:os.environ.pop('YMY_V81',None)
        else:os.environ['YMY_V81']=previous
    leaves=[]
    for side in (-1,1):
        hinge=bpy.data.objects.new('V1331 hinged casement',None);scene.collection.objects.link(hinge);hinge.location=(-3.2,side*1.28,0)
        dy=-side*1.28
        def rail(loc,size):
            o=box('V1331 casement lattice',loc,size,wood,.004);o.parent=hinge
        for y in (0,dy):rail((0,y,1.96),(.065,.055,1.67))
        for z in (1.125,2.795):rail((0,dy/2,z),(.065,1.28,.055))
        for j in range(1,6):rail((0,dy*j/6,1.96),(.027,.019,1.62))
        for j in range(1,7):rail((0,dy/2,1.125+j*1.67/7),(.027,1.24,.019))
        leaves.append((side,hinge))
    # Open both side bays as well: the visible bay changes across the camera path.
    for o in list(scene.objects):
        if o.name.startswith('V1331 window surround') and 1.29<abs(o.location.y)<2.80 and o.dimensions.x<.10:
            bpy.data.objects.remove(o,do_unlink=True)
    for side in (-1,1):
        hinge=bpy.data.objects.new('V1331 side window casement',None);scene.collection.objects.link(hinge);hinge.location=(-3.2,side*2.85,0)
        dy=-side*1.57
        def side_rail(loc,size):
            o=box('V1331 side casement lattice',loc,size,wood,.004);o.parent=hinge
        for y in (0,dy):side_rail((0,y,2.115),(.065,.055,2.07))
        for z in (1.08,3.15):side_rail((0,dy/2,z),(.065,1.57,.055))
        for j in range(1,7):side_rail((0,dy*j/7,2.115),(.027,.019,2.02))
        for j in range(1,8):side_rail((0,dy/2,1.08+j*2.07/8),(.027,1.52,.019))
        leaves.append((side,hinge))
    # Replace the three-box chair and move it clear of the wall painting.
    anchors=[(1.31,.52),(1.6,1.03),(1.53,1.19)];removed=0
    for o in list(scene.objects):
        if o.type=='MESH' and abs(o.location.x)<.01 and any(abs(o.location.y-y)<.01 and abs(o.location.z-z)<.01 for y,z in anchors):
            bpy.data.objects.remove(o,do_unlink=True);removed+=1
    assert removed==3,('unexpected chair identification',removed)
    chair=bpy.data.objects.new('V1331 side chair',None);scene.collection.objects.link(chair);chair.location=(1.72,1.35,0);chair.rotation_euler.z=-.18
    def part(o):o.parent=chair;return o
    part(box('V1331 chair seat',(0,0,.50),(.64,.55,.055),wood,.012))
    for x in (-.27,.27):
        for y in (-.22,.22):part(curve('V1331 chair leg',np.array([[x*1.05,y*1.05,.025],[x,y,.49]]),.025,wood))
        part(curve('V1331 chair back post',np.array([[x,.22,.49],[x,.23,.9],[x*.95,.25,1.17]]),.021,wood))
        part(curve('V1331 chair lower stretcher',np.array([[x,-.22,.16],[x,.22,.16]]),.012,wood))
    t=np.linspace(-1,1,35);part(curve('V1331 chair curved rail',np.column_stack((.26*t,.25+.035*(1-t*t),1.17+.045*(1-t*t))),.023,wood))
    part(curve('V1331 chair narrow back splat',np.array([[0,.22,.53],[0,.25,.75],[0,.22,.98],[0,.28,1.20]]),.042,wood))
    print('V1331_STUDY',len(old),'old bars removed;',len(leaves),'hinged casements; chair moved',flush=True)
    return leaves

def setup(scene,cam,shot,sun):
    from v1331_vegetation import build,ground
    vegetation=build(scene,shot);ground(scene,shot)
    # Sampling test is separate from layout/geometry repair; no post-process deflicker.
    if shot in (8,5):
        scene.cycles.sample_clamp_indirect=3.0
        scene.cycles.blur_glossy=1.5
        scene.cycles.filter_width=1.8
        scene.cycles.adaptive_threshold=.004
        scene.cycles.adaptive_min_samples=32
        scene.cycles.caustics_reflective=False;scene.cycles.caustics_refractive=False
        for m in bpy.data.materials:
            if not m.use_nodes:continue
            bs=m.node_tree.nodes.get('Principled BSDF')
            if not bs:continue
            family=m.get('family')
            if family in ('leaf','paving','glaze'):
                bs.inputs['Roughness'].default_value=max(bs.inputs['Roughness'].default_value,.8 if family=='leaf' else .82 if family=='paving' else .48)
                bs.inputs['Specular IOR Level'].default_value=.25 if family!='glaze' else .3
            if family=='paving':
                for n in m.node_tree.nodes:
                    if n.type=='BUMP':n.inputs['Distance'].default_value=min(.0015,n.inputs['Distance'].default_value)
    if shot in (13,16):
        for m in bpy.data.materials:
            if not m.use_nodes:continue
            bs=m.node_tree.nodes.get('Principled BSDF')
            if not bs:continue
            if m.name.startswith('Skin'):
                bs.inputs['Base Color'].default_value=(.32,.20,.135,1);bs.inputs['Roughness'].default_value=.6;bs.inputs['Subsurface Weight'].default_value=.04
    leaves=study(scene) if shot in (91,92) else []
    if shot in (91,92):
        for obj in scene.objects:
            if obj.type=='LIGHT':obj.visible_camera=False
        for mat in bpy.data.materials:
            if mat.use_nodes and mat.name.startswith(('Shore leaves','Ridge')):
                bs=mat.node_tree.nodes.get('Principled BSDF')
                if bs:bs.inputs['Emission Strength'].default_value*=.25
    aerial_lens=cam.data.lens*1.22*1.22 if shot==11 else None
    def update(f):
        stats={'shot':shot,'frame':f}
        if leaves:
            clock=f if shot==91 else f+209
            u=float(np.clip((clock-6)/54,0,1));u=u*u*(3-2*u)
            for side,o in leaves:o.rotation_euler.z=-side*math.radians(65)*u
            stats.update(window_angle_degrees=65*u,chair_offset=[1.72,1.35,0])
        if shot==11:
            cam.data.lens=aerial_lens
            stats['aerial_lens_mm']=aerial_lens
        if shot==91:
            t=f/209;u=t*t*(3-2*t)
            cam.location=(1.4-.9*u,-4.4+.85*u,1.85)
            cam.rotation_euler=(Vector((-.25,.65,1.70))-cam.location).to_track_quat('-Z','Y').to_euler();cam.data.lens=30
        folder=Path(os.environ['YMY_V83'])/str(scene.render.resolution_x)/str(shot);folder.mkdir(parents=True,exist_ok=True)
        (folder/f'{f:04}.v1331.json').write_text(json.dumps(stats))
    return update
