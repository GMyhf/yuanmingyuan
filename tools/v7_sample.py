"""First material study only. Apply after V6 water detection."""
def bronze(scene):
    materials = {obj.data.materials[0] for obj in scene.objects
                 if obj.type == 'MESH' and obj.data.materials and obj.data.materials[0].get('zodiac')}
    assert materials, 'No zodiac heads'
    for mat in materials:
        tree = mat.node_tree
        link = tree.links.new
        bs = tree.nodes.get('Principled BSDF')
        pos = tree.nodes.new('ShaderNodeTexCoord').outputs['Object']
        def grain(scale):
            n = tree.nodes.new('ShaderNodeTexNoise')
            link(pos, n.inputs['Vector'])
            n.inputs['Scale'].default_value = scale
            n.inputs['Detail'].default_value = 4
            return n.outputs['Fac']
        ramp = tree.nodes.new('ShaderNodeValToRGB')
        low, high = ramp.color_ramp.elements
        low.position, low.color = .27, (.035, .068, .055, 1)
        high.position, high.color = .72, (.42, .20, .066, 1)
        ramp.color_ramp.elements.new(.43).color = (.135, .058, .023, 1)
        link(grain(10), ramp.inputs[0])
        link(ramp.outputs[0], bs.inputs['Base Color'])
        bs.inputs['Metallic'].default_value = .82
        bs.inputs['Roughness'].default_value = .33
        bump = tree.nodes.new('ShaderNodeBump')
        bump.inputs['Strength'].default_value = .25
        bump.inputs['Distance'].default_value = .00065
        link(grain(220), bump.inputs['Height'])
        link(bump.outputs[0], bs.inputs['Normal'])
