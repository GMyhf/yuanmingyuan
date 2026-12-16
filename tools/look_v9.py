"""Native Cycles material and lighting study, before the film grade."""
import bpy
from look_v8 import grain

def refine(scene,shot,sun):
    if sun:
        sun.data.angle=.043 if shot in (9,17) else .071
        sun.data.color=(1,.833,.644)
        sun.data.energy={9:5.35,17:4.65,13:4.85,16:3.35,5:4.1}[shot]
        sun.rotation_euler={9:(1.02,-.72,-.59),17:(1.02,-.74,-.21),
            13:(1.14,-.42,.52),16:(1.04,-.69,-.32),5:(1.16,-.61,-.92)}[shot]
        scene.world.node_tree.nodes['Background'].inputs[1].default_value=.46 if shot!=5 else .57
    else:
        for obj in scene.objects:
            if obj.type=='LIGHT' and obj.data.type=='AREA':
                obj.data.energy*=.63
        scene.view_settings.exposure=.29
    for m in bpy.data.materials:
        if not m.use_nodes:continue
        bs=m.node_tree.nodes.get('Principled BSDF')
        if not bs:continue
        fam=m.get('family')
        n=m.name
        if fam=='stone' or n.startswith(('Relief','Pale carving')):
            grain(m,.74,((.50,.53,.49),(1.18,1.14,1.08)),.65,.003,(1,1,2.7))
            bs.inputs['Roughness'].default_value=.64
        elif m.get('zodiac') or n.startswith('Bronze'):
            grain(m,17,((.18,.48,.38),(1.45,1.15,.86)),.54,.0008)
            bs.inputs['Roughness'].default_value=.36
        elif fam=='water' or n in ('Basin','Lake'):
            grain(m,1.1,((.38,.59,.64),(1.04,1.08,1)),.51,.009,(.39,1.6,1))
            bs.inputs['Roughness'].default_value=.081
            bs.inputs['IOR'].default_value=1.333
        elif fam=='wood' or n=='Rosewood':
            grain(m,8,((.35,.22,.13),(1.29,1.1,.95)),.66,.001,(.12,3,4))
            bs.inputs['Coat Weight'].default_value=.19
        elif n in ('Paper','Indigo','Silk'):
            grain(m,64,((.53,.41,.29),(1.17,1.09,.98)),.45,.00027,(.4,1,6))
            bs.inputs['Roughness'].default_value=.78
        elif n.startswith(('Woven silk','Rush hat','Indigo piping')):
            grain(m,32,((.38,.43,.51),(1.41,1.25,1.04)),.56,.00068,(2,.8,.45))
            bs.inputs['Sheen Weight'].default_value=.31
        elif n.startswith('Ridge'):
            grain(m,.31,((.23,.38,.36),(1.36,1.19,.83)),.76,.05,(1,1,2))
            bs.inputs['Emission Strength'].default_value*=.64
        elif fam=='leaf':
            grain(m,.12,((.37,.61,.52),(1.64,1.21,.59)),.72,0)
        if shot==5:
            for node in m.node_tree.nodes:
                if node.type=='MAP_RANGE' and abs(node.inputs['From Max'].default_value-620)<.01:
                    node.inputs['To Max'].default_value=.36
