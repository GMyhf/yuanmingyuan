"""Check camera movement and shot-specific scene structure."""

import math
from common import IMAGES, require, verify_images


def check(s, animation=True):
    import bpy

    require(
        (s.frame_start, s.frame_end, s.render.fps, s.render.fps_base) == (0, 167, 24, 1), 'Frame range or fps'
    )
    require(
        s.get('sequence') == '17' and s.get('take') == 'B' and s.render.engine == 'CYCLES', 'Shot or scene'
    )
    require(s.camera and s.camera.data.dof.use_dof and s.render.use_motion_blur, 'Camera')
    require(not bpy.data.libraries and not bpy.data.texts, 'Unexpected library or embedded script')
    require(s.view_settings.view_transform == 'AgX', 'View transform')
    verify_images(s, 17)
    require(s.render.use_compositing and s.compositing_node_group, 'Optical diffusion')
    lake = s.objects.get('水脉 · 低频重力波')
    require(lake and lake.data.shape_keys and len(lake.data.shape_keys.key_blocks) == 9, 'Wave phases')
    require(s.objects.get('雾 · 福海') is not None, 'Shore mist')
    require(len([o for o in s.objects if o.name.startswith('脊兽 · ')]) == 168, 'Ridge ornament set')
    fine = s.objects.get('中亭 · 莲瓣望柱与踏跺')
    require(
        fine and len(fine.data.polygons) == 855088 and fine.get('replacement_faces') == 30604, 'Stonework'
    )
    require(sum(o.get('inscription') == '哕鸾殿' for o in s.objects) == 1, 'Inscription')
    require(sum('正脊 · 盖瓦与吻座' in o.name for o in s.objects) == 4, 'Ridge profiles')
    require(sum('檐下 · 雀替斗栱与柱础' in o.name for o in s.objects) == 3, 'Pavilion carpentry')
    require(
        sum('kiln' in o.data.attributes for o in s.objects if o.type == 'MESH') == 4, 'Glazed tile courses'
    )
    samples = []
    if animation:
        frame = s.frame_current
        try:
            last = None
            for f in range(168):
                s.frame_set(f)
                cam = s.camera
                pos = cam.location.copy()
                dof = cam.data.dof
                if last is not None:
                    require(0.07 < (pos - last).length < 0.133, 'Camera delta ' + str(f))
                last = pos
                require(76 < dof.focus_distance < 90 and math.isclose(cam.data.lens, 37.5), 'Optics')
                require(abs(dof.aperture_fstop - 5.6) < 0.001, 'Stop')
                if f in {0, 24, 42, 84, 126, 167}:
                    samples.append(
                        [
                            f,
                            *[round(x, 4) for x in pos],
                            round(dof.focus_distance, 4),
                            round(lake.data.shape_keys.key_blocks[1].value, 5),
                        ]
                    )
        finally:
            s.frame_set(frame)
        require(len(set(q[-1] for q in samples)) >= 5, 'Water evolution')
        require(all(abs(v - e) < 0.001 for v, e in zip(samples[0][1:4], (39.5, -159, 3.24))), 'First pose')
        require(all(abs(v - e) < 0.001 for v, e in zip(samples[-1][1:4], (55, -151, 2.78))), 'Final pose')
    return {
        'camera': s.camera.name,
        'lens_mm': s.camera.data.lens,
        'objects': len(s.objects),
        'materials': len(bpy.data.materials),
        'images': sorted(IMAGES[17]),
        'camera_frame_xyz_focus_m_wave': samples,
        'shot': s.get('sequence'),
    }
