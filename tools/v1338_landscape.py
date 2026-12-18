"""B-camera landscape study: stationary shore variation and distance-bound vegetation tones."""
import bpy

def apply(scene,origin):
    changed=[]
    for mat in list(bpy.data.materials):
        family=mat.get('family','');tr=mat.node_tree
        if not tr or family not in ('ground','leaf','rock'):continue
        bs=tr.nodes.get('Principled BSDF')
        if not bs:continue
        def node(t):return tr.nodes.new('ShaderNode'+t)
        def link(a,b):tr.links.new(a,b)
        def mix(f,a,b,mode='MIX'):
            n=node('MixRGB');n.blend_type=mode
            for value,socket in ((f,n.inputs[0]),(a,n.inputs[1]),(b,n.inputs[2])):
                if hasattr(value,'is_output'):link(value,socket)
                else:socket.default_value=value
            return n.outputs[0]
        def maprange(v,a,b,c,d):
            n=node('MapRange');n.clamp=True
            for key,value in [('From Min',a),('From Max',b),('To Min',c),('To Max',d)]:n.inputs[key].default_value=value
            link(v,n.inputs['Value']);return n.outputs[0]
        pos=node('NewGeometry').outputs['Position'];sep=node('SeparateXYZ');link(pos,sep.inputs[0])
        color=bs.inputs['Base Color'].links[0].from_socket if bs.inputs['Base Color'].links else tuple(bs.inputs['Base Color'].default_value)
        if family=='ground':
            # Existing mask encodes water signed distance around its 16/64 zero point.
            tex=next(n for n in tr.nodes if n.type=='TEX_IMAGE' and n.image and 'terrain-mask' in n.image.name)
            channels=node('SeparateColor');link(tex.outputs['Color'],channels.inputs[0])
            shore=maprange(channels.outputs['Red'],16/64,28/64,.70,0)
            noise=node('TexNoise');noise.inputs['Scale'].default_value=.17;noise.inputs['Detail'].default_value=2;link(pos,noise.inputs['Vector'])
            tones=node('ValToRGB');tones.color_ramp.elements[0].position=.20;tones.color_ramp.elements[0].color=(.038,.046,.025,1);tones.color_ramp.elements[1].position=.80;tones.color_ramp.elements[1].color=(.105,.112,.057,1);link(noise.outputs['Fac'],tones.inputs[0]);color=mix(shore,color,tones.outputs[0])
        if family=='rock':
            # Weather only low shoreline stones, preserving upright ornamental rock tones.
            low=maprange(sep.outputs['Z'],-origin[1]+.5,-origin[1]+4,.65,0)
            noise=node('TexNoise');noise.inputs['Scale'].default_value=.45;noise.inputs['Detail'].default_value=2;link(pos,noise.inputs['Vector'])
            ramp=node('ValToRGB');ramp.color_ramp.elements[0].color=(.38,.43,.35,1);ramp.color_ramp.elements[1].color=(.88,.87,.76,1);link(noise.outputs['Fac'],ramp.inputs[0]);color=mix(low,color,ramp.outputs[0],'MULTIPLY')
        if family in ('ground','leaf'):
            dist=node('VectorMath');dist.operation='DISTANCE';link(pos,dist.inputs[0]);dist.inputs[1].default_value=(2190-origin[0],origin[2]+430,210-origin[1])
            far=maprange(dist.outputs['Value'],800,1900,0,.24)
            # Restrained stationary distance grade; no global exposure or sun change.
            color=mix(far,color,(.13,.16,.14,1))
        link(color,bs.inputs['Base Color']);changed.append({'material':mat.name,'family':family})
    return {'materials':changed,'camera_changed':False,'lighting_changed':False,'terrain_geometry_changed':False,'shore':'low-stone weathering and broad ground variation, no displacement','distance_grade':'ground/leaf only, 0 at 800m to 24% muted tone at 1900m','historical_planting_claim':False}
