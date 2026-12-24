"""Print saved look settings for the current Blender frame without rendering or saving."""
import json
from collections import Counter

import bpy


def camera_settings(obj):
    if obj is None or obj.type != 'CAMERA':
        return None
    data = obj.data
    result = dict(name=obj.name, type=data.type)
    if data.type == 'PERSP':
        result.update(lens_mm=data.lens, sensor_width_mm=data.sensor_width,
                      sensor_height_mm=data.sensor_height, sensor_fit=data.sensor_fit)
    elif data.type == 'ORTHO':
        result['ortho_scale'] = data.ortho_scale
    dof = data.dof
    result['dof'] = dof.use_dof
    if dof.use_dof:
        result.update(f_stop=dof.aperture_fstop, blades=dof.aperture_blades)
        if dof.focus_object:
            result['focus_object'] = dof.focus_object.name
            if dof.focus_subtarget:
                result['focus_bone'] = dof.focus_subtarget
        else:
            result['focus_distance_scene_units'] = dof.focus_distance
    return result


def snapshot(scene):
    r, view = scene.render, scene.view_settings
    fps = r.fps / r.fps_base
    report = dict(
        scene=scene.name, frame=scene.frame_current, fps=fps, engine=r.engine,
        resolution_xy=[r.resolution_x, r.resolution_y], percent=r.resolution_percentage,
        pixel_aspect_xy=[r.pixel_aspect_x, r.pixel_aspect_y], border=r.use_border,
        crop_to_border=r.use_border and r.use_crop_to_border,
        color=dict(display=scene.display_settings.display_device, view=view.view_transform,
                   look=view.look, exposure_ev=view.exposure, gamma=view.gamma),
        camera=camera_settings(scene.camera),
        camera_cuts=sorted((m.frame, m.camera.name) for m in scene.timeline_markers if m.camera),
        light_objects_by_type=Counter(o.data.type for o in scene.objects if o.type == 'LIGHT'),
        motion_blur=r.use_motion_blur,
    )
    if r.use_motion_blur:
        report.update(shutter_frames=r.motion_blur_shutter,
                      shutter_seconds=r.motion_blur_shutter / fps)
    if r.engine == 'CYCLES':
        c = scene.cycles
        report['cycles'] = dict(
            samples=c.samples, adaptive=c.use_adaptive_sampling,
            threshold=c.adaptive_threshold if c.use_adaptive_sampling else None,
            denoiser=c.denoiser if c.use_denoising else None,
            max_bounces=c.max_bounces, transmission=c.transmission_bounces,
            volume=c.volume_bounces, indirect_clamp=c.sample_clamp_indirect,
        )
    return report


if __name__ == '__main__':
    print('YMY_LOOK ' + json.dumps(snapshot(bpy.context.scene), ensure_ascii=False, sort_keys=True))
