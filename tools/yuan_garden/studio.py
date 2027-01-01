"""Neutral Cycles set, cameras and native file output. No images or Python drivers."""
from math import atan2, asin, pi
from pathlib import Path
import bpy
from .mesh import V, Z, collection
from .surface import node


def start(title, res=(1920,1080)):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    p = bpy.context.preferences
    p.filepaths.file_preview_type = 'NONE'
    p.filepaths.save_version = 0
    s = bpy.context.scene
    s.name = title
    s.unit_settings.system = 'METRIC'
    s.frame_start, s.frame_end = 0,143
    s.render.fps = 24
    s.frame_set(72)
    s.render.engine = 'CYCLES'
    s.render.threads_mode = 'FIXED'
    s.render.threads = 2
    s.render.resolution_x, s.render.resolution_y = res
    s.render.resolution_percentage = 50
    s.render.film_transparent = False
    s.render.image_settings.file_format = 'PNG'
    s.render.image_settings.color_mode = 'RGB'
    s.render.image_settings.color_depth = '8'
    s.render.filepath = '//renders/summer_'
    s.cycles.device = 'CPU'
    s.cycles.samples = 24
    s.cycles.preview_samples = 8
    s.cycles.max_bounces = 6
    s.cycles.diffuse_bounces = 2
    s.cycles.glossy_bounces = 3
    s.cycles.transmission_bounces = 5
    s.cycles.transparent_max_bounces = 7
    s.cycles.sample_clamp_indirect = 3.
    s.cycles.sample_clamp_direct = 20.
    s.cycles.blur_glossy = .65
    s.cycles.use_denoising = True
    s.cycles.use_adaptive_sampling = True
    s.cycles.adaptive_threshold = .04
    s.view_settings.view_transform = 'AgX'
    s.view_settings.look = 'AgX - Medium High Contrast'
    return s


def sunlight(s, c, loc=(-.92,.26,.79), power=7.4, sky=.29, exp=-.28):
    direct = V(loc).normalized()
    s.world = bpy.data.worlds.new('薄霭 · 散射天光')
    s.world.use_nodes = True
    tree = s.world.node_tree
    bg = next(n for n in tree.nodes if n.type == 'BACKGROUND')
    n = node(tree, 'TexSky', -513, 360)
    n.sky_type = 'MULTIPLE_SCATTERING'
    n.sun_disc = False
    n.sun_elevation = asin(direct.z)
    n.sun_rotation = atan2(direct.x, direct.y)
    n.aerosol_density = 1.15
    tree.links.new(n.outputs[0],bg.inputs['Color'])
    bg.inputs['Strength'].default_value = sky
    data = bpy.data.lights.new('斜阳','SUN')
    ob = bpy.data.objects.new('斜阳',data)
    c.objects.link(ob)
    ob.location = direct*7
    ob.rotation_euler = direct.to_track_quat('Z','Y').to_euler()
    data.energy = power
    data.angle = .071
    data.color = (1.,.829,.61)
    s.view_settings.exposure = exp
    return ob


def camera(c, name, eye, target, lens, fstop, focus=None, clip=.001):
    data = bpy.data.cameras.new(name)
    obj = bpy.data.objects.new(name, data)
    c.objects.link(obj)
    obj.location = eye
    direction = V(target)-V(eye)
    obj.rotation_euler = direction.to_track_quat('-Z','Y').to_euler()
    data.lens, data.clip_start, data.clip_end = lens, clip, 500.
    data.display_size = min(.35,max(.025,direction.length*.072))
    data.dof.use_dof = True
    data.dof.focus_distance = (V(focus)-V(eye)).length if focus is not None else direction.length
    data.dof.aperture_fstop = fstop
    data.dof.aperture_blades = 9
    data.dof.aperture_rotation = .36
    data.passepartout_alpha = 1.
    return obj


def stage(s, cam):
    s.camera = cam
    s.frame_set(72)
    bpy.context.view_layer.update()
    target = cam.matrix_world @ V((0.,0.,-cam.data.dof.focus_distance))
    s.cursor.location = target
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type != 'VIEW_3D':
                continue
            space = area.spaces.active
            space.camera = cam
            space.clip_start,space.clip_end = .001,480.
            space.shading.type = 'SOLID'
            space.shading.color_type = 'VERTEX'
            space.shading.light = 'STUDIO'
            space.shading.studio_light = 'paint.sl'
            space.shading.show_cavity = True
            space.shading.cavity_type = 'SCREEN'
            space.shading.show_object_outline = False
            space.overlay.show_overlays = False
            space.show_gizmo = False
            view = space.region_3d
            view.view_distance = cam.data.dof.focus_distance
            view.view_location = target
            view.view_rotation = cam.matrix_world.to_quaternion()
            view.view_perspective = 'CAMERA' if screen.name=='Layout' else 'PERSP'
            view.view_camera_zoom = 9.
            view.view_camera_offset = (0.,0.)
    bpy.context.view_layer.objects.active = cam


def save(path):
    path = Path(path).resolve()
    tmp = path.with_name(path.stem+'.partial.blend')
    if path.suffix.lower() != '.blend' or path.exists() or tmp.exists():
        raise ValueError('请给出未使用的 .blend 文件名')
    path.parent.mkdir(parents=True, exist_ok=True)
    bpy.data.orphans_purge(do_recursive=True)
    assert not bpy.data.libraries
    assert not any(im.source=='FILE' and im.users and not im.packed_files for im in bpy.data.images)
    result = bpy.ops.wm.save_as_mainfile(filepath=str(tmp), check_existing=False, compress=True)
    if 'FINISHED' not in result or not tmp.exists() or path.exists():
        raise OSError('未能安全导出工程')
    tmp.rename(path)
    print('Saved',path.name,path.stat().st_size,flush=True)


def render(s, name, path, width, spp, frame=72):
    s.camera = next(o for o in s.objects if o.type=='CAMERA' and o.name.startswith(name))
    s.frame_set(frame)
    ratio = s.render.resolution_y/s.render.resolution_x
    s.render.resolution_percentage = 100
    s.render.resolution_x, s.render.resolution_y = width, 2*round(width*ratio/2)
    s.cycles.samples = spp
    s.cycles.adaptive_min_samples = min(12,spp)
    s.render.filepath = str(Path(path).resolve())
    print('Testing',s.camera.name,width,spp,frame,flush=True)
    bpy.ops.render.render(write_still=True)
    print('Render done',path,flush=True)


def bounce(c,name,loc,target,size,energy):
    """A broad weak return from the open water, at the scale of the subject."""
    lamp=bpy.data.lights.new(name,'AREA')
    ob=bpy.data.objects.new(name,lamp)
    c.objects.link(ob)
    ob.location=loc
    ob.rotation_euler=(V(target)-V(loc)).to_track_quat('-Z','Y').to_euler()
    lamp.shape='DISK'
    lamp.size=size
    lamp.energy=energy
    lamp.color=(.87,.942,1.)
    ob.visible_camera=False
    return ob
