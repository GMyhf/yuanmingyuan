import json
import math
import os
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Matrix

shot = int(sys.argv[1])
v5 = os.getenv("YMY_V5") == "1"
v4 = v5 or os.getenv("YMY_V4") == "1"
base = Path("out/cycles") / str(8 if v4 and shot == 17 else 9 if shot == 90 else shot)
if os.getenv('YMY_CYCLES_SOURCE'):
    assert shot==11, 'Source override is limited to the aerial review'
    base=Path(os.environ['YMY_CYCLES_SOURCE'])/str(shot)
manifest = json.loads(base.with_suffix(".json").read_text())
binary = np.memmap(base.with_suffix(".bin"), mode="r", dtype="u1")
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = "CYCLES"
scene.cycles.device = os.getenv("CYCLES_DEVICE", "CPU")
if scene.cycles.device == "GPU":
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "METAL" if sys.platform == "darwin" else "OPTIX"
    prefs.refresh_devices()
    for device in prefs.devices:
        device.use = device.type == prefs.compute_device_type
        if device.use:
            print(device.id, flush=True)
    assert any(device.use for device in prefs.devices)
if os.getenv("YMY_AUTO_THREADS"):
    scene.render.threads_mode = "AUTO"
else:
    scene.render.threads_mode = "FIXED"
    scene.render.threads = 16 if v4 else 28
scene.cycles.samples = int(sys.argv[3])
scene.cycles.max_bounces = 4
scene.cycles.use_denoising = True
scene.render.resolution_x = int(sys.argv[2])
scene.render.resolution_y = scene.render.resolution_x * 9 // 16
scene.render.resolution_percentage = 100
scene.render.filepath = str(base.parent.absolute() / f"{shot}-{scene.render.resolution_x}.png")
scene.world = bpy.data.worlds.new("Sky")
scene.world.use_nodes = True
sky = scene.world.node_tree.nodes.get("Background")
sky.inputs["Color"].default_value = (0.46, 0.68, 0.98, 1)
sky.inputs["Strength"].default_value = 0.85
scene.view_settings.view_transform = "AgX"
scene.view_settings.look = "AgX - Medium High Contrast"
axis = Matrix.Rotation(math.pi/2, 4, "X")


def attach(name, data):
    obj = bpy.data.objects.new(name, data)
    scene.collection.objects.link(obj)
    return obj


camera = attach("Camera", bpy.data.cameras.new("Camera"))
scene.camera = camera
origin = np.array(manifest["camera"][12:15], dtype="f4")
camera.matrix_world = axis @ Matrix(np.array(manifest["camera"]).reshape(4, 4).T)
camera.location = (0, 0, 0)
camera.data.angle = 2 * math.atan(math.tan(math.radians(manifest["fov"])/2) * 16/9)
camera.data.clip_end = 60000
sun = attach("Sun", bpy.data.lights.new("Sun", "SUN"))
sun.data.energy = 4.2
sun.data.angle = 0.06
sun.data.color = (1, 0.88, 0.72)
sun.rotation_euler = (0.58, -0.67, 0.1)
material = bpy.data.materials.new("Garden")
material.use_nodes = True
nodes = material.node_tree.nodes
color = nodes.new("ShaderNodeVertexColor")
color.layer_name = "Tint"
shader = nodes.get("Principled BSDF")
material.node_tree.links.new(color.outputs[0], shader.inputs["Base Color"])
shader.inputs["Roughness"].default_value = 0.68
water = material.copy()
water_shader = water.node_tree.nodes.get("Principled BSDF")
water_shader.inputs["Roughness"].default_value = 0.11
water_shader.inputs["Metallic"].default_value = 0.47
palette = {
    "bronze": (.16, .087, .035), "zodiacHead": (.13, .063, .026),
    "fountainPool": (.04, .18, .21), "fountainAnimal": (.18, .11, .058),
    "terrainGround": (.32, .42, .18),
    "xyWindow": (.036, .065, .073), "xyDoor": (.12, .043, .021),
    "xyBrick": (.21, .20, .18), "xyGlazedInlay": (.12, .30, .28),
    "xyLawn": (.14, .22, .055), "xyTopiary": (.045, .115, .027),
    "xyStucco": (.63, .48, .32), "waterSurface": (.035, .135, .135),
    "jet": (.72, .88, 1), "lotusLeaf": (.08, .22, .035),
    "marble": (.65, .595, .49), "bark": (.115, .068, .039),
    "lacquer": (.32, .039, .017), "painted": (.03, .18, .16),
    "tile": (.48, .23, .025), "brick": (.24, .23, .21),
}


def unpack(spec, width, dtype="f4"):
    offset, count = spec
    return np.frombuffer(binary, dtype, count, offset).reshape(-1, width)


def build(parts, is_water):
    mesh = bpy.data.meshes.new("Garden")
    positions = np.concatenate([part[0] for part in parts])
    faces = np.concatenate([part[1] for part in parts])
    colors = np.concatenate([part[2] for part in parts])
    mesh.vertices.add(len(positions))
    mesh.vertices.foreach_set("co", (positions - origin).ravel())
    mesh.loops.add(faces.size)
    mesh.loops.foreach_set("vertex_index", faces.ravel())
    mesh.polygons.add(len(faces))
    mesh.polygons.foreach_set("loop_start", np.arange(0, faces.size, 3, dtype="i4"))
    mesh.validate()
    mesh.update()
    attr = mesh.color_attributes.new(name="Tint", type="FLOAT_COLOR", domain="POINT")
    attr.data.foreach_set("color", colors.ravel())
    if family and family.startswith('source-'):
        from v1335_materials import attributes as source_attributes
        source_attributes(mesh,parts)
    if any(len(part)>4 for part in parts):
        assert all(len(part)>4 for part in parts),'Mixed normal domains'
        normals=np.concatenate([part[4] for part in parts])
        mesh.polygons.foreach_set('use_smooth',np.ones(len(mesh.polygons),dtype=bool))
        mesh.normals_split_custom_set_from_vertices(normals)
    mat = (water if is_water else material).copy()
    if v5 and shot not in (9,90):
        if os.getenv("YMY_V8") or os.getenv("YMY_REVIEW"): mat["family"]=family or "other"
        from look_v5 import shade
        if family == "shore-v1339":
            shade(mat, "stone")
        elif family == "zodiac-bronze":
            mat["zodiac"] = True
        else:
            shade(mat, ("other" if family=="normal-v1336-soil" else family[len("normal-"):]) if family and family.startswith("normal-") else "glaze" if family and family.startswith("roof-") else "other" if family and family.startswith(("flicker-","source-")) else "stone" if family=="rock" else "wood" if family=="bark_detail" else "leaf" if family=="aquatic" else family)
    if family in ('rock','bark_detail') or (os.getenv('YMY_REVIEW') and shot==11 and family=='leaf'):mesh.polygons.foreach_set('use_smooth',np.ones(len(mesh.polygons),dtype=bool))
    if family=='normal-v1336-soil':
        bs=mat.node_tree.nodes.get('Principled BSDF');bs.inputs['Roughness'].default_value=1;bs.inputs['Specular IOR Level'].default_value=.12
    mesh.materials.append(mat)
    obj=attach("Garden", mesh);obj.matrix_world = axis
    if os.getenv('YMY_FLICKER_MODE')=='probe':obj['source_names']=','.join(sorted(probe_names))


if shot == 9 and os.getenv('YMY_V6') == '1':
    import dashuifa_v6
    dashuifa_v6.render(scene,camera,sun,manifest,unpack,origin,sys.argv[4:])
    sys.exit(0)

opening = len(sys.argv) > 4 and shot in (9, 90)
v3 = opening and (v5 or os.getenv("DASHUIFA_V3") == "1")
v2 = v3 or (opening and os.getenv("DASHUIFA_V2") == "1")
clock = (v4 and shot in (8,17)) or shot == 8 and os.getenv("HAIYAN_CLOCK") == "1"
heads = []
if clock:
    # Local mouth anchors from zodiacFigure(index).spout in src/sculpt/zodiac.js.
    mouths = json.loads(Path(__file__).with_name("zodiac-spouts.json").read_text())
    # Haiyantang: each bank runs from the highest pedestal down to the pool.
    levels = sorted({row[13] for _, _, inst, name, _ in manifest["meshes"]
                     if name == "zodiacHead" for row in unpack(inst, 19)}, reverse=True)
    assert len(levels) == 6
parts = []
count = 0
# V13.27: custom root-contact quads are WebGL shading helpers, not water.
wet = {"waterSurface", "fountainPool"}
last_water = False
family = None
probe_names=set()
if v5:
    from look_v5 import classify, leaves
    rng = np.random.default_rng(1744)
for vertices, indices, instances, name, roof in sorted(manifest["meshes"], key=lambda item: item[3] in wet):
    if clock and name == "jet":
        continue
    if v2 and name.startswith(("bark", "foliage")):
        continue
    if opening and name in ("jet", "xyTopiary", "props-paint", "flora-herb"):
        continue
    if os.getenv('YMY_V1331') and shot==11 and name=='shoreWet':
        print('V1331_SKIP_WEBGL_WET_OVERLAY',flush=True)
        continue
    if name in ("waterAbsorb", "fountainSpray"):
        continue
    if shot == 90 and (name.startswith(("xy", "fountain", "bronze")) or name in wet or name == "jet"):
        continue
    # Legacy exports encode WebGL root-contact shader planes as custom quads.
    # They are not water: ignore only the verified 4-vertex horizontal proxy.
    if (shot==13 or os.getenv('YMY_V1331') or (shot==8 and os.getenv('YMY_FLICKER_MODE') in ('imports','imports-sampling'))) and name=='custom':
        cp=unpack(vertices,6)
        if len(cp)==4 and np.ptp(cp[:,1])<1e-5:
            print('REVIEW_SKIP_CONTACT',instances[1]//19,flush=True)
            continue
    is_water = name in wet
    group = classify(name, is_water) if v5 else None
    if name=='stoneQingshi-V1339':group='shore-v1339'
    if os.getenv('YMY_FLICKER_MODE') in ('imports','imports-sampling') and shot==5:
        group={'gold':'flicker-gold','props-darkbronze':'flicker-bronze','props-granite':'flicker-granite'}.get(name,group)
    if os.getenv('YMY_V1331') and name.startswith('bark'):group='bark_detail'
    if os.getenv('YMY_V1331') and shot==11 and name in ('reedBlade','calamusBlade','lotusStem'):group='aquatic'
    if os.getenv('YMY_REVIEW') and shot in (4,11) and name.startswith(('stoneTaihu','stoneHuangshi')):group='rock'
    if os.getenv('YMY_V1334') and shot==11 and name.startswith('tile-'):
        group='roof-matte' if name.split('-')[1] in ('grey','greyDark') else 'roof-glazed'
    source_meta=manifest.get('attributes',{}).get(str(vertices[0]))
    if os.getenv('YMY_V1335_MATERIALS') and shot==11:
        from v1335_materials import register as register_source
        group=register_source(name,source_meta) or group
    if source_meta and source_meta.get('normals') and not (group or '').startswith('source-'):
        group='normal-'+('v1336-soil' if name=='V1336-soil' else group or 'other')
    if name == "zodiacHead" and os.getenv("YMY_V7_SAMPLE") == "1":
        group = "zodiac-bronze"
    if os.getenv("YMY_V8") and name=="zodiacBody": group="stone"
    if (is_water != last_water or group != family) and parts:
        build(parts, False)
        parts = []
        count = 0
        probe_names=set()
    probe_names.add(name)
    family = group
    last_water = is_water
    points = unpack(vertices, 6)
    if not len(points):
        continue
    tint = roof or palette.get(name.split("-")[0], (1, 1, 1))
    if os.getenv('YMY_V10') and shot==5 and name.startswith('tile-'):
        from v10_history import tiles
        tint=tiles(name)
    if os.getenv('YMY_V1334') and shot==11 and name.startswith('tile-'):
        from v1334_landscape import roof_tint
        tint=roof_tint(name)
    triangles = unpack(indices, 3, "i4")
    for row in unpack(instances, 19):
        matrix = row[:16].reshape(4, 4)
        positions = points[:, :3] @ matrix[:3, :3] + matrix[3, :3]
        if os.getenv('YMY_V1331'):
            from v1331_vegetation import register as register_vegetation
            if register_vegetation(positions-origin,name,matrix[3,:3]-origin,shot,triangles):continue
        if os.getenv('YMY_V81') and shot==16 and name=='props-craft-close':
            c,s=math.cos(1.06),math.sin(1.06)
            positions=points[:,:3] @ (6*np.array([[-c,0,-s],[0,1,0],[s,0,-c]])) + origin + [-3.75,-1.1,-8.6]
        if os.getenv('YMY_V92') and shot in (5,16,13) and name.startswith('bark'):
            from v92_models import tree_site,sites
            x,h,z=matrix[3,:3]-origin
            height=float(np.ptp(positions[:,1]))
            if 3<height<23 and len(sites)<450 and (shot==5 or np.linalg.norm([x,h,z])<95):
                if int(abs(x*43+z*23))%4==0:
                    tree_site((x,-z,h-.12),height*1.08)
        if os.getenv('YMY_REVIEW_1328') and shot==11 and family=='leaf':
            from v1328_scene import register_tree
            if register_tree(positions-origin,name,row[12:15]-origin):continue
        if os.getenv('YMY_REVIEW') and shot in (4,11) and family=='leaf':
            from v1327_scene import leaf_cloud
            lp,lf,lc=leaf_cloud(positions-origin,name,shot)
            parts.append((lp+origin,lf+count,lc));count+=len(lp)
            if count>=180000:
                build(parts,False);parts=[];count=0
            continue
        # In the aerial shot, replace opaque cards and coarse crown proxies
        # with leaf clusters even beyond the normal 270 m detail cutoff.
        if shot == 5 and family == "leaf" and name.endswith("-bb"):
            continue
        if family == "leaf" and not name.endswith("-bb") and (
                shot == 5 or np.linalg.norm(positions.mean(0)-origin) <= 270):
            positions, leaf_faces, leaf_colors = leaves(positions-origin, name, rng, aerial=shot == 5, faces=triangles)
            if len(positions):
                parts.append((positions+origin, leaf_faces+count, leaf_colors))
                count += len(positions)
                if count >= 180000:
                    build(parts,False)
                    parts=[]
                    count=0
            continue
        if clock and name == "zodiacHead":
            index = 2 * levels.index(row[13]) + int(row[14] < origin[2])
            heads.append(np.array(mouths[index]) @ matrix[:3, :3] + (matrix[3, :3] - origin))
        if v2 and name == "fountainAnimal":
            from opening_v2 import sculpture
            sculpture(positions - origin, triangles, v3)
            continue
        colors = np.ones((len(points), 4), dtype="f4")
        if family and family.startswith('flicker-'):
            tint={'flicker-gold':(.80,.52,.18),'flicker-bronze':(.25,.16,.09),'flicker-granite':(.3248,.378,.42)}[family]
        colors[:, :3] = points[:, 3:] * row[16:] * tint
        if family=='aquatic':
            h=(positions[:,1]-positions[:,1].min())/max(float(np.ptp(positions[:,1])),1e-6)
            base=np.array([.030,.055,.020]);tip=np.array([.075,.105,.035])
            if name=='calamusBlade':base=np.array([.030,.070,.025]);tip=np.array([.06,.12,.04])
            colors[:,:3]=base[None]*(1-h[:,None])+tip[None]*h[:,None]
        if os.getenv('YMY_V10') and shot==5 and name.startswith(('marble','fuhaiRevetment')):
            colors[:, :3]*=1-.34*np.clip((1.3-positions[:,1])/1.3,0,1)[:,None]
        if v5 and shot == 16 and name == "fuhaiMarbleNear":
            colors[:, :3] *= (.36, .34, .30)
        if v5 and family == "leaf":
            distance=np.linalg.norm(positions.mean(0)-origin)
            haze=np.clip((distance-190)/1450,0,.46)
            tone=np.array([.052,.108,.029])*rng.uniform(.55,1.5)
            colors[:,:3]=tone*(1-haze)+np.array([.32,.385,.43])*haze
        faces = triangles
        if os.getenv('YMY_FLICKER_MODE') in ('imports','imports-sampling') and shot==5 and name=='props-plaque-field':
            from v1332_plaque import restore
            faces=restore(positions,triangles,origin)
            if not len(faces):continue
        if shot == 13 and name == "painted-close":
            # Remove the diagonal crosspieces left inside the new painted bays.
            x,h,z=(positions-origin).T
            ends=(x>-41)&(x<1)&(abs(abs(z)-1.2)<.065)&((abs(h-1.1)<.002)|(abs(h-1.24)<.002))
            faces=triangles[~ends[triangles].all(axis=1)]
        if shot == 90 and not name.startswith(("bark", "foliage", "terrain")):
            east, height, south = positions.T
            distance = np.abs(east - 1712)
            limit = np.where((distance < 6.3) & (south > -612) & (south < -602),
                             (12.25 if opening else 11.7) - .34 * distance + .45 * np.sin(east * 4), 2.7)
            faces = triangles[(height < limit)[triangles].all(axis=1)]
            if v2:
                # Open the blocked niche; retain the carved arch and its returns.
                center = positions[faces].mean(axis=1)
                interior = ((np.abs(center[:, 0]-1712) < 2.59) & (center[:, 2] < -605.9)
                            & (center[:, 2] > -613) & (center[:, 1] < 8.25))
                faces = faces[~interior]
            if not len(faces):
                continue
            colors[:, :3] *= (.64, .58, .49)
        if family and family.startswith('source-'):
            from v1335_materials import fields as source_fields
            colors,extra=source_fields(family,source_meta,points,row,unpack)
            part=(positions,faces+count,colors,extra)
        else:
            part=(positions,faces+count,colors)
        if source_meta and source_meta.get('normals'):
            source_n=unpack(source_meta['normals']['spec'],3)@np.linalg.inv(matrix[:3,:3]).T
            source_n/=np.maximum(np.linalg.norm(source_n,axis=1,keepdims=True),1e-8)
            if len(part)==3:part=(*part,{})
            part=(*part,source_n)
        parts.append(part)
        count += len(points)
        if count >= 180000:
            build(parts, is_water)
            parts = []
            count = 0
if parts:
    build(parts, last_water)
if v4 and not opening:
    from film_v4 import render
    render(scene,camera,shot,heads,sun)
elif clock:
    from bpy_extras.object_utils import world_to_camera_view
    from mathutils import Vector
    from opening import surface
    assert len(heads)==12
    for obj in scene.objects:
        if obj.type == 'MESH':
            mat = obj.data.materials[0]
            surface(mat,mat.node_tree.nodes.get('Principled BSDF').inputs['Metallic'].default_value>.4)
    env = scene.world.node_tree.nodes.new('ShaderNodeTexEnvironment')
    env.image = bpy.data.images.load(str(Path('out/sky.hdr').absolute()))
    scene.world.node_tree.links.new(env.outputs[0],sky.inputs[0])
    sky.inputs['Strength'].default_value=.46
    sun.rotation_euler=(.92,-.84,.12)
    bpy.context.view_layer.update()
    def project(point):
        q=world_to_camera_view(scene,camera,axis @ Vector(point))
        return [q.x*scene.render.resolution_x,(1-q.y)*scene.render.resolution_y]
    paths=[]
    for start in heads:
        end = np.array([start[0]-1.7,-15.29,start[2]*.44])
        paths.append([project(start+t*(end-start)+[0,5*t*(1-t),0]) for t in np.linspace(0,1,96)])
    Path('out/clock.json').write_text(json.dumps(paths))
    scene.render.filepath=str(Path('out/clock.png').absolute())
    bpy.ops.render.render(write_still=True)
elif v2:
    from opening_v2 import render
    render(scene, camera, sun, shot, sys.argv[4:], v3)
elif opening:
    from opening import render
    render(scene, camera, sun, shot, sys.argv[4:])
else:
    bpy.ops.render.render(write_still=True)
