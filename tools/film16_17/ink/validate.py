"""Check camera movement and shot-specific scene structure."""

import math
from common import IMAGES, require, verify_images


def check(s, animation=True):
    import bpy

    require(
        (s.frame_start, s.frame_end, s.render.fps, s.render.fps_base) == (0, 119, 24, 1), 'Frame range or fps'
    )
    require(
        s.get('sequence') == '16' and s.get('take') == 'C' and s.render.engine == 'CYCLES', 'Shot or scene'
    )
    require(s.camera and s.camera.data.dof.use_dof and s.render.use_motion_blur, 'Camera')
    require(not bpy.data.libraries and not bpy.data.texts, 'Unexpected library or embedded script')
    require(s.view_settings.view_transform == 'AgX', 'View transform')
    verify_images(s, 16)
    samples = []
    if animation:
        frame = s.frame_current
        try:
            last = None
            for f in range(120):
                s.frame_set(f)
                cam = s.camera
                pos = cam.location.copy()
                dof = cam.data.dof
                if last is not None:
                    require(0.00015 < (pos - last).length < 0.004, 'Camera delta ' + str(f))
                last = pos
                require(0.56 < dof.focus_distance < 0.87 and math.isclose(cam.data.lens, 93), 'Optics')
                if f in {0, 9, 22, 35, 60, 71, 119}:
                    samples.append(
                        [
                            f,
                            *[round(x * 1000, 3) for x in pos],
                            round(dof.focus_distance * 1000, 3),
                            round(dof.aperture_fstop, 3),
                        ]
                    )
        finally:
            s.frame_set(frame)
        require(samples[0][-1] == 4.15 and samples[-1][-1] == 6.83, 'Stop')
    return {
        'camera': s.camera.name,
        'lens_mm': s.camera.data.lens,
        'objects': len(s.objects),
        'materials': len(bpy.data.materials),
        'images': sorted(IMAGES[16]),
        'camera_frame_xyz_focus_mm_fstop': samples,
        'shot': s.get('sequence'),
    }
