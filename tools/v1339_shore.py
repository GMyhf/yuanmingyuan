"""Scoped Qing-stone shoreline correction, after the frozen V13.38 landscape."""
import bpy,math

def apply(scene,origin):
    from v1338_landscape import apply as previous
    audit=previous(scene,origin);objects=[]
    for mat in list(bpy.data.materials):
        if mat.get('family')!='shore-v1339':continue
        tr=mat.node_tree;bs=tr.nodes.get('Principled BSDF');link=tr.links.new
        def node(t):return tr.nodes.new('ShaderNode'+t)
        p=node('NewGeometry');sep=node('SeparateXYZ');link(p.outputs['Position'],sep.inputs[0])
        noise=node('TexNoise');noise.inputs['Scale'].default_value=1.4;noise.inputs['Detail'].default_value=2;link(p.outputs['Position'],noise.inputs['Vector'])
        colors=node('ValToRGB');colors.color_ramp.elements[0].position=.18;colors.color_ramp.elements[0].color=(.09,.115,.12,1);colors.color_ramp.elements[1].position=.82;colors.color_ramp.elements[1].color=(.23,.25,.24,1);link(noise.outputs['Fac'],colors.inputs[0])
        wet=node('MapRange');wet.clamp=True;wet.inputs['From Min'].default_value=-origin[1]+.05;wet.inputs['From Max'].default_value=-origin[1]+.45;wet.inputs['To Min'].default_value=.65;wet.inputs['To Max'].default_value=0;link(sep.outputs['Z'],wet.inputs['Value'])
        mix=node('MixRGB');mix.blend_type='MULTIPLY';link(wet.outputs[0],mix.inputs[0]);link(colors.outputs[0],mix.inputs[1]);mix.inputs[2].default_value=(.42,.50,.43,1);link(mix.outputs[0],bs.inputs['Base Color'])
        bs.inputs['Roughness'].default_value=.86;bs.inputs['Specular IOR Level'].default_value=.22
        for old in list(bs.inputs['Normal'].links):tr.links.remove(old)
        bump=node('Bump');bump.inputs['Distance'].default_value=.008;bump.inputs['Strength'].default_value=.18;link(noise.outputs['Fac'],bump.inputs['Height']);link(bump.outputs[0],bs.inputs['Normal'])
    for o in scene.objects:
        if o.type!='MESH' or not any(m and m.get('family')=='shore-v1339' for m in o.data.materials):continue
        mod=o.modifiers.new('V1339 bounded stone edge wear','BEVEL');mod.width=.055;mod.segments=2;mod.limit_method='ANGLE';mod.angle_limit=math.radians(35);mod.use_clamp_overlap=True
        objects.append({'object':o.name,'source_vertices':len(o.data.vertices),'source_faces':len(o.data.polygons),'bevel_width_m':.055,'segments':2})
    assert objects,'Target Qing stone objects missing'
    audit['v1339_shore']={'objects':objects,'selection':'180 exact Qing stone source instances, front/east and south main island','geometry_change':'angle-limited inward edge bevel, 5.5cm maximum, clamped','material':'blue-grey stone with wet lower band; source-inspired Cycles interpretation, not full GLSL port','unchanged':'tree placements, terrain/water geometry, buildings, camera and lights'}
    return audit
